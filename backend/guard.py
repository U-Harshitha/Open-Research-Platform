"""
Keeps the free tiers free:
  * a small TTL cache in front of every third-party GET (OpenAlex, Open Library,
    Gutendex, Datamuse) — repeat searches cost nothing;
  * a daily cost budget for OpenAlex (its free key allows $1/day; a search costs
    $0.001, a filtered list $0.0001, a single lookup nothing);
  * per-IP rate limits on the AI, dictation and source endpoints.

State is in memory, so run one worker (with threads): see Procfile / render.yaml.
"""
import os
import threading
import time
from collections import OrderedDict, defaultdict, deque
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional, Tuple

from flask import jsonify, request

# ------------------------------------------------------------------ cache


class TTLCache:
    def __init__(self, max_items: int = 600):
        self.max_items = max_items
        self._data: "OrderedDict[str, Tuple[float, Any]]" = OrderedDict()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Optional[Any]:
        with self._lock:
            item = self._data.get(key)
            if not item:
                self.misses += 1
                return None
            expires, value = item
            if expires < time.time():
                del self._data[key]
                self.misses += 1
                return None
            self._data.move_to_end(key)
            self.hits += 1
            return value

    def set(self, key: str, value: Any, ttl: float) -> None:
        with self._lock:
            self._data[key] = (time.time() + ttl, value)
            self._data.move_to_end(key)
            while len(self._data) > self.max_items:
                self._data.popitem(last=False)

    def stats(self) -> Dict[str, int]:
        return {'items': len(self._data), 'hits': self.hits, 'misses': self.misses}


cache = TTLCache()


def cache_key(url: str, params: Optional[Dict[str, Any]]) -> str:
    safe = sorted((k, str(v)) for k, v in (params or {}).items() if k != 'api_key')
    return url + '?' + '&'.join(f"{k}={v}" for k, v in safe)


def cached(url: str, params: Optional[Dict[str, Any]], ttl: float, fetch: Callable[[], Any], on_miss: Callable[[], None] = None):
    key = cache_key(url, params)
    hit = cache.get(key)
    if hit is not None:
        return hit
    if on_miss:
        on_miss()  # may raise (budget)
    value = fetch()
    cache.set(key, value, ttl)
    return value


# --------------------------------------------------------- OpenAlex budget


class BudgetExceeded(Exception):
    pass


class DailyBudget:
    """Units: 1 unit = $0.001 (one OpenAlex search)."""

    def __init__(self, units: float):
        self.units = units
        self._day = None
        self.spent = 0.0
        self._lock = threading.Lock()

    def charge(self, cost: float) -> None:
        if cost <= 0:
            return
        with self._lock:
            today = datetime.now(timezone.utc).date()
            if today != self._day:
                self._day, self.spent = today, 0.0
            if self.spent + cost > self.units:
                raise BudgetExceeded()
            self.spent += cost

    def stats(self) -> Dict[str, float]:
        return {'spent_units': round(self.spent, 2), 'daily_units': self.units}


openalex_budget = DailyBudget(float(os.getenv('OPENALEX_DAILY_BUDGET', '900')))


def openalex_cost(path: str, params: Dict[str, Any]) -> float:
    if params.get('search'):
        return 1.0          # search: $0.001
    if path.rstrip('/') in ('/works', '/authors'):
        return 0.1          # list / filter: $0.0001
    return 0.0              # single lookup by id: free


# ------------------------------------------------------------- rate limits

LIMITS = {
    # group: (per minute, per day)
    'ai': (12, 200),
    'dictation': (10, 120),
    'sources': (60, 2000),
}


def group_for(path: str) -> Optional[str]:
    if path.startswith('/api/transcribe'):
        return 'dictation'
    if path in ('/api/search', '/api/complete', '/api/analyze', '/api/plagiarism', '/api/asset-analysis'):
        return 'ai'
    if path.startswith(('/api/scholar/', '/api/stories/', '/api/words')):
        return 'sources'
    return None


_hits: Dict[Tuple[str, str], deque] = defaultdict(deque)
_hits_lock = threading.Lock()


def client_ip() -> str:
    # Render serves through Cloudflare, which sets CF-Connecting-IP to the
    # visitor's address (overwriting anything the visitor sends). Without it,
    # fall back to the LAST X-Forwarded-For entry, added by the nearest proxy;
    # earlier entries can be set by the client, so they're not trusted.
    if request.headers.get('CF-Ray'):
        cf = (request.headers.get('CF-Connecting-IP') or request.headers.get('True-Client-IP') or '').strip()
        if cf:
            return cf
    fwd = [p.strip() for p in request.headers.get('X-Forwarded-For', '').split(',') if p.strip()]
    return (fwd[-1] if fwd else request.remote_addr) or 'unknown'


def check_rate_limit():
    """Flask before_request hook. Returns a 429 response when over a limit."""
    if request.method == 'OPTIONS':
        return None
    group = group_for(request.path)
    if not group:
        return None
    per_min, per_day = LIMITS[group]
    now = time.time()
    key = (client_ip(), group)
    with _hits_lock:
        q = _hits[key]
        while q and q[0] < now - 86400:
            q.popleft()
        last_minute = sum(1 for t in q if t > now - 60)
        if last_minute >= per_min:
            retry = int(60 - (now - next(t for t in q if t > now - 60))) + 1
            return _too_many(f"You’re going a little fast — try again in {retry} s.", retry)
        if len(q) >= per_day:
            retry = int(86400 - (now - q[0])) + 1
            return _too_many('Daily limit reached for this service. It resets within 24 hours.', retry)
        q.append(now)
        if len(_hits) > 20000:  # keep memory bounded
            for k in [k for k, v in _hits.items() if not v][:5000]:
                _hits.pop(k, None)
    return None


def _too_many(message: str, retry_after: int):
    res = jsonify({'success': False, 'error': message, 'retry_after': retry_after})
    res.status_code = 429
    res.headers['Retry-After'] = str(retry_after)
    return res


def reset_for_tests():
    with _hits_lock:
        _hits.clear()
