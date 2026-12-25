import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { Archivo } from 'next/font/google';
import ErrorBoundary, { isStaleBuildError, reloadOnce } from '../components/ErrorBoundary';
import '../styles/globals.css';

// One family, used across its width axis: expanded for headlines,
// condensed with tabular figures for data, normal width for reading.
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  display: 'swap',
});

export default function App({ Component, pageProps }) {
  const router = useRouter();

  // Code loaded outside React rendering (for example a chart or 3D scene
  // imported after the page opened) can also hit a file from an old build.
  useEffect(() => {
    const onRejection = e => { if (isStaleBuildError(e.reason)) reloadOnce(); };
    const onError = e => { if (isStaleBuildError(e.error || { message: e.message })) reloadOnce(); };
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError);
    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError);
    };
  }, []);

  return (
    <>
      <style jsx global>{`
        :root { --font-sans: ${archivo.style.fontFamily}; }
      `}</style>
      <ErrorBoundary resetKey={router.pathname}>
        <Component {...pageProps} />
      </ErrorBoundary>
    </>
  );
}
