import { confirmDialog, toast } from "./ui.jsx";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

const dur = (ms) => { if (!ms) return "–"; const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? `${m}m ${s % 60}s` : `${s}s`; };

export function usePipelines(refreshMs = 15000) {
  const [list, setList] = useState([]);
  const [err, setErr] = useState(null);
  const load = () => fetch("/api/pipelines").then((r) => r.json()).then((d) => { setList(d); setErr(null); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, refreshMs); return () => clearInterval(t); }, []);
  return { list, err, reload: load };
}

export function PipelineForm({ onClose, onDone }) {
  const [f, setF] = useState({ name: "", job: "", repo: "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    const r = await fetch("/api/pipelines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const d = await r.json();
    if (!r.ok) return setErr(d.error || "Failed");
    onDone(d);
  }
  return (
    <motion.div className="modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
      <motion.form className="form" onSubmit={submit} onMouseDown={(e) => e.stopPropagation()} initial={{ y: 16, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 32 }}>
        <h2>Add pipeline</h2>
        <div className="field"><label>Display name</label><input className="inp" value={f.name} onChange={set("name")} placeholder="Payments API" autoFocus /></div>
        <div className="field"><label>Jenkins job name</label><input className="inp" value={f.job} onChange={set("job")} placeholder="payments-pipeline" required /></div>
        <div className="field"><label>GitHub repository</label><input className="inp" value={f.repo} onChange={set("repo")} placeholder="owner/payments-api" required /></div>
        {err && <p className="note bad">{err}</p>}
        <div className="actions" style={{ justifyContent: "flex-end" }}><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Add pipeline</button></div>
      </motion.form>
    </motion.div>
  );
}


const DAY = 86400000;
const dayKey = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDay = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const ago = (ts) => { const s = Math.max(1, Math.round((Date.now() - ts) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };
const stat = (b) => (b.building ? "RUNNING" : b.result || "UNKNOWN");

const useStored = (key, init) => {
  const [v, set] = useState(() => { try { return localStorage.getItem(key) || init; } catch (e) { return init; } });
  return [v, (x) => { set(x); try { localStorage.setItem(key, x); } catch (e) {} }];
};

function Seg({ value, onChange, options, label }) {
  return (
    <div className="seg-ctl sm" role="group" aria-label={label}>
      {options.map(([id, name]) => <button key={id} className={value === id ? "on" : ""} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  );
}

function Spark({ values, h = 28 }) {
  if (values.length < 2) return <div style={{ height: h }} />;
  const w = 120, max = Math.max(1, ...values), min = Math.min(...values), r = max - min || 1;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - 3 - ((v - min) / r) * (h - 8)).toFixed(1)}`).join(" ");
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" height={h}><path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>;
}

function Card({ label, value, sub, tone, spark, i }) {
  return (
    <motion.div className={`ov-card ${tone || ""}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.2 }}>
      <span className="ov-lbl">{label}</span>
      <b className="ov-val">{value}</b>
      <span className="ov-sub">{sub}</span>
      {spark && <div className="ov-spark">{spark}</div>}
    </motion.div>
  );
}

// Shared hover tooltip, clamped so it never leaves the panel.
function Tip({ at, children }) {
  return <div className="tip" style={{ left: `${Math.min(86, Math.max(14, at))}%` }}>{children}</div>;
}

