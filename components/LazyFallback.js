import { useEffect } from 'react';
import { isStaleBuildError, reloadOnce } from './ErrorBoundary';

// next/dynamic renders its `loading` component with { error } when the code
// fails to load, which on this site almost always means the page was opened
// before a redeploy. Without these, the chart or scene would silently be missing.

function useReloadOnStale(error) {
  useEffect(() => {
    if (error && isStaleBuildError(error)) reloadOnce();
  }, [error]);
}

/** For charts, the dish and the map: reloads once, then says what failed. */
export function LazyFallback({ error }) {
  useReloadOnStale(error);
  if (!error) return null;
  return (
    <p className="lazy-error">
      This part of the page did not load. <button onClick={() => window.location.reload()}>Reload the page</button>
    </p>
  );
}

/** For decorative 3D scenes: reloads once, otherwise the page works without it. */
export function LazyQuiet({ error }) {
  useReloadOnStale(error);
  return null;
}
