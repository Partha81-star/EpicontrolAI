// Minimal stroke icons (24px grid). Decorative unless given a title.
const base = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

export const Play = p => <svg {...base} {...p}><path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none" /></svg>;
export const Pause = p => <svg {...base} {...p}><path d="M8 5v14M16 5v14" strokeWidth="3" /></svg>;
export const Replay = p => <svg {...base} {...p}><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></svg>;
export const LinkIcon = p => <svg {...base} {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>;
export const Printer = p => <svg {...base} {...p}><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></svg>;
export const Download = p => <svg {...base} {...p}><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></svg>;
export const Close = p => <svg {...base} {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>;
export const Send = p => <svg {...base} {...p}><path d="M4 12l16-8-6 16-2-7z" /></svg>;
export const Sliders = p => <svg {...base} {...p}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>;
export const Check = p => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" {...p}><path d="M2.5 6.2l2.3 2.3 4.7-4.9" stroke="#0B1D26" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const Chat = p => <svg {...base} {...p}><path d="M5 18l-1 3 4-1.5A9 9 0 1 0 5 18z" /></svg>;
export const GitHub = p => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
    <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.1c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.7-2.8 5.7-5.5 6 .4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z" />
  </svg>
);

/** Brand mark: a virion glyph whose spikes read as a target reticle. */
export const Mark = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <g stroke="#FF4F6E" strokeWidth="4" strokeLinecap="round">
      <path d="M32 6v9M32 49v9M6 32h9M49 32h9M13.6 13.6l6.4 6.4M44 44l6.4 6.4M13.6 50.4L20 44M44 20l6.4-6.4" />
    </g>
    <circle cx="32" cy="32" r="12" fill="#FF4F6E" />
    <circle cx="28" cy="28" r="3.5" fill="#0B1D26" opacity="0.35" />
  </svg>
);