function BuildsChart({ days, view, off }) {
  const [hov, setHov] = useState(null);
  const W = 640, H = 240, L = 28, R = 8, B = 26, T = 8, cw = W - L - R, ch = H - B - T;
  const ok = (d) => (off.ok ? 0 : d.ok), bad = (d) => (off.bad ? 0 : d.bad);
  const bars = view === "bars";
  const max = Math.max(4, ...days.map((d) => (bars ? ok(d) + bad(d) : Math.max(ok(d), bad(d)))));
  const step = cw / days.length, bw = Math.min(22, step * 0.6);
  const y = (v) => T + ch - (v / max) * ch, cx = (i) => L + step * i + step / 2;
  const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
  const every = Math.ceil(days.length / 7);
  const path = (get) => days.map((d, i) => `${i ? "L" : "M"}${cx(i).toFixed(1)} ${y(get(d)).toFixed(1)}`).join(" ");
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" onMouseLeave={() => setHov(null)}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 3} className="ax" textAnchor="end">{t}</text></g>)}
        {bars && days.map((d, i) => {
          const x = cx(i) - bw / 2, hOk = (ok(d) / max) * ch, hBad = (bad(d) / max) * ch;
          return <g key={d.t} className={`bar ${hov != null && hov !== i ? "dim" : ""}`}>
            {hOk > 0 && <rect x={x} y={T + ch - hOk} width={bw} height={hOk} rx="2" fill="var(--ok)" />}
            {hBad > 0 && <rect x={x} y={T + ch - hOk - hBad} width={bw} height={hBad} rx="2" fill="var(--bad)" />}
          </g>;
        })}
        {!bars && !off.ok && <path d={path(ok)} className="ln ok" />}
        {!bars && !off.bad && <path d={path(bad)} className="ln bad" />}
        {hov != null && !bars && <line x1={cx(hov)} x2={cx(hov)} y1={T} y2={T + ch} className="guide" />}
        {hov != null && !bars && !off.ok && <circle cx={cx(hov)} cy={y(days[hov].ok)} r="3.5" className="dotp" fill="var(--ok)" />}
        {hov != null && !bars && !off.bad && <circle cx={cx(hov)} cy={y(days[hov].bad)} r="3.5" className="dotp" fill="var(--bad)" />}
        {days.map((d, i) => <g key={d.t}>
          <rect x={L + step * i} y={T} width={step} height={ch} fill="transparent" onMouseEnter={() => setHov(i)} />
          {i % every === 0 && <text x={cx(i)} y={H - 8} className="ax" textAnchor="middle">{fmtDay(d.t)}</text>}
        </g>)}
      </svg>
      {hov != null && <Tip at={(cx(hov) / W) * 100}><b>{fmtDay(days[hov].t)}</b><span><i className="sd ok" />{days[hov].ok} passed</span><span><i className="sd bad" />{days[hov].bad} failed</span></Tip>}
    </div>
  );
}

function DurationChart({ days, view }) {
  const [hov, setHov] = useState(null);
  const pts = days.filter((d) => d.avg != null);
  if (pts.length < 2) return <p className="ov-empty">Not enough builds to draw a trend yet.</p>;
  const W = 640, H = 200, L = 40, R = 8, B = 26, T = 8, cw = W - L - R, ch = H - B - T;
  const max = Math.max(1, ...pts.map((d) => d.avg)), step = cw / days.length;
  const y = (v) => T + ch - (v / max) * ch, cx = (i) => L + step * i + step / 2;
  const line = days.map((d, i) => (d.avg != null ? [cx(i), y(d.avg), i] : null)).filter(Boolean);
  const d = line.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join(" ");
  const every = Math.ceil(days.length / 7), bars = view === "bars", bw = Math.min(22, step * 0.6);
  const cur = hov != null ? days[hov] : null;
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" onMouseLeave={() => setHov(null)}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} className="grid" /><text x={L - 8} y={y(max * f) + 3} className="ax" textAnchor="end">{dur(max * f)}</text></g>)}
        {bars ? line.map(([a, b, i]) => <rect key={i} x={a - bw / 2} y={b} width={bw} height={T + ch - b} rx="2" fill="var(--acc)" className={`bar ${hov != null && hov !== i ? "dim" : ""}`} />) : <path d={d} className="ln acc" />}
        {cur && cur.avg != null && !bars && <><line x1={cx(hov)} x2={cx(hov)} y1={T} y2={T + ch} className="guide" /><circle cx={cx(hov)} cy={y(cur.avg)} r="3.5" className="dotp" fill="var(--acc)" /></>}
        {days.map((dd, i) => <g key={dd.t}>
          <rect x={L + step * i} y={T} width={step} height={ch} fill="transparent" onMouseEnter={() => setHov(i)} />
          {i % every === 0 && <text x={cx(i)} y={H - 8} className="ax" textAnchor="middle">{fmtDay(dd.t)}</text>}
        </g>)}
      </svg>
      {cur && <Tip at={(cx(hov) / W) * 100}><b>{fmtDay(cur.t)}</b><span>{cur.avg != null ? `${dur(cur.avg)} avg · ${cur.ds.length} build${cur.ds.length === 1 ? "" : "s"}` : "No builds"}</span></Tip>}
    </div>
  );
}

