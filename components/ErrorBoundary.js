import { Component } from 'react';

const RELOAD_KEY = 'epicontrol-stale-reload';

// A script from an older deployment is gone: the page was opened before the
// site was redeployed, then tried to load code that only the old build had.
export function isStaleBuildError(err) {
  const text = `${err?.name || ''} ${err?.message || ''}`;
  return /ChunkLoadError|Loading (CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(text);
}

// Reload to pick up the current build, at most once every 30 seconds so a
// genuinely missing file cannot cause a reload loop.
export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Storage blocked: reload anyway.
  }
  window.location.reload();
  return true;
}

/** Replaces the blank "Application error" screen with a way back in. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, reloading: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('EpiControl page error:', error, info?.componentStack);
    if (isStaleBuildError(error) && reloadOnce()) this.setState({ reloading: true });
  }

  componentDidUpdate(prev) {
    // Navigating to another page clears the error.
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null, reloading: false });
  }

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="crash" role="alert">
        <div>
          <h1 className="h2">{reloading ? 'Loading the latest version' : 'This page hit an error'}</h1>
          <p>
            {reloading
              ? 'EpiControl was updated while this page was open. Reloading now.'
              : 'Reload to start again. Your scenario settings are kept in the address bar.'}
          </p>
          {!reloading && (
            <div className="crash-actions">
              <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload the page</button>
              <button className="btn btn-ghost" onClick={() => { window.location.href = '/'; }}>Go to the home page</button>
            </div>
          )}
        </div>
      </main>
    );
  }
}
