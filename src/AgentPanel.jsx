import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Mascot from "./Mascot.jsx";
import Graphs, { GRAPHS } from "./Graphs.jsx";
import { NODES } from "./AgentGraph.jsx";
import ThinkingLoader from "./ThinkingLoader.jsx";
import Markdown, { CodeBlock } from "./Markdown.jsx";
import Rich from "./Artifact.jsx";
import Hud from "./Hud.jsx";

const PHASES = ["Collecting evidence", "Classifying the failure", "Analyzing with the local model", "Validating the fix"];
const PHASE_OF = { collect: 0, classify: 1, analyze: 2, propose: 3 };
const FOLLOW = ["Why did this build fail?", "Which change caused it?", "Give me the PDF report", "Show the flowchart", "Show graphs"];
const fresh = () => ({ id: null, model: null, status: "idle", nodes: {}, cls: null, why: null, cps: [], answer: "", conf: null, ctx: { used: 0, max: 4096 }, error: null, report: null, tools: [], tokens: 0 });

function apply(r, e) {
  switch (e.t) {
    case "meta": return { ...r, id: e.run, model: e.model, ctx: { ...r.ctx, max: e.ctx } };
    case "node": {
      const p = r.nodes[e.id] || {};
      const nodes = { ...r.nodes, [e.id]: { ...p, state: e.state, detail: e.detail ?? p.detail, start: p.start ?? e.at, end: e.state === "running" ? undefined : e.at } };
      return { ...r, nodes, status: e.id === "approve" && e.state === "waiting" ? "awaiting" : r.status };
    }
    case "class": return { ...r, cls: e.value, why: e.why };
    case "ctx": return { ...r, ctx: { used: e.used, max: e.max } };
    case "cp": return { ...r, cps: [...r.cps, { id: e.id, node: e.node, at: e.at }] };
    case "tool": return { ...r, tools: [...r.tools, { name: e.name, result: e.result, at: e.at }] };
    case "token": return { ...r, answer: r.answer + e.v, tokens: r.tokens + 1, firstTok: r.firstTok ?? e.at, lastTok: e.at };
    case "confidence": return { ...r, conf: e.value };
    case "error": return { ...r, status: "error", error: e.msg };
    default: return r;
  }
}

const SAY = {
  idle: ["Pick a failed build and hit Run triage.", "Logs, diffs, stages. I read them so you don't have to."],
  collect: ["Pulling stages, console and the commit…", "Reading the log. All of it. Even the boring bits."],
  classify: ["Sorting this into test, build, sonar, docker or infra…"],
  analyze: ["Asking the local model. It's small, so give it a minute.", "Comparing the assertion with the diff…"],
  propose: ["Double-checking my own fix…"],
  worried: ["I'm not sure about this one. Your call."],
  awaiting: ["Looks right to me. Approve if you agree."],
  approved: ["Done. Report's ready."],
  rejected: ["Okay, discarded. Run me again if you like."],
  stopped: ["Stopped. Nothing was recorded."],
  needs_human: ["Low confidence. I'm not posting a guess."],
  error: ["Something broke on the way. Check the API."],
};
function moodOf(run, active) {
  if (run.status === "error") return "dizzy";
  if (run.status === "approved") return "happy";
  if (run.status === "needs_human") return "worried";
  if (run.status === "rejected" || run.status === "stopped") return "sad";
  if (run.status === "awaiting") return run.conf === "low" || run.conf === "unknown" ? "worried" : "happy";
  if (run.status === "running") return active?.id === "classify" ? "thinking" : "working";
  return "idle";
}
function sayOf(run, active, mood) {
  const pool = run.status === "running" ? SAY[active?.id] || SAY.collect
    : run.status === "awaiting" ? (mood === "worried" ? SAY.worried : SAY.awaiting)
    : SAY[run.status] || SAY.idle;
  return pool[Math.floor((run.id ? run.id.charCodeAt(0) : 0) + (run.tools?.length || 0)) % pool.length];
}

function firstCode(md) {
  const m = md.match(/```\w*\n([\s\S]*?)```/);
  return m ? m[1].trim() : null;
}
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

