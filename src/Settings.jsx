import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GRAPHS } from "./Graphs.jsx";
import { Dropdown, GraphPicker, confirmDialog, toast } from "./ui.jsx";
import { PipelineForm } from "./Pipelines.jsx";

const SECTIONS = ["General", "Agent", "Reports", "Connections", "Pipelines", "Guardrails", "Shortcuts"];
const Tog = ({ on, set, disabled }) => <button role="switch" aria-checked={on} disabled={disabled} className={`tog ${on ? "on" : ""}`} onClick={() => set(!on)}><i /></button>;
const Row = ({ t, d, children }) => <div className="row"><div><b>{t}</b><span className="d">{d}</span></div>{children}</div>;

function General({ prefs, setPrefs, theme, toggleTheme }) {
  return (
    <>
      <h3>General</h3><p className="lead">How the dashboard looks and behaves in this browser.</p>
      <Row t="Theme" d="Light or dark."><div className="seg2">{["dark", "light"].map((t) => <button key={t} className={theme === t ? "on" : ""} onClick={() => theme !== t && toggleTheme()}>{t}</button>)}</div></Row>
      <GraphPicker graphs={GRAPHS} value={prefs.graph} onChange={(graph) => setPrefs({ graph })} />
      <Row t="Animations" d="Reduced turns off most motion."><div className="seg2">{["full", "reduced"].map((t) => <button key={t} className={prefs.motion === t ? "on" : ""} onClick={() => setPrefs({ motion: t })}>{t}</button>)}</div></Row>
      <Row t="Show the cloud assistant" d="The mascot next to the build title."><Tog on={prefs.mascot} set={(v) => setPrefs({ mascot: v })} /></Row>
      <Row t="Refresh interval" d={`Build list refreshes every ${prefs.refresh}s.`}><input type="range" min="5" max="60" step="5" value={prefs.refresh} onChange={(e) => setPrefs({ refresh: Number(e.target.value) })} /></Row>
      <Row t="Auto-run triage on new failures" d="When a newer failed build appears, select it and start triage."><Tog on={prefs.autoTriage} set={(v) => setPrefs({ autoTriage: v })} /></Row>
      <Row t="Reset local preferences" d="Clears theme, motion and these options."><button className="btn" onClick={async () => { if (await confirmDialog({ title: "Reset local preferences?", body: "Theme, graph, motion and other choices saved in this browser will be cleared.", action: "Reset preferences" })) { localStorage.clear(); location.reload(); } }}>Reset</button></Row>
    </>
  );
}

function Agent() {
  const [s, setS] = useState(null), [models, setModels] = useState([]), [saved, setSaved] = useState(false);
  useEffect(() => { fetch("/api/settings").then((r) => r.json()).then(setS); fetch("/api/models").then((r) => r.json()).then(setModels); }, []);
  if (!s) return <div className="sk" style={{ height: 160 }} />;
  const save = async () => {
    try {
      const r = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setS(d); setSaved(true); setTimeout(() => setSaved(false), 1500); toast("Agent settings saved", "success");
    } catch (e) { toast(`Settings not saved: ${e.message}`, "error"); }
  };
  const opts = Array.from(new Set([s.model, ...models]));
  return (
    <>
      <h3>Agent</h3><p className="lead">Applies to triage runs and follow-up chat. Saved on the server.</p>
      <Row t="Model" d={models.length ? "Installed in Ollama." : "Could not list Ollama models, type one in .env."}><Dropdown label="Model" value={s.model} options={opts.map((m) => [m, m])} onChange={(model) => setS({ ...s, model })} /></Row>
      <Row t="Temperature" d={`${s.temperature}. Low is steadier, 0.2 or less is recommended for triage.`}><input type="range" min="0" max="1" step="0.05" value={s.temperature} onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })} /></Row>
      <Row t="Context window" d={`${s.num_ctx} tokens. Larger needs more RAM.`}><div className="seg2">{[2048, 4096, 8192].map((n) => <button key={n} className={s.num_ctx === n ? "on" : ""} onClick={() => setS({ ...s, num_ctx: n })}>{n / 1024}k</button>)}</div></Row>
      <div style={{ marginTop: 16 }}><button className="btn primary" onClick={save}>{saved ? "Saved ✓" : "Save agent settings"}</button></div>
    </>
  );
}

function Reports({ build, pipeline }) {
  const [list, setList] = useState(null), [sel, setSel] = useState(null);
  useEffect(() => { fetch("/api/report/templates").then((r) => r.json()).then((d) => { setList(d.templates); setSel(d.selected); }); }, []);
  if (!list) return <div className="sk" style={{ height: 160 }} />;
  const pick = (id) => { setSel(id); fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ report_template: id }) }).then((r) => { if (!r.ok) throw 0; toast("Report template saved", "success"); }).catch(() => toast("Report template not saved", "error")); };
  const q = (id) => `/api/builds/${build}/report.pdf?inline=1&template=${id}${pipeline ? `&pipeline=${pipeline}` : ""}`;
  return (
    <>
      <h3>Reports</h3><p className="lead">The template the agent uses for PDFs, flowcharts and graphs. Ask the agent in Chat: "give me the PDF report".</p>
      <div className="tpls">
        {list.map((t) => (
          <motion.div key={t.id} whileHover={{ y: -3 }} className={`tpl ${sel === t.id ? "on" : ""}`} onClick={() => pick(t.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && pick(t.id)}>
            <div className={`tp-page cv-${t.cover}`} style={{ background: t.page, "--a": t.accent, "--b": t.palette[1], "--c": t.palette[2] }}>
              <i className="tp-cover" /><div className="tp-card" style={{ background: t.card, borderColor: t.line }}><u style={{ background: t.ok }} /><u style={{ background: t.bad }} /><u style={{ background: t.palette[3] }} /></div>
              <div className="tp-line" style={{ background: t.ink }} /><div className="tp-line s" style={{ background: t.mute }} />
            </div>
            <b>{t.name}</b><span>{t.blurb}</span>
            <div className="tp-dots">{t.palette.map((c) => <i key={c} style={{ background: c }} />)}</div>
            {sel === t.id && <em>Selected</em>}
          </motion.div>
        ))}
      </div>
      <div style={{ marginTop: 16, display: "flex", gap: 8 }}>
        <a className={`btn ${build == null ? "off" : ""}`} href={build == null ? undefined : q(sel)} target="_blank" rel="noreferrer">Preview on build {build != null ? `#${build}` : ""}</a>
      </div>
    </>
  );
}

