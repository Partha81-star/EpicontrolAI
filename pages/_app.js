import { Archivo } from 'next/font/google';
import '../styles/globals.css';

// One family, used across its width axis: expanded for headlines,
// condensed with tabular figures for data, normal width for reading.
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  display: 'swap',
});

export default function App({ Component, pageProps }) {
  return (
    <>
      <style jsx global>{`
        :root { --font-sans: ${archivo.style.fontFamily}; }
      `}</style>
      <Component {...pageProps} />
    </>
  );
}
