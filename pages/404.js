import Head from 'next/head';
import Link from 'next/link';
import SiteNav from '../components/SiteNav';

export default function NotFound() {
  return (
    <>
      <Head><title>Page not found: EpiControl AI</title></Head>
      <SiteNav compact />
      <main className="notfound">
        <div>
          <h1 className="h2">This page was never infected</h1>
          <p>The address does not match any page. The simulation lives in the Lab, and the spread between cities is on the outbreak map.</p>
          <div className="hero-actions">
            <Link href="/lab" className="btn btn-primary">Open the Lab</Link>
            <Link href="/" className="btn btn-ghost">Go to the home page</Link>
          </div>
        </div>
      </main>
    </>
  );
}
