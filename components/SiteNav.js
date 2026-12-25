import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { Mark, GitHub } from './Icons';

export const REPO_URL = 'https://github.com/Partha81-star/EpicontrolAI';

const LINKS = [
  { href: '/lab', label: 'Lab' },
  { href: '/spread', label: 'Outbreak map' },
  { href: '/#how', label: 'How it works', hideSm: true },
];

export default function SiteNav({ compact = false, children }) {
  const { pathname } = useRouter();
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    if (compact) return undefined;
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [compact]);

  return (
    <nav className={`nav ${compact ? 'compact' : ''} ${solid ? 'solid' : ''}`} aria-label="Main">
      {children}
      <Link href="/" className="brand" aria-label="EpiControl AI home">
        <Mark />
        <span className="brand-name">EpiControl <span>AI</span></span>
      </Link>
      <div className="nav-links">
        {LINKS.map(l => (
          <Link key={l.href} href={l.href} className={l.hideSm ? 'hide-sm' : undefined} aria-current={pathname === l.href ? 'page' : undefined}>
            {l.label}
          </Link>
        ))}
      </div>
      <a className="nav-gh" href={REPO_URL} target="_blank" rel="noreferrer" aria-label="Source code on GitHub">
        <GitHub />
      </a>
    </nav>
  );
}
