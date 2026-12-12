import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

// Canonical address and og:url for every route, without a trailing slash
// (the form the portfolio proxy serves). Private app routes are kept out of
// search results.
const SITE = (import.meta.env.VITE_PUBLIC_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const PRIVATE = /^\/(workspace|join|og-card|new)(\/|$)/;

function head(selector, create) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

export default function RouteMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const path = pathname.replace(/\/+$/, '');
    const url = `${SITE}${BASE}${path}`;
    head('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' })).href = url;
    head('meta[property="og:url"]', () => {
      const m = document.createElement('meta');
      m.setAttribute('property', 'og:url');
      return m;
    }).setAttribute('content', url);
    const robots = document.head.querySelector('meta[name="robots"]');
    if (PRIVATE.test(path)) {
      head('meta[name="robots"]', () => Object.assign(document.createElement('meta'), { name: 'robots' })).content = 'noindex';
    } else if (robots) {
      robots.remove();
    }
  }, [pathname]);
  return null;
}
