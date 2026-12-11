// Four graph layouts. Each is drawn at a fixed size and scaled to fit the width and, in compact mode, a height cap.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

export const GRAPHS = [["tree", "Decision tree"], ["state", "State machine"], ["lanes", "Lanes"], ["fleet", "Fleet"]];
const LANES = ["test", "sonar", "docker", "generic"];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const laneOf = (c) => (!c ? null : LANES.includes(c) ? c : "generic");

const Cap = createContext(Infinity);

function Stage({ x = 0, y = 0, w, h, children }) {
  const cap = useContext(Cap);
  const ref = useRef(null), [k, setK] = useState(1);
  useLayoutEffect(() => {
    const floor = cap === Infinity ? 0.55 : 0.42;
    const ro = new ResizeObserver(([e]) => setK(Math.max(floor, Math.min(1, e.contentRect.width / w, cap / h))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [w, h, cap]);
  return (
    <div ref={ref} className="gx-wrap"><div style={{ width: w * k, height: h * k, margin: "0 auto" }}>
      <div className="gx" style={{ width: w, height: h, transform: `scale(${k})` }}>
        <div style={{ position: "absolute", left: -x, top: -y }}>{children}</div>
      </div>
    </div></div>
  );
}
const Box = ({ x, y, w, h, className = "", children, ...p }) => <div className={`gx-box ${className}`} style={{ left: x, top: y, width: w, height: h }} {...p}>{children}</div>;
const T = ({ x, y, className = "", children }) => <span className={`gx-t ${className}`} style={{ left: x, top: y }}>{children}</span>;
const Wires = ({ children }) => <svg className="gx-wires" width="1100" height="800">{children}</svg>;
const W = ({ d, on, c }) => <path d={d} className={on ? "on" : ""} style={c ? { stroke: c } : undefined} />;

function view(run) {
  const st = (id) => run.nodes[id]?.state || "idle";
  const secs = (id) => { const n = run.nodes[id]; return n?.end != null ? `${((n.end - n.start) / 1000).toFixed(1)}s` : null; };
  const text = (id) => (st(id) === "idle" ? "Not reached" : [secs(id), st(id) === "done" ? run.nodes[id].detail : st(id)].filter(Boolean).join(" · "));
  return { st, text, lane: laneOf(run.cls) };
}

function Tree({ run, number, detail, model, decide }) {
  const { lane } = view(run);
  const [sel, setSel] = useState(null);
  const cur = sel || lane || "test", i = LANES.indexOf(cur);
  useEffect(() => setSel(null), [run.id]);
  useEffect(() => {
    const h = (e) => {
      if (e.ctrlKey || e.metaKey || e.target.closest("input,textarea,select") || document.querySelector(".modal-back")) return;
      const n = "1234".indexOf(e.key);
      if (e.key.length === 1 && n >= 0) { e.stopPropagation(); setSel(LANES[n]); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);
  const ys = [75, 289, 433, 506], hs = [66, 46, 46, 44], mid = [108, 312, 456, 528];
  const wait = run.status === "awaiting";
  const pick = run.conf === "low" || run.conf === "unknown" ? "reject" : "approve";
  const branch = (k) => `M313 282 H322 Q331 282 331 273 V${mid[k] + (mid[k] < 282 ? 9 : -9)} Q331 ${mid[k]} 340 ${mid[k]} H348`;
  return (
    <Stage x={40} w={940} h={610} y={0}>
      <Wires>
        {LANES.map((l, k) => k !== i && <W key={l} d={branch(k)} />)}
        <W d={branch(i)} on />
        <W on d={`M578 ${mid[i]} H585 Q593 ${mid[i]} 593 ${mid[i] - 8} V40 Q593 32 601 32 H609`} />
        <W d="M626 51 V145 Q626 154 636 154 M626 85 Q626 94 636 94" />
      </Wires>
      {detail?.result === "FAILURE" && <T x={61} y={132} className="gx-risk">Build failed</T>}
      <Box x={58} y={163} w={255} h={240}>
        <T x={19} y={19} className="b">Triage agent</T><T x={19} y={41} className="m">{model}</T>
        <div className="gx-q">Build #{number} {detail?.failed_stage ? `failed at ${detail.failed_stage}` : "needs a look"} – what should I do?</div>
        <div className="gx-p">{detail ? `${detail.stages.length} stages · ${detail.log.total_lines} log lines read.` : "Evidence not loaded."}</div>
      </Box>
      {LANES.map((l, k) => (
        <Box key={l} x={348} y={ys[k]} w={230} h={hs[k]} className={`btnish ${k === i ? "sel" : "faded"}`} onClick={() => setSel(l)}>
          <T x={15} y={13} className="gx-key">{k + 1}</T><T x={76} y={12} className="b">{cap(l)} analyzer</T>
          {l === lane && k === 0 ? <T x={45} y={35} className="a">Agent's pick</T> : l === lane && <T x={160} y={26} className="a">picked</T>}
        </Box>
      ))}
      <Box x={609} y={14} w={202} h={37}><T x={12} y={8} className="b">Record the report?</T></Box>
      {[["approve", 61, "Approve the fix", "Report becomes available"], ["reject", 134, "Reject it", "Nothing is recorded"]].map(([d, y, t, s]) => (
        <Box key={d} x={636} y={y} w={327} h={67} className={`btnish ${wait ? (d === pick ? "sel soft" : "") : "faded"}`} onClick={() => wait && decide(d)}>
          <T x={43} y={7} className="b">{t}</T>{wait && d === pick && <T x={229} y={9} className="a">Agent's pick</T>}<T x={12} y={35} className="m">{s}</T>
        </Box>
      ))}
      <T x={58} y={573} className="m">Pick a branch <kbd>1</kbd> – <kbd>4</kbd></T>
    </Stage>
  );
}

const COL = [107, 341, 575, 809], ROW = [175, 320, 465];
const SM = [ // id, label, column, row, dot colour
  ["collect", "Collect context", 0, 0, "#8b5cf6"], ["commit", "Read commit", 0, 1, "#6366f1"], ["classify", "Classify", 1, 0, "#0ea5e9"],
  ["route", "Route analyzer", 1, 1, "#f97316"], ["analyze", "Analyze", 2, 0, "#3b82f6"], ["propose", "Propose fix", 2, 1, "#84cc16"],
  ["error", "Error", 2, 2, "#ef4444"], ["approve", "Waiting for you", 3, 0, "#eab308"], ["report", "Report", 3, 1, "#22c55e"],
];
const SE = [ // from, to, path, label x, label y
  [null, "collect", "M70 211 H104", 0, 0], ["collect", "commit", "M178 247 V317", 178, 283], ["collect", "classify", "M294 211 H338", 317, 211],
  ["classify", "route", "M412 247 V317", 412, 283], ["route", "analyze", "M528 356 H552 V211 H572", 551, 283], ["analyze", "propose", "M692 247 V317", 692, 283],
  ["analyze", "error", "M762 230 H786 V501 H765", 786, 402], ["propose", "approve", "M762 356 H786 V230 H806", 786, 330], ["approve", "report", "M926 247 V317", 926, 283],
];
function Machine({ run, model }) {
  const { st, text, lane } = view(run);
  const state = (id) => id === "commit" ? (run.tools.some((t) => t.name === "github.commit") ? "done" : "idle")
    : id === "route" ? (lane ? "done" : "idle") : id === "error" ? (run.error ? "failed" : "idle") : st(id);
  const hit = (a, b) => (!a ? run.status !== "idle" : state(a) !== "idle" && state(b) !== "idle");
  const now = SM.find(([id]) => ["running", "waiting"].includes(state(id)));
  return (
    <Stage x={24} y={22} w={1006} h={567}>
      <Box x={24} y={22} w={1005} h={565} className="frame" />
      <T x={50} y={49} className="b">Agent</T><T x={112} y={49} className="m">{model}</T>
      <T x={793} y={49} className="gx-pill">{now ? `Running · ${now[1]}` : cap(run.status)}</T>
      <Wires>{SE.map(([a, b, d]) => <path key={d} d={d} className={hit(a, b) ? "lit" : ""} markerEnd="url(#gxa)" />)}
        <defs><marker id="gxa" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" className="head" /></marker></defs>
        <circle cx="62" cy="211" r="8" className="start" /></Wires>
      {SE.slice(1).map(([a, b, d, x, y]) => <span key={d} className="gx-count" style={{ left: x, top: y }}>{hit(a, b) ? 1 : 0}×</span>)}
      {SM.map(([id, label, c, r]) => {
        const s = state(id);
        return (
          <Box key={id} x={COL[c]} y={ROW[r]} w={188} h={73} className={`solid ${s === "running" || s === "waiting" ? "sel" : ""}`}>
            <i className="gx-dot" style={{ left: 16, top: 18 }} /><T x={36} y={12} className="b">{label}</T>
            <T x={36} y={41} className="m cut">{id === "commit" || id === "route" ? (s === "idle" ? "Not reached" : id === "route" ? lane : "done") : id === "error" ? (run.error ? "failed" : "Not reached") : text(id)}</T>
          </Box>
        );
      })}
    </Stage>
  );
}

const LEG = [["Collector", "#3b82f6", 36, 130], ["Router", "#a855f7", 173, 120], ["Analyzer", "#14b8a6", 299, 120], ["Tools", "#f59e32", 426, 157], ["You", "#ec4899", 589, 99], ["Reporter", "#6366f1", 694, 133]];
const P = [ // label, x, y, colour index, step, label dx, label dy
  ["Stages", 78, 195, 3, "collect"], ["Console", 174, 195, 3, "collect"], ["Commit", 270, 195, 3, "collect"],
  ["Failure", 78, 415, 0, "collect", 0, 25], ["Collect", 174, 415, 0, "collect", -46, -20], ["Evidence", 367, 415, 0, "collect", 0, 25],
  ["Classify", 270, 305, 1, "classify"], ["Route", 367, 305, 1, "classify", 0, 25], ["Prompt", 463, 305, 1, "classify"],
  ["Load model", 270, 525, 2, "analyze", 0, 25], ["Analyze", 367, 525, 2, "analyze"], ["Draft fix", 463, 525, 2, "analyze", 50, 0],
  ["Propose", 558, 415, 0, "propose", 36, -20], ["Confidence", 655, 415, 0, "propose", 0, 25], ["Approval", 847, 415, 0, "approve", 50, 0],
  ["Review", 751, 525, 4, "approve", 0, 25], ["Decide", 847, 525, 4, "approve", 0, 25], ["Report", 943, 305, 5, "report"],
];
const L = [ // colour index, step that lights it, path
  [3, "collect", "M78 195H270"], [3, "classify", "M270 195L367 305"], [0, "collect", "M78 415H367"], [1, "classify", "M174 415L270 305H463"],
  [2, "analyze", "M174 415L270 525H463"], [1, "propose", "M463 305L558 415"], [2, "propose", "M463 525L558 415"], [0, "propose", "M367 415H847"],
  [4, "approve", "M558 415L668 520Q674 525 684 525H847V415"], [5, "report", "M847 415L943 305"],
];
function Lanes({ run, number }) {
  const { st } = view(run);
  return (
    <Stage x={8} y={14} w={1006} h={710}>
      <Box x={8} y={14} w={1005} h={708} className="frame" />
      <T x={36} y={42} className="b">Build #{number}</T>
      {LEG.map(([n, , x, w]) => <Box key={n} x={x} y={74} w={w} h={36} className="solid"><i className="gx-bar" /><T x={35} y={8} className="b sm">{n}</T></Box>)}
      <Wires>
        {L.map(([, s, d]) => <W key={d} d={d} on={st(s) !== "idle"} />)}
        {P.map(([n, x, y, , s]) => st(s) === "running"
          ? <rect key={n} x={x - 13} y={y - 13} width="26" height="26" rx="7" className="gx-live" />
          : <circle key={n} cx={x} cy={y} r="7" className={`stop ${st(s) === "idle" ? "idle" : ""}`} />)}
      </Wires>
      {P.map(([n, x, y, , s, dx = 0, dy = -25]) => <span key={n} className={`gx-lbl ${st(s) === "idle" ? "off" : ""}`} style={{ left: x + dx, top: y + dy }}>{n}</span>)}
    </Stage>
  );
}

const STEPS = { collect: "Read stages, log and commit", classify: "Sort the failure by rules", analyze: "Ask the local model", approve: "Hand the fix to a human" };
const NAMES = { collect: "Collector", classify: "Classifier", analyze: "Analyzer", approve: "Approval" };
const TAG = { idle: "• Queued", running: "◌ Running", done: "✓ Done", waiting: "• Needs you", failed: "✕ Failed" };
function Fleet({ run, model }) {
  const { st, text, lane } = view(run);
  const [sel, setSel] = useState(null);
  const cur = sel || lane || "test", i = LANES.indexOf(cur), live = cur === (lane || "test");
  const from = 128 + i * 130 + 60, ys = [154, 287, 419, 552];
  const ids = Object.keys(STEPS), state = (id) => (live ? st(id) : "idle");
  const count = (s) => ids.filter((id) => st(id) === s).length;
  return (
    <Stage x={30} y={70} w={762} h={590}>
      <T x={50} y={85} className="b">Fleet</T>
      <T x={386} y={85} className="m">4 analyzers / 4 steps   {count("running")} running   {count("waiting")} needs you   {run.tokens} tok</T>
      <Wires>{ys.map((y) => <W key={y} on={live && state(ids[ys.indexOf(y)]) !== "idle"} d={`M406 ${from} H432 Q441 ${from} 441 ${from + Math.sign(y - from) * 9} V${y - Math.sign(y - from) * 9} Q441 ${y} 450 ${y} H476`} />)}<circle cx="406" cy={from} r="4" className="port" /></Wires>
      {LANES.map((l, k) => (
        <Box key={l} x={46} y={128 + k * 130} w={360} h={120} className={`btnish ${k === i ? "sel soft" : "faded"}`} onClick={() => setSel(l)}>
          <T x={18} y={13} className="b">{cap(l)} lead</T><T x={18} y={32} className="m sm">{model}</T>
          <span className={`gx-tag ${l === lane ? run.status : ""}`}>{l === lane ? cap(run.status) : "Idle"}</span>
          <T x={18} y={58} className="m">Handle {l} failures</T><T x={18} y={90} className="m sm">{l === lane ? `${run.tools.length} tool calls` : "Not routed"}</T>
        </Box>
      ))}
      {ids.map((id, k) => (
        <Box key={id} x={476} y={[128, 261, 393, 526][k]} w={301} h={120}>
          <T x={18} y={13} className="b">{NAMES[id]}</T><T x={18} y={32} className="m sm">{id === "analyze" ? model : id === "approve" ? "You" : "Rules"}</T>
          <span className={`gx-tag ${state(id)}`}>{TAG[state(id)]}</span>
          <T x={18} y={58} className="m cut">{STEPS[id]}</T><T x={13} y={90} className="m sm">{live ? text(id) : "Not reached"}</T>
        </Box>
      ))}
    </Stage>
  );
}

export default function Graphs({ kind, cap = 0, ...p }) {
  const C = { tree: Tree, state: Machine, lanes: Lanes, fleet: Fleet }[kind] || Tree;
  return <Cap.Provider value={cap || Infinity}><C {...p} /></Cap.Provider>;
}
