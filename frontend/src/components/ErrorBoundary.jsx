import React from 'react';

// After a redeploy, an open tab may ask for code files that no longer exist.
const STALE_BUILD = /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError|Loading chunk/i;
const RELOAD_KEY = 'orn:reloaded-for-update';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled error', error, info?.componentStack);
    if (STALE_BUILD.test(String(error?.message || error))) {
      try {
        if (!sessionStorage.getItem(RELOAD_KEY)) {
          sessionStorage.setItem(RELOAD_KEY, '1');
          window.location.reload();
        }
      } catch {
        /* storage blocked: show the message instead */
      }
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const home = import.meta.env.BASE_URL || '/';
    return (
      <div role="alert" className="flex min-h-screen items-center justify-center bg-paper px-6 text-ink">
        <div className="max-w-md text-center">
          <p className="font-mono text-2xs uppercase tracking-[0.2em] text-ink-3">Something went wrong</p>
          <h1 className="display mt-3 text-3xl">This page hit a snag.</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">
            Your saved work is safe. Reloading usually fixes it; if it keeps happening, go back to the start page.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button onClick={() => window.location.reload()} className="btn-primary">Reload</button>
            <a href={home} className="btn-secondary">Start page</a>
          </div>
        </div>
      </div>
    );
  }
}
