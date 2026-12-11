import { useEffect, useRef, useState } from "react";

/* API-compatible rebuild of affectUI's ThinkingLoader (phases, interval, phase,
   loop, done, doneLabel, size, variant) for React 18. To use the official one:
   npx shadcn@latest add https://www.affectui.com/r/thinking-loader.json  (needs React 19) */
const DEFAULT = ["Thinking", "Searching the web", "Reading sources", "Writing response"];

export default function ThinkingLoader({
  phases = DEFAULT,
  interval = 2200,
  phase,
  loop = false,
  done = false,
  doneLabel = (s) => `Thought for ${s}s`,
  size = "md",
  variant = "pill",
  className = "",
}) {
  const [auto, setAuto] = useState(0);
  const [secs, setSecs] = useState(0);
  const start = useRef(Date.now());
  const controlled = typeof phase === "number";
  const index = controlled ? phase : auto;

  useEffect(() => {
    if (done) {
      setSecs(Math.max(1, Math.round((Date.now() - start.current) / 1000)));
      return;
    }
    start.current = Date.now();
    setAuto(0);
  }, [done]);

  useEffect(() => {
    if (done || controlled) return;
    const t = setInterval(() => {
      setAuto((i) => (i + 1 < phases.length ? i + 1 : loop ? 0 : i));
    }, interval);
    return () => clearInterval(t);
  }, [done, controlled, loop, interval, phases.length]);

  const label = done
    ? typeof doneLabel === "function" ? doneLabel(secs) : doneLabel
    : phases[Math.min(index, phases.length - 1)];

  return (
    <div role="status" aria-live="polite" className={`tl tl-${size} tl-${variant} ${done ? "is-done" : ""} ${className}`}>
      <span className="tl-icon" aria-hidden="true">
        {done ? (
          <svg viewBox="0 0 16 16" width="14" height="14" className="tl-check">
            <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16" className="tl-spin">
            {Array.from({ length: 8 }).map((_, i) => (
              <line key={i} x1="12" y1="2.5" x2="12" y2="7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
                transform={`rotate(${i * 45} 12 12)`} style={{ animationDelay: `${-1 + i * 0.125}s` }} />
            ))}
          </svg>
        )}
      </span>
      <span className="tl-label" key={label}>
        <span className="tl-shimmer">{label}</span>
      </span>
    </div>
  );
}
