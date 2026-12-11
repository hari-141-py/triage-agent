import { AnimatePresence, motion } from "motion/react";

const LVL = { high: 0.9, medium: 0.55, low: 0.2 };

function Gauge({ conf }) {
  const v = LVL[conf] ?? 0;
  const cls = v > 0.7 ? "ok" : v > 0.4 ? "mid" : v > 0 ? "bad" : "none";
  return (
    <div className="gauge">
      <svg viewBox="0 0 120 70" aria-label={`confidence ${conf || "unknown"}`}>
        <path className="g-bg" d="M10 62 A50 50 0 0 1 110 62" pathLength="1" />
        <path className={`g-fg ${cls}`} d="M10 62 A50 50 0 0 1 110 62" pathLength="1" style={{ strokeDasharray: `${v} 1` }} />
        <circle className={`g-knob ${cls}`} cx={60 - Math.cos(Math.PI * v) * 50} cy={62 - Math.sin(Math.PI * v) * 50} r="4.5" style={{ opacity: v ? 1 : 0 }} />
      </svg>
      <b>{conf || "–"}</b><span>confidence</span>
    </div>
  );
}

// Live numbers + confidence gauge + tool-call feed shown under the graph.
export default function Hud({ run, elapsed, tps, running }) {
  const stats = [
    ["Elapsed", `${(elapsed / 1000).toFixed(1)}s`],
    ["Tokens", run.tokens],
    ["Speed", tps ? `${tps}/s` : "–"],
    ["Checkpoints", run.cps.length],
    ["Tool calls", run.tools.length],
  ];
  const feed = run.tools.slice(-4).reverse();
  return (
    <div className="hud">
      <div className="hud-stats">
        {stats.map(([k, v]) => (
          <div key={k} className={`stat ${running ? "live" : ""}`}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.b key={String(v)} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={{ duration: 0.18 }}>{v}</motion.b>
            </AnimatePresence>
            <span>{k}</span>
          </div>
        ))}
      </div>
      <Gauge conf={run.conf} />
      <ul className="feed">
        <AnimatePresence initial={false}>
          {feed.length === 0 && <li className="mu">Waiting for the first tool call…</li>}
          {feed.map((t) => (
            <motion.li key={t.name + t.at} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
              <i className="fd" /><span className="mono">{t.name}</span><span className="mu">{t.result}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