function Breakdown({ ok, bad, other, run, view }) {
  const [hov, setHov] = useState(null);
  const total = ok + bad + other + run, R = 40, C = 2 * Math.PI * R;
  const parts = [["Passed", ok, "var(--ok)"], ["Failed", bad, "var(--bad)"], ["Running", run, "var(--acc)"], ["Other", other, "var(--bd2)"]];
  const pct = (v) => (total ? Math.round((v / total) * 100) : 0);
  let off = 0;
  const h = hov != null ? parts[hov] : null;
  return (
    <div className={`brk ${view}`}>
      {view === "donut" ? (
        <svg viewBox="0 0 110 110" width="140" height="140" onMouseLeave={() => setHov(null)}>
          <circle cx="55" cy="55" r={R} fill="none" stroke="var(--surf2)" strokeWidth="9" />
          {total > 0 && parts.map(([n, v, c], k) => {
            if (!v) return null;
            const len = (v / total) * C, el = <circle key={n} cx="55" cy="55" r={R} fill="none" stroke={c} strokeWidth="9" strokeDasharray={`${Math.max(0, len - 1.5)} ${C - Math.max(0, len - 1.5)}`} strokeDashoffset={-off} transform="rotate(-90 55 55)" className={`arc ${hov != null && hov !== k ? "dim" : ""}`} onMouseEnter={() => setHov(k)} />;
            off += len; return el;
          })}
          <text x="55" y="54" textAnchor="middle" className="brk-n">{h ? h[1] : total}</text>
          <text x="55" y="69" textAnchor="middle" className="ax">{h ? `${h[0].toLowerCase()} · ${pct(h[1])}%` : "builds"}</text>
        </svg>
      ) : null}
      <ul onMouseLeave={() => setHov(null)}>
        {parts.map(([n, v, c], k) => (
          <li key={n} className={hov === k ? "hi" : ""} onMouseEnter={() => setHov(k)}>
            {view === "donut"
              ? <><i style={{ background: c }} />{n}<b className="mono">{v}</b></>
              : <><span>{n}</span><div className="hbar"><i style={{ width: `${pct(v)}%`, background: c }} /></div><b className="mono">{v}</b></>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Pipelines({ active, onOpen, data }) {
  const { list, err, reload } = data;
  const [adding, setAdding] = useState(false);
  const [range, setRange] = useState(14);
  const [bView, setBView] = useStored("ov.builds", "bars");
  const [dView, setDView] = useStored("ov.duration", "line");
  const [sView, setSView] = useStored("ov.status", "donut");
  const [off, setOff] = useState({ ok: false, bad: false });
  async function remove(e, id) {
    e.stopPropagation();
    if (!(await confirmDialog({ title: "Remove pipeline?", body: "It is removed from this dashboard only. Jenkins is not touched.", action: "Remove pipeline" }))) return;
    const r = await fetch(`/api/pipelines/${id}`, { method: "DELETE" });
    if (!r.ok) toast((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`, "error"); else { toast("Pipeline removed", "success"); reload(); }
  }
  const all = useMemo(() => list.flatMap((p) => (p.builds || []).map((b) => ({ ...b, pid: p.id, pname: p.name }))), [list]);
  const m = useMemo(() => {
    const done = all.filter((b) => !b.building);
    const ok = done.filter((b) => b.result === "SUCCESS").length, bad = done.filter((b) => b.result === "FAILURE").length;
    const run = all.filter((b) => b.building).length;
    const today = dayKey(Date.now());
    const days = Array.from({ length: range }, (_, i) => ({ t: today - (range - 1 - i) * DAY, ok: 0, bad: 0, other: 0, ds: [] }));
    for (const b of done) { const d = days.find((x) => x.t === dayKey(b.timestamp)); if (!d) continue; if (b.result === "SUCCESS") d.ok++; else if (b.result === "FAILURE") d.bad++; else d.other++; if (b.duration) d.ds.push(b.duration); }
    days.forEach((d) => { d.avg = d.ds.length ? d.ds.reduce((a, c) => a + c, 0) / d.ds.length : null; });
    const durs = done.map((b) => b.duration).filter(Boolean);
    const rangeBuilds = days.reduce((a, d) => a + d.ok + d.bad + d.other, 0);
    return {
      ok, bad, run, other: done.length - ok - bad, days, rangeBuilds,
      rate: done.length ? Math.round((ok / done.length) * 100) : null,
      avg: durs.length ? durs.reduce((a, c) => a + c, 0) / durs.length : null,
      fails: all.filter((b) => b.result === "FAILURE").sort((a, b) => b.timestamp - a.timestamp).slice(0, 6),
      recent: [...all].sort((a, b) => b.timestamp - a.timestamp).slice(0, 8),
    };
  }, [all, range]);
  const healthy = list.filter((p) => !p.error && p.last && !p.last.building && p.last.result === "SUCCESS").length;
  const failing = list.filter((p) => p.last && p.last.result === "FAILURE").length;
  const down = list.filter((p) => p.error).length;
  const sparkRate = m.days.map((d) => (d.ok + d.bad ? (d.ok / (d.ok + d.bad)) * 100 : null)).filter((v) => v != null);
  return (
    <section className="pl-view ov">
      <div className="pl-head">
        <div><h1>Overview</h1><p>{list.length} pipeline{list.length === 1 ? "" : "s"} · last {range} days · live from Jenkins</p></div>
        <div className="ov-actions">
          <div className="seg-ctl">{[7, 14, 30].map((n) => <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>{n}d</button>)}</div>
          <button className="btn" onClick={reload}>Refresh</button>
          <button className="btn primary" onClick={() => setAdding(true)}>Add pipeline</button>
        </div>
      </div>
      {err && <p className="note bad">{err}</p>}

      <div className="ov-cards">
        <Card i={0} label="Pipelines" value={list.length} sub={`${healthy} healthy · ${failing} failing${down ? ` · ${down} unreachable` : ""}`} tone={failing || down ? "warn" : "good"} />
        <Card i={1} label="Pass rate" value={m.rate == null ? "–" : `${m.rate}%`} sub={`${m.ok} passed of ${m.ok + m.bad + m.other}`} tone={m.rate != null && m.rate < 60 ? "bad" : "good"} spark={<Spark values={sparkRate} />} />
        <Card i={2} label="Failed builds" value={m.bad} sub={m.fails[0] ? `Latest ${ago(m.fails[0].timestamp)} · ${m.fails[0].pname}` : "No failures"} tone={m.bad ? "bad" : "good"} spark={<Spark values={m.days.map((d) => d.bad)} />} />
        <Card i={3} label="Running now" value={m.run} sub={m.run ? "Builds in progress" : "Nothing running"} tone={m.run ? "run" : ""} />
        <Card i={4} label="Avg duration" value={m.avg == null ? "–" : dur(m.avg)} sub="Per completed build" spark={<Spark values={m.days.map((d) => d.avg).filter((v) => v != null)} />} />
      </div>

      <div className="ov-row two">
        <div className="ov-panel">
          <div className="ov-ph">
            <h3>Builds over time</h3>
            <div className="ov-tools">
              <span className="ov-leg">{[["ok", "Passed"], ["bad", "Failed"]].map(([k, n]) => <button key={k} className={`lg ${off[k] ? "off" : ""}`} aria-pressed={!off[k]} onClick={() => setOff({ ...off, [k]: !off[k] })}><i className={`sd ${k}`} />{n}</button>)}</span>
              <Seg label="Chart type" value={bView} onChange={setBView} options={[["bars", "Bars"], ["line", "Lines"]]} />
            </div>
          </div>
          {m.rangeBuilds ? <BuildsChart days={m.days} view={bView} off={off} /> : <p className="ov-empty">No builds in this range.</p>}
        </div>
        <div className="ov-panel">
          <div className="ov-ph"><h3>Status breakdown</h3><Seg label="Chart type" value={sView} onChange={setSView} options={[["donut", "Donut"], ["bars", "Bars"]]} /></div>
          <Breakdown ok={m.ok} bad={m.bad} other={m.other} run={m.run} view={sView} />
        </div>
      </div>

      <div className="ov-row two">
        <div className="ov-panel">
          <div className="ov-ph"><h3>Average build duration</h3><Seg label="Chart type" value={dView} onChange={setDView} options={[["line", "Line"], ["bars", "Bars"]]} /></div>
          <DurationChart days={m.days} view={dView} />
        </div>
        <div className="ov-panel">
          <div className="ov-ph"><h3>Recent failures</h3><span className="mu">click to triage</span></div>
          <ul className="ov-list">
            {m.fails.map((b) => <li key={b.pid + b.number} tabIndex={0} onClick={() => onOpen(b.pid, b.number)} onKeyDown={(e) => e.key === "Enter" && onOpen(b.pid, b.number)}><i className="sd bad" /><span><b>{b.pname}</b> <span className="mono">#{b.number}</span></span><span className="mu">{ago(b.timestamp)}</span></li>)}
            {!m.fails.length && <li className="ov-empty">No failed builds. Nice.</li>}
          </ul>
        </div>
      </div>

      <div className="ov-panel">
        <div className="ov-ph"><h3>Pipelines</h3><span className="mu">select one to open its builds and the agent</span></div>
        <div className="ov-table">
          <div className="ov-tr head"><span>Name</span><span>Status</span><span>Pass rate</span><span>Last 12 builds</span><span>Last build</span><span /></div>
          {list.map((p, i) => {
            const maxd = Math.max(1, ...(p.durations || [0]));
            const st = p.error ? ["Unreachable", "bad"] : !p.last ? ["No builds", ""] : p.last.building ? ["Running", "run"] : p.last.result === "SUCCESS" ? ["Healthy", "ok"] : p.last.result === "FAILURE" ? ["Failing", "bad"] : [(p.last.result || "Unknown").toLowerCase(), ""];
            return (
              <motion.div key={p.id} className={`ov-tr ${p.id === active ? "act" : ""}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} onClick={() => onOpen(p.id)}>
                <span><b>{p.name}</b><span className="sub mono">{p.job} · {p.repo}</span></span>
                <span><em className={`pill ${st[1]}`}>{st[0]}</em></span>
                <span className="mono">{p.rate == null ? "–" : `${p.rate}%`}</span>
                <span className="bars mini">{(p.results || []).map((r, k) => <i key={k} className={r === "SUCCESS" ? "ok" : r === "FAILURE" ? "bad" : r === "RUNNING" ? "run" : ""} style={{ height: `${Math.max(14, ((p.durations[k] || 0) / maxd) * 100)}%` }} />)}</span>
                <span className="mu">{p.last ? <><b className="mono">#{p.last.number}</b> · {p.last.timestamp ? ago(p.last.timestamp) : dur(p.last.duration)}</> : "–"}</span>
                <span><button className="x2" aria-label="Remove" onClick={(e) => remove(e, p.id)}>✕</button></span>
              </motion.div>
            );
          })}
        </div>
      </div>

      <div className="ov-panel">
        <div className="ov-ph"><h3>Recent activity</h3></div>
        <ul className="ov-list">
          {m.recent.map((b) => { const s = stat(b); return <li key={b.pid + b.number} tabIndex={0} onClick={() => onOpen(b.pid, b.number)} onKeyDown={(e) => e.key === "Enter" && onOpen(b.pid, b.number)}><i className={`sd ${s === "SUCCESS" ? "ok" : s === "FAILURE" ? "bad" : s === "RUNNING" ? "run pulse" : ""}`} /><span><b>{b.pname}</b> <span className="mono">#{b.number}</span> <span className="mu">{s.toLowerCase()}</span></span><span className="mu mono">{dur(b.duration)} · {ago(b.timestamp)}</span></li>; })}
          {!m.recent.length && <li className="ov-empty">No builds yet.</li>}
        </ul>
      </div>
      <AnimatePresence>{adding && <PipelineForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}</AnimatePresence>
    </section>
  );
}
