"""
Link previews for real (Firestore) projects.

Crawlers from LinkedIn, Slack, X, WhatsApp… don't run JavaScript, so a single-page
app shows them a generic card. The portfolio's Vercel config sends *only* those
bots for /research/p/<id> here; we return the app's own index.html with that
project's title, description and image filled in. People never come here — they
get the static site directly.

Sample projects don't need this: the build writes static pages for them
(frontend/scripts/prerender.mjs).
"""
import html
import os
import re
import time
from typing import Optional

import requests
from flask import Blueprint, Response

from guard import cached

share_bp = Blueprint('share', __name__)

FIREBASE_PROJECT_ID = os.getenv('FIREBASE_PROJECT_ID', 'research-e9734')
FIRESTORE_URL = os.getenv('FIRESTORE_REST_URL', 'https://firestore.googleapis.com/v1').rstrip('/')
BASE_PATH = '/' + os.getenv('PUBLIC_BASE_PATH', 'research').strip('/')


def _site(raw: str, default: str) -> str:
    v = (raw or default).strip().rstrip('/')
    if not v.startswith('http'):
        v = f"https://{v if '.' in v else v + '.onrender.com'}"
    return v


STATIC_SITE_URL = _site(os.getenv('STATIC_SITE_URL', ''), 'open-research-nexus')
PUBLIC_SITE_URL = _site(os.getenv('PUBLIC_SITE_URL', ''), 'harshitha-upadhyayula.vercel.app')


def _utf8(res) -> str:
    # Static hosts often omit the charset; requests would then assume Latin-1.
    return res.content.decode('utf-8', 'replace')


def _index_html() -> str:
    url = f"{STATIC_SITE_URL}{BASE_PATH}/index.html"
    return cached(url, None, 600, lambda: _utf8(requests.get(url, timeout=15)))


def _public_project(pid: str) -> Optional[dict]:
    """Reads a project through Firestore's REST API as an anonymous visitor —
    the security rules only allow that for public projects."""
    url = f"{FIRESTORE_URL}/projects/{FIREBASE_PROJECT_ID}/databases/(default)/documents/documents/{pid}"

    def fetch():
        res = requests.get(url, timeout=10)
        if res.status_code != 200:
            return {}
        f = res.json().get('fields', {})
        val = lambda k: list((f.get(k) or {'nullValue': None}).values())[0]
        return {'title': val('title'), 'question': val('question'), 'mode': val('mode'), 'isPublic': val('isPublic')}

    data = cached(url, None, 300, fetch)
    return data if data and data.get('isPublic') else None


def inject_meta(page: str, title: str, description: str, url: str, image: str) -> str:
    t, d = html.escape(title, quote=True), html.escape(description, quote=True)
    tags = (
        f'<title>{t}</title>\n'
        f'    <meta name="description" content="{d}" />\n'
        f'    <link rel="canonical" href="{url}" />\n'
        f'    <meta property="og:type" content="article" />\n'
        f'    <meta property="og:title" content="{t}" />\n'
        f'    <meta property="og:description" content="{d}" />\n'
        f'    <meta property="og:url" content="{url}" />\n'
        f'    <meta property="og:image" content="{image}" />\n'
        f'    <meta name="twitter:card" content="summary_large_image" />\n'
    )
    page = re.sub(r'<title>.*?</title>', '', page, count=1, flags=re.S)
    page = re.sub(r'\s*<meta (name="description"|property="og:[^"]+"|name="twitter:[^"]+")[^>]*>', '', page)
    page = re.sub(r'\s*<link rel="canonical"[^>]*>', '', page)
    return page.replace('</head>', f'    {tags}  </head>', 1)


def _static_page(sub: str) -> Optional[str]:
    """A prerendered page from the static build (sample projects, guides…)."""
    url = f"{STATIC_SITE_URL}{BASE_PATH}/{sub.strip('/')}/index.html"

    def fetch():
        res = requests.get(url, timeout=15)
        text = _utf8(res)
        return text if res.status_code == 200 and '<html' in text[:200].lower() else ''

    return cached(url, None, 600, fetch) or None


REAL_ID = re.compile(r'^p/([A-Za-z0-9]{15,40})/?$')
SAFE_PATH = re.compile(r'^[A-Za-z0-9/_-]{0,200}$')


@share_bp.route('/share', defaults={'sub': ''}, methods=['GET'])
@share_bp.route('/share/<path:sub>', methods=['GET'])
def share(sub: str):
    """Any /research/<sub> page, as link-preview bots should see it."""
    try:
        page = _index_html()
    except Exception:
        return Response('Preview unavailable', status=502)
    html_out = page
    if not SAFE_PATH.match(sub or ''):
        return Response(page, mimetype='text/html')
    m = REAL_ID.match(sub or '')
    try:
        if m:
            html_out = _project_page(m.group(1), page) or page
        elif sub:
            html_out = _static_page(sub) or page
    except Exception:
        html_out = page
    res = Response(html_out, mimetype='text/html')
    res.headers['Cache-Control'] = 'public, max-age=300'
    return res


def _project_page(pid: str, page: str) -> Optional[str]:
    project = _public_project(pid)
    if not project:
        return None  # private or missing: the generic card
    stories = project.get('mode') == 'stories'
    title = f"{project.get('title') or 'Untitled'} · {'Story Nexus' if stories else 'Research Nexus'}"
    description = (project.get('question') or 'A project in the open on Open Research Nexus.')[:280]
    url = f"{PUBLIC_SITE_URL}{BASE_PATH}/p/{pid}"
    image = f"{PUBLIC_SITE_URL}{BASE_PATH}/og/{'stories' if stories else 'research'}.jpg"
    return inject_meta(page, title, description, url, image)
