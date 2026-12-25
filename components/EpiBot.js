import { useEffect, useRef, useState } from 'react';
import { Chat, Close, Send } from './Icons';

const SUGGESTIONS = [
  'Which policy should we pick?',
  'Why do hospitals matter so much?',
  'What does Rt mean here?',
  'How much does waiting a week cost?',
];

export default function EpiBot({ context, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [msgs, setMsgs] = useState([
    { role: 'assistant', content: 'I can explain anything in your current simulation: why the curve peaked when it did, what the AI planner chose, or which policy gives the best trade-off.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { setOpen(o => o || defaultOpen); }, [defaultOpen]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }); }, [msgs, busy]);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function ask(text) {
    const q = text.trim();
    if (!q || busy) return;
    setInput('');
    const history = msgs.slice(1).map(m => ({ role: m.role, content: m.content }));
    setMsgs(m => [...m, { role: 'user', content: q }]);
    setBusy(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: q, context, history }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `The assistant returned ${res.status}.`);
      setMsgs(m => [...m, { role: 'assistant', content: data.reply, source: data.source }]);
    } catch (err) {
      setMsgs(m => [...m, { role: 'assistant', content: `EpiBot could not answer: ${err.message} Check your connection and ask again.`, source: 'error' }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {open && (
        <section className="bot" role="dialog" aria-label="EpiBot assistant">
          <header className="bot-head">
            <div>
              <h2>EpiBot</h2>
              <p>Answers use the numbers from your current run</p>
            </div>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close EpiBot"><Close /></button>
          </header>
          <div className="bot-log" ref={logRef} aria-live="polite">
            {msgs.map((m, k) => (
              <div key={k} className={`msg ${m.role === 'user' ? 'msg-user' : 'msg-bot'}`}>
                {m.content}
                {m.source === 'offline' && <span className="msg-src">From the built-in guide (no language model connected)</span>}
              </div>
            ))}
            {busy && <div className="msg msg-bot" aria-label="EpiBot is typing"><span className="typing"><i /><i /><i /></span></div>}
          </div>
          {msgs.length < 3 && (
            <div className="bot-suggest">
              {SUGGESTIONS.map(s => <button key={s} onClick={() => ask(s)}>{s}</button>)}
            </div>
          )}
          <form className="bot-form" onSubmit={e => { e.preventDefault(); ask(input); }}>
            <label htmlFor="bot-input" className="sr-only">Ask EpiBot a question</label>
            <input id="bot-input" ref={inputRef} value={input} onChange={e => setInput(e.target.value)} placeholder="Ask about this outbreak" autoComplete="off" />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Send question"><Send /></button>
          </form>
        </section>
      )}
      <button className="bot-fab" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={open ? 'Close EpiBot' : 'Ask EpiBot'}>
        {open ? <Close /> : <Chat />}
        <span className="bot-fab-label">{open ? 'Close' : 'Ask EpiBot'}</span>
      </button>
    </>
  );
}
