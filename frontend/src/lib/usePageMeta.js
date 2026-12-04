import { useEffect } from 'react';

const DEFAULT_TITLE = 'Open Research Nexus · Research, written in the open';

function setMeta(selector, attr, value) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    const [k, v] = selector.match(/\[(\w+(?::\w+)?)="([^"]+)"\]/).slice(1);
    el.setAttribute(k, v);
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

// Per-page <title>, description and Open Graph tags (Google renders JS; link
// unfurlers get the prerendered / server-rendered versions instead).
export default function usePageMeta({ title, description }) {
  useEffect(() => {
    const prev = document.title;
    if (title) document.title = title;
    if (description) {
      const d = description.slice(0, 280);
      setMeta('meta[name="description"]', 'content', d);
      setMeta('meta[property="og:description"]', 'content', d);
    }
    if (title) setMeta('meta[property="og:title"]', 'content', title);
    return () => {
      document.title = prev || DEFAULT_TITLE;
    };
  }, [title, description]);
}