function Timeline({ run, elapsed }) {
  const rows = NODES.filter((n) => run.nodes[n.id]?.start !== undefined);
  const total = Math.max(1000, ...rows.map((n) => run.nodes[n.id].end ?? elapsed));
  const pct = Math.min(100, (run.ctx.used / run.ctx.max) * 100);
  return (
    <div className="timeline">
      <div className="tl-rows">
        {rows.map((n) => {
          const s = run.nodes[n.id];
          const end = s.end ?? elapsed;
          return (
            <div key={n.id} className="tl-row">
              <span>{n.label}</span>
              <div className="track"><i className={s.state} style={{ left: `${(s.start / total) * 100}%`, width: `${Math.max(1.2, ((end - s.start) / total) * 100)}%` }} /></div>
              <span className="mono">{((end - s.start) / 1000).toFixed(1)}s</span>
            </div>
          );
        })}
      </div>
      <div className="ctx">
        <span className="lbl">Model context (est.)</span>
        <div className="meter"><i style={{ width: `${pct}%` }} /></div>
        <span className="mono">{run.ctx.used.toLocaleString()} / {run.ctx.max.toLocaleString()} tokens</span>
      </div>
    </div>
  );
}

export default function AgentPanel({ detail, number, onJump, mascot = true, hidden = false, graph = "tree", onGraph }) {
  const [pick, setPick] = useState(graph);
  useEffect(() => setPick(graph), [graph]);
  const kind = GRAPHS.some(([id]) => id === pick) ? pick : "tree";
  const setKind = (g) => { setPick(g); onGraph?.(g); };
  const [big, setBigS] = useState(() => { try { return localStorage.getItem("graphBig") === "1"; } catch (e) { return false; } });
  const setBig = (v) => { setBigS(v); try { localStorage.setItem("graphBig", v ? "1" : "0"); } catch (e) {} };
  const cap = Math.max(240, Math.min(340, Math.round(window.innerHeight * 0.34))); // compact graph height
  const [model, setModel] = useState("local model");
  useEffect(() => { fetch("/api/info").then((r) => r.json()).then((d) => setModel(d.model)).catch(() => {}); }, []);
  const [run, setRun] = useState(fresh);
  const [elapsed, setElapsed] = useState(0);
  const [chat, setChat] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const t0 = useRef(0);
  const abortRef = useRef(null);
  const startRef = useRef(null);
  const [open, setOpen] = useState(false);
  const endRef = useRef(null);
  const [view, setViewS] = useState(() => { try { return localStorage.getItem("agentView") || "graph"; } catch (e) { return "graph"; } });
  const setView = (v) => { setViewS(v); try { localStorage.setItem("agentView", v); } catch (e) {} };
  const [seen, setSeen] = useState(0);
  const msgs = chat.length + (run.answer ? 1 : 0) + (run.status === "awaiting" ? 1 : 0);
  useEffect(() => { if (view === "chat") setSeen(msgs); }, [view, msgs]);

  useEffect(() => { if (view === "chat") endRef.current?.scrollIntoView({ block: "end" }); }, [run.answer, chat, run.status, view]);
  useEffect(() => {
    if (run.status !== "running") return;
    const t = setInterval(() => setElapsed(performance.now() - t0.current), 150);
    return () => clearInterval(t);
  }, [run.status]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 1600); return () => clearTimeout(t); }, [toast]);

  // restore a checkpointed run (page reload, or started by the Jenkins hook)
  useEffect(() => {
    fetch(`/api/builds/${number}/run`).then((r) => r.json()).then((d) => {
      if (!d) return;
      const done = { state: "done", start: 0, end: 0 };
      setRun((r) => r.status !== "idle" ? r : { ...r, id: d.run, status: d.status, answer: d.answer, conf: d.conf, cls: d.cls, model: d.model, report: d.report,
        nodes: { collect: done, classify: done, analyze: done, propose: done, approve: { ...done, state: d.status === "awaiting" ? "waiting" : d.status === "approved" ? "done" : "failed" } } });
    }).catch(() => {});
  }, [number]);

  const activeId = NODES.find((n) => run.nodes[n.id]?.state === "running")?.id;
  async function start() {
    setRun({ ...fresh(), status: "running" });
    setChat([]); t0.current = performance.now(); setElapsed(0);
    const ac = new AbortController(); abortRef.current = ac;
    try {
      const res = await fetch(`/api/builds/${number}/triage`, { method: "POST", signal: ac.signal });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop();
        for (const l of lines) if (l.trim()) setRun((r) => apply(r, JSON.parse(l)));
      }
    } catch (e) {
      setRun((r) => (e.name === "AbortError" ? { ...r, status: "stopped" } : { ...r, status: "error", error: e.message }));
    }
  }
  startRef.current = start;
  const stop = () => abortRef.current?.abort();

  async function decide(decision) {
    const res = await fetch(`/api/runs/${run.id}/decision`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
    const d = await res.json();
    if (!res.ok) return setToast(d.error || "Decision failed");
    if (d.delivery) setToast(d.delivery);
    const at = Math.round(performance.now() - t0.current);
    setRun((r) => ({
      ...r, status: decision === "approve" ? "approved" : "rejected", report: d.report,
      nodes: { ...r.nodes, approve: { ...r.nodes.approve, state: decision === "approve" ? "done" : "failed", detail: decision === "approve" ? "approved" : "rejected", end: at },
        ...(decision === "approve" ? { report: { state: "done", detail: "ready", start: at, end: at } } : {}) },
    }));
  }

  async function ask(text) {
    const q = text.trim();
    if (!q || busy) return;
    const lead = run.answer ? [{ role: "user", content: "Triage this build." }, { role: "assistant", content: run.answer }] : [];
    const history = [...chat, { role: "user", content: q }];
    setChat([...history, { role: "assistant", content: "" }]); setInput(""); setBusy(true);
    const patch = (fn) => setChat((c) => { const x = [...c]; x[x.length - 1] = { ...x[x.length - 1], content: fn(x[x.length - 1].content) }; return x; });
    try {
      const res = await fetch(`/api/builds/${number}/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [...lead, ...history] }) });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader(), dec = new TextDecoder();
      while (true) { const { value, done } = await reader.read(); if (done) break; patch((t) => t + dec.decode(value, { stream: true })); }
    } catch (e) { patch(() => `Request failed: ${e.message}`); } finally { setBusy(false); }
  }

  const copy = (t, label) => navigator.clipboard.writeText(t).then(() => setToast(label + " copied"));
  const fix = firstCode(run.answer);
  const reportText = run.report || `# Triage report: build #${number}\n\n${run.answer}`;
  const reportRef = useRef(reportText); reportRef.current = reportText;
  useEffect(() => {
    const h = (e) => {
      if (e.detail === "run") startRef.current?.();
      if (e.detail === "stop") abortRef.current?.abort();
      if (e.detail === "chat") { setView("chat"); setTimeout(() => document.querySelector(".composer textarea")?.focus(), 60); }
      if (e.detail === "graph") setView("graph");
      if (e.detail === "copy-report") navigator.clipboard.writeText(reportRef.current).then(() => setToast("Report copied"));
    };
    window.addEventListener("triage", h);
    return () => window.removeEventListener("triage", h);
  }, []);
  const active = NODES.find((n) => run.nodes[n.id]?.state === "running");
  const running = run.status === "running";
  const lowConf = run.conf === "low" || run.conf === "unknown";
  const report = reportText;
  const mood = moodOf(run, active);
  const say = sayOf(run, active, mood);
  const tps = run.tokens && run.lastTok > run.firstTok ? (run.tokens / ((run.lastTok - run.firstTok) / 1000)).toFixed(1) : null;
  const result = detail?.result || (detail?.building ? "RUNNING" : "…");

  return (
    <section className="agent" style={hidden ? { display: "none" } : undefined}>
      <header className="agent-head">
        <div className="who">
          {mascot && <Mascot mood={mood} size={68} />}
          <div>
            <h1>Build #{number} <span className={`tag ${result === "SUCCESS" ? "ok" : result === "FAILURE" ? "bad" : ""}`}>{result}</span></h1>
            <p>{detail?.failed_stage ? <>Failed at <b>{detail.failed_stage}</b></> : "No failed stage"}{run.model && <> · <span className="mono">{run.model}</span></>}</p>
            <AnimatePresence mode="wait">
              <motion.p key={say} className="say" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>{say}</motion.p>
            </AnimatePresence>
          </div>
        </div>
        <div className="head-actions">
          {running && <span className="clock mono">{(elapsed / 1000).toFixed(1)}s{tps && ` · ${tps} tok/s`}</span>}
          {running
            ? <motion.button whileTap={{ scale: 0.96 }} className="btn" onClick={stop}>Stop</motion.button>
            : <motion.button whileTap={{ scale: 0.96 }} className="btn primary" onClick={start} disabled={!detail}>{run.status === "idle" ? "Run triage" : "Run again"}</motion.button>}
        </div>
      </header>

      <div className="vtabs" role="tablist">
        <div className={`vt-pill ${view}`} />
        <button role="tab" aria-selected={view === "graph"} className={view === "graph" ? "on" : ""} onClick={() => setView("graph")}>
          <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="3.5" cy="8" r="1.8" /><circle cx="12.5" cy="3.5" r="1.8" /><circle cx="12.5" cy="12.5" r="1.8" /><path d="M5.2 7.4l5.6-3M5.2 8.6l5.6 3" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>Graph
        </button>
        <button role="tab" aria-selected={view === "chat"} className={view === "chat" ? "on" : ""} onClick={() => setView("chat")}>
          <svg viewBox="0 0 16 16" width="14" height="14"><path d="M2.5 3h11v7.5h-6L4 13.5v-3H2.5z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>Chat
          {view === "graph" && msgs > seen && <i className={`ub ${run.status === "awaiting" ? "warn" : ""}`}>{msgs - seen}</i>}
        </button>
        <span className="vt-hint"></span>
      </div>

      {view === "graph" && (
        <div className="gview">
          <div className={`panel graphpanel ${running ? "busy" : ""}`}>
            <div className="gp-head">
              <span className="lbl">Agent graph</span>
              <div className="gp-tools">
                <div className="seg-ctl sm" role="group" aria-label="Graph type">
                  {GRAPHS.map(([id, name]) => <button key={id} className={kind === id ? "on" : ""} aria-pressed={kind === id} onClick={() => setKind(id)}>{name}</button>)}
                </div>
                <button className="btn sm" onClick={() => setBig(!big)}>{big ? "Compact" : "Expand"}</button>
              </div>
            </div>
            <div className="gscroll"><Graphs key={kind} kind={kind} cap={big ? 0 : cap} run={run} number={number} detail={detail} model={run.model || model} decide={decide} /></div>
          </div>
          {run.status === "idle" && <div className="gidle"><Mascot mood="idle" size={64} /><p>No triage run yet. Hit <b>Run triage</b> and watch the agent work, or open <b>Chat</b> to ask for a PDF, flowchart or graphs.</p></div>}
          {run.status !== "idle" && <Hud run={run} elapsed={elapsed} tps={tps} running={running} />}
          {run.status !== "idle" && <div className="panel tlpanel"><Timeline run={run} elapsed={elapsed} /></div>}
          {run.status === "awaiting" && (
            <motion.div className="approval" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <div><b>Needs you</b><p>{lowConf ? "Low confidence, marked as needing a human." : "Review the fix in Chat, then decide."}</p></div>
              <div className="actions"><button className="btn" onClick={() => setView("chat")}>Read fix</button><button className="btn" onClick={() => decide("reject")}>Reject</button><button className="btn primary" onClick={() => decide("approve")}>Approve</button></div>
            </motion.div>
          )}
          {run.error && <div className="note bad">{run.error}</div>}
        </div>
      )}

      {view === "chat" && (<>
      <div className="thread">
        {run.status === "idle" && chat.length === 0 && (
          <div className="empty">
            <Mascot mood="idle" size={120} />
            <h3>No triage run yet</h3>
            <p>The agent reads the log, stages and commit through read-only tools, classifies the failure, asks the local model for a cause and a fix, then waits for your approval.</p>
          </div>
        )}
        {run.tools.length > 0 && (
          <div className="activity">
            <button className="act-head" onClick={() => setOpen((o) => !o)}>
              <span className="lbl">Tool calls · {run.tools.length}</span>
              <span className="mu">{running ? "live" : open ? "hide" : "show"}</span>
            </button>
            <AnimatePresence initial={false}>
              {(running || open) && (
                <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }}>
                  {run.tools.map((t, i) => (
                    <motion.li key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                      <svg viewBox="0 0 16 16" width="13" height="13"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      <span className="mono">{t.name}</span><span className="mu">{t.result}</span><span className="mono mu">{(t.at / 1000).toFixed(1)}s</span>
                    </motion.li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
        )}
        {running && !run.answer && <ThinkingLoader phases={PHASES} phase={PHASE_OF[active?.id] ?? 0} />}
        {run.error && <div className="note bad">{run.error}</div>}

        {run.answer && (
          <motion.article className="report" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="report-head">
              <span className="lbl">Triage report</span>
              <span className="chips">
                {run.cls && <span className="tag">{run.cls}</span>}
                {run.conf && <span className={`tag ${run.conf === "high" ? "ok" : run.conf === "low" || run.conf === "unknown" ? "bad" : ""}`}>{run.conf} confidence</span>}
                {run.cps.length > 0 && <span className="tag mono">{run.cps.length} checkpoints</span>}
              </span>
            </div>
            <Markdown text={run.answer} />
            {running && <span className="caret" />}
            {!running && (
              <div className="tools">
                {fix && <button className="btn" onClick={() => copy(fix, "Fix")}>Copy fix</button>}
                <button className="btn" onClick={() => copy(report, "Report")}>Copy report</button>
                <button className="btn" onClick={() => download(`triage-build-${number}.md`, report)}>Download .md</button>
                <button className="btn" onClick={() => onJump("Logs")}>Open logs</button>
                <button className="btn" onClick={() => onJump("History")}>Compare with green</button>
                {detail?.url && <a className="btn" href={detail.url} target="_blank" rel="noreferrer">Jenkins ↗</a>}
              </div>
            )}
          </motion.article>
        )}

        {run.status === "awaiting" && (
          <motion.div className="approval" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 28 }}>
            <div>
              <b>Needs you</b>
              <p>{lowConf ? "Confidence is low, so this is marked as needing a human. Nothing is recorded until you decide." : "Review the proposed fix. Nothing is recorded until you decide."}</p>
            </div>
            <div className="actions">
              <button className="btn" onClick={() => decide("reject")}>Reject</button>
              <button className="btn primary" onClick={() => decide("approve")}>Approve</button>
            </div>
          </motion.div>
        )}
        {run.status === "needs_human" && <p className="note">Needs a human: confidence is low, so nothing will be posted.</p>}
        {run.status === "approved" && <p className="note">Approved. The report is ready to copy or download above.</p>}
        {run.status === "rejected" && <p className="note">Rejected. The report was discarded.</p>}

        {chat.map((m, i) => m.role === "user"
          ? <div key={i} className="bubble">{m.content}</div>
          : <div key={i} className="reply">{m.content ? <Rich text={m.content} /> : <ThinkingLoader size="sm" phases={["Reading the evidence", "Writing response"]} interval={2400} />}</div>)}
        <div ref={endRef} />
      </div>

      <footer className="composer-wrap">
        {chat.length === 0 && <div className="suggestions">{FOLLOW.map((s) => <button key={s} className="chip" disabled={busy} onClick={() => ask(s)}>{s}</button>)}</div>}
        <div className="composer">
          <textarea rows={1} value={input} disabled={busy} placeholder="Ask a follow-up about this build"
            onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} />
          <button className="btn primary" disabled={busy || !input.trim()} onClick={() => ask(input)}>Send</button>
        </div>
        <p className="hint">Small local model; verify against the evidence. Tools are read-only.</p>
      </footer>
      </>)}
      {toast && <div className="toast">{toast}</div>}
    </section>
  );
}