function Connections() {
  const [c, setC] = useState(null), [res, setRes] = useState({});
  useEffect(() => { fetch("/api/connections").then((r) => r.json()).then(setC); }, []);
  const test = async (k) => { setRes((r) => ({ ...r, [k]: "…" })); const d = await (await fetch(`/api/test/${k}`, { method: "POST" })).json(); setRes((r) => ({ ...r, [k]: d.ok ? { ok: true, t: `Connected · ${d.ms}ms` } : { ok: false, t: `Failed · ${d.error}` } })); };
  if (!c) return <div className="sk" style={{ height: 160 }} />;
  const rows = [["jenkins", "Jenkins", `${c.jenkins_url} · ${c.jenkins_user} · token ${c.jenkins_token}`], ["github", "GitHub", c.github_repo], ["ollama", "Ollama", c.ollama_url]];
  return (
    <>
      <h3>Connections</h3><p className="lead">Read-only view of what the API is configured with. Change values in <span className="mono">.env</span> and restart the API.</p>
      {rows.map(([k, n, v]) => (
        <div className="kv" key={k}><b>{n}</b><span className="mono">{v}</span>
          <span style={{ display: "flex", gap: 10, alignItems: "center" }}>{res[k] && <span className={`res ${res[k].ok ? "ok" : "bad"}`}>{res[k].t || res[k]}</span>}<button className="btn" onClick={() => test(k)}>Test</button></span></div>
      ))}
    </>
  );
}

function Pipes({ data, active, onOpen }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <h3>Pipelines</h3><p className="lead">Jenkins jobs this dashboard can triage.</p>
      {data.list.map((p) => <div className="kv" key={p.id}><b>{p.name}</b><span className="mono">{p.job} · {p.repo}</span><button className="btn" disabled={p.id === active} onClick={() => onOpen(p.id)}>{p.id === active ? "Active" : "Open"}</button></div>)}
      <div style={{ marginTop: 14 }}><button className="btn primary" onClick={() => setAdding(true)}>Add pipeline</button></div>
      <AnimatePresence>{adding && <PipelineForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); data.reload(); }} />}</AnimatePresence>
    </>
  );
}

function Guard() {
  return (
    <>
      <h3>Guardrails</h3><p className="lead">Enforced by the backend. These are locked on purpose.</p>
      <Row t="Read-only tools" d="The agent can read logs, stages, diffs and history. It cannot push, restart or deploy."><Tog on disabled set={() => {}} /></Row>
      <Row t="Human approval required" d="Nothing is recorded until you approve."><Tog on disabled set={() => {}} /></Row>
      <Row t="Low confidence means a human" d="Low or unparsable confidence is flagged as needing you."><Tog on disabled set={() => {}} /></Row>
      <Row t="Rules classify, the model explains" d="Failure class comes from plain code, not the model."><Tog on disabled set={() => {}} /></Row>
    </>
  );
}

function Keys() {
  const k = [["Command palette", "Ctrl/⌘ K"], ["Next / previous build", "j / k"], ["Run triage", "r"], ["Toggle theme", "t"], ["Evidence tabs", "1 – 4"], ["Focus chat", "/"], ["Graph view", "g"], ["Close dialogs", "Esc"]];
  return <><h3>Shortcuts</h3><p className="lead">Active when you are not typing in a field.</p><div className="kgrid">{k.map(([a, b]) => <div key={a}><span>{a}</span><kbd>{b}</kbd></div>)}</div></>;
}

export default function Settings({ open, onClose, ...p }) {
  const [sec, setSec] = useState("General");
  useEffect(() => { if (!open) return; const h = (e) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div className="mega" onMouseDown={(e) => e.stopPropagation()} initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
            <nav className="mega-nav"><h2>Settings</h2>{SECTIONS.map((s) => <button key={s} className={sec === s ? "on" : ""} onClick={() => setSec(s)}>{s}</button>)}</nav>
            <div className="mega-body">
              <button className="close" onClick={onClose} aria-label="Close">✕</button>
              <AnimatePresence mode="wait">
                <motion.div key={sec} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.15 }}>
                  {sec === "General" && <General {...p} />}
                  {sec === "Agent" && <Agent />}
                  {sec === "Reports" && <Reports build={p.build} pipeline={p.pipelineId} />}
                  {sec === "Connections" && <Connections />}
                  {sec === "Pipelines" && <Pipes data={p.pipelines} active={p.pipeline} onOpen={(id) => { p.onOpenPipeline(id); onClose(); }} />}
                  {sec === "Guardrails" && <Guard />}
                  {sec === "Shortcuts" && <Keys />}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
