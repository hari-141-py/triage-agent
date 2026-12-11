import { useEffect, useMemo, useRef, useState } from "react";
import AgentPanel from "./AgentPanel.jsx";
import Inspector from "./Inspector.jsx";
import Palette from "./Palette.jsx";
import Mascot from "./Mascot.jsx";
import { gsap } from "gsap";
import Settings from "./Settings.jsx";
import Pipelines, { usePipelines } from "./Pipelines.jsx";
import { GRAPHS } from "./Graphs.jsx";
import { Dropdown } from "./ui.jsx";
import { setPipeline } from "./api.js";

const KIND = { SUCCESS: "ok", FAILURE: "bad", RUNNING: "run" };
const statusOf = (b) => (b.building ? "RUNNING" : b.result || "UNKNOWN");
const dur = (ms) => { if (!ms) return "–"; const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? `${m}m ${s % 60}s` : `${s}s`; };
const ago = (ts) => { const s = Math.max(1, Math.round((Date.now() - ts) / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`; };

function useTheme() {
  const [t, setT] = useState(() => document.documentElement.getAttribute("data-theme") || "dark");
  useEffect(() => { document.documentElement.setAttribute("data-theme", t); try { localStorage.setItem("theme", t); } catch (e) {} }, [t]);
  return [t, () => setT((x) => (x === "dark" ? "light" : "dark"))];
}

function usePrefs() {
  const D = { motion: "full", graph: "tree", mascot: true, refresh: 10, autoTriage: false };
  const [p, setP] = useState(() => { try { const v = { ...D, ...JSON.parse(localStorage.getItem("prefs") || "{}") }; if (!GRAPHS.some(([id]) => id === v.graph)) v.graph = "tree"; return v; } catch (e) { return D; } });
  useEffect(() => { localStorage.setItem("prefs", JSON.stringify(p)); document.documentElement.setAttribute("data-motion", p.motion); }, [p]);
  return [p, (patch) => setP((x) => ({ ...x, ...patch }))];
}

function useBuild(number) {
  const [s, set] = useState({ detail: null, loading: false, error: null });
  useEffect(() => {
    if (number == null) return;
    let off = false;
    set({ detail: null, loading: true, error: null });
    fetch(`/api/builds/${number}`)
      .then(async (r) => { if (!r.ok) { const b = await r.json().catch(() => null); throw new Error(b?.error || `HTTP ${r.status}: the API did not answer, check that the triage-api container is running`); } return r.json(); })
      .then((d) => !off && set({ detail: d, loading: false, error: null }))
      .catch((e) => !off && set({ detail: null, loading: false, error: e.message }));
    return () => { off = true; };
  }, [number]);
  return s;
}

export default function App() {
  const [theme, toggle] = useTheme();
  const [job, setJob] = useState("");
  const [builds, setBuilds] = useState([]);
  const [selected, setSelected] = useState(() => { const m = location.hash.match(/build\/(\d+)/); return m ? Number(m[1]) : null; });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useState("Logs");
  const [pal, setPal] = useState(false);
  const [prefs, setPrefs] = usePrefs();
  const [view, setView] = useState("builds");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pipelines = usePipelines();
  const [pipeline, setPl] = useState(() => localStorage.getItem("pipeline") || null);
  setPipeline(pipeline);
  const openPipeline = (id, num = null) => { setPipeline(id); localStorage.setItem("pipeline", id); setBuilds([]); setSelected(num); setLoading(true); setPl(id); setView("builds"); };
  const lastFail = useRef(0);
  const { detail, loading: dl, error: de } = useBuild(selected);

  useEffect(() => {
    let off = false;
    async function load() {
      try {
        const r = await fetch("/api/builds?limit=30");
        if (!r.ok) throw new Error(`The API answered with HTTP ${r.status}`);
        const d = await r.json();
        if (off) return;
        setJob(d.job); setBuilds(d.builds); setError(null);
        setSelected((c) => c ?? (d.builds.find((b) => b.result === "FAILURE") || d.builds[0])?.number ?? null);
        const nf = d.builds.find((b) => b.result === "FAILURE");
        if (nf && lastFail.current && nf.number > lastFail.current && prefs.autoTriage) { setSelected(nf.number); setTimeout(() => window.dispatchEvent(new CustomEvent("triage", { detail: "run" })), 600); }
        if (nf) lastFail.current = nf.number;
      } catch (e) { if (!off) setError(e.message); } finally { if (!off) setLoading(false); }
    }
    load(); const t = setInterval(load, prefs.refresh * 1000);
    return () => { off = true; clearInterval(t); };
  }, [pipeline, prefs.refresh]);

  useEffect(() => { if (selected != null) history.replaceState(null, "", `#/build/${selected}`); }, [selected]);
  const cur = builds.find((b) => b.number === selected);
  useEffect(() => {
    const k = !cur ? "mid" : cur.building ? "run" : cur.result === "SUCCESS" ? "ok" : cur.result === "FAILURE" ? "bad" : "mid";
    const col = { ok: "#22c55e", bad: "#ef4444", run: "#3b82f6", mid: "#a1a1aa" }[k];
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='#f6821f'/><g fill='#fff'><circle cx='22' cy='36' r='9'/><circle cx='34' cy='29' r='12'/><circle cx='46' cy='36' r='9'/><rect x='18' y='34' width='32' height='11' rx='5.5'/></g><g fill='#18181b'><ellipse cx='28' cy='35' rx='2.6' ry='3.4'/><ellipse cx='40' cy='35' rx='2.6' ry='3.4'/></g><circle cx='52' cy='12' r='9' fill='${col}' stroke='#fff' stroke-width='3'/></svg>`;
    document.querySelector("link[rel=icon]").href = "data:image/svg+xml," + encodeURIComponent(svg);
    document.title = `${k === "bad" ? "✗" : k === "ok" ? "✓" : "•"} #${selected ?? ""} ${job} · Triage`;
  }, [cur, selected, job]);
  const nav = (d) => { const l = builds; const i = l.findIndex((b) => b.number === selected); const n = l[Math.min(l.length - 1, Math.max(0, i + d))]; if (n) setSelected(n.number); };
  const fire = (d) => window.dispatchEvent(new CustomEvent("triage", { detail: d }));
  useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((v) => !v); return; }
      if (e.target.closest("input,textarea") || e.metaKey || e.ctrlKey) return;
      const k = e.key;
      if (k === "j") nav(1); else if (k === "k") nav(-1);
      else if (k === "r") fire("run"); else if (k === "t") toggle();
      else if (k === "/") { e.preventDefault(); fire("chat"); } else if (k === "g") fire("graph");
      else if ("1234".includes(k) && k) setTab(["Logs", "Diff", "Stages", "History"][Number(k) - 1]);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });
  useEffect(() => {
    if (!builds.length) return;
    gsap.fromTo(".strip .seg", { scaleY: 0.1, opacity: 0 }, { scaleY: 1, opacity: 1, duration: 0.4, stagger: 0.015, ease: "power2.out", transformOrigin: "50% 100%", overwrite: true });
  }, [builds.length > 0]);
  const palItems = [
    { label: "Open settings", hint: "", run: () => setSettingsOpen(true) },
    { label: "Open overview dashboard", hint: "", run: () => setView("pipelines") },
    ...pipelines.list.map((p) => ({ label: `Switch to pipeline ${p.name}`, hint: p.job, run: () => openPipeline(p.id) })),
    { label: "Run triage on this build", hint: "R", run: () => fire("run") },
    { label: "Show agent graph", hint: "G", run: () => fire("graph") },
    { label: "Show agent chat", hint: "/", run: () => fire("chat") },
    { label: "Stop the running triage", hint: "", run: () => fire("stop") },
    { label: "Copy report", hint: "", run: () => fire("copy-report") },
    { label: "Toggle light / dark", hint: "T", run: toggle },
    { label: "Show failed builds only", hint: "", run: () => setFilter("failed") },
    { label: "Show all builds", hint: "", run: () => setFilter("all") },
    { label: "Copy link to this build", hint: "", run: () => navigator.clipboard.writeText(location.href) },
    ...["Logs", "Diff", "Stages", "History"].map((t, i) => ({ label: `Open ${t} tab`, hint: String(i + 1), run: () => setTab(t) })),
    ...builds.map((b) => ({ label: `Go to build #${b.number}`, hint: statusOf(b).toLowerCase(), run: () => setSelected(b.number) })),
  ];

  const shown = useMemo(() => builds.filter((b) => filter === "all" || b.result === "FAILURE"), [builds, filter]);
  const done = builds.filter((b) => !b.building);
  const rate = done.length ? Math.round((done.filter((b) => b.result === "SUCCESS").length / done.length) * 100) : null;

  return (
    <div className="app">
      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} prefs={prefs} setPrefs={setPrefs} theme={theme} toggleTheme={toggle} pipelines={pipelines} pipeline={pipeline || pipelines.list[0]?.id} build={selected} pipelineId={pipeline} onOpenPipeline={openPipeline} />
      <Palette open={pal} onClose={() => setPal(false)} items={palItems} />
      <header className="topbar">
        <div className="brand"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg><b>Triage</b></div>
        <div className="crumbs"><Dropdown label="Pipeline" value={pipeline || pipelines.list[0]?.id} options={pipelines.list.map((p) => [p.id, p.name])} onChange={(id) => openPipeline(id)} />{selected != null && <><i>/</i><span>Build #{selected}</span></>}</div>
        <div className="top-right">
          <button className="kbtn" onClick={() => setPal(true)}>Search or run… <kbd>Ctrl K</kbd></button>
          <span className="live"><i className={error ? "sd bad" : "sd ok"} />{error ? "API unreachable" : "Live"}</span>
          <button className="icon" onClick={toggle} aria-label="Toggle theme" title={theme === "dark" ? "Switch to light" : "Switch to dark"}>
            {theme === "dark"
              ? <svg viewBox="0 0 16 16" width="15" height="15"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
              : <svg viewBox="0 0 16 16" width="15" height="15"><path d="M13 9.5A5.5 5.5 0 016.5 3a5.5 5.5 0 106.5 6.5z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>}
          </button>
        </div>
      </header>

      <aside className="rail">
        <div className="rnav">
          <button className={view === "builds" ? "on" : ""} onClick={() => setView("builds")}><svg viewBox="0 0 16 16" width="15" height="15"><path d="M2 4h12M2 8h12M2 12h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" /></svg>Builds</button>
          <button className={view === "pipelines" ? "on" : ""} onClick={() => setView("pipelines")}><svg viewBox="0 0 16 16" width="15" height="15"><circle cx="3.5" cy="4" r="1.7" /><circle cx="3.5" cy="12" r="1.7" /><circle cx="12.5" cy="8" r="1.7" /><path d="M5 4h2.5a2 2 0 012 2v0M5 12h2.5a2 2 0 002-2v0" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>Overview</button>
        </div>
        <div className="rail-head">
          <div className="stats"><div><b>{rate ?? "–"}{rate != null && "%"}</b><span>pass rate</span></div><div><b>{builds.filter((b) => b.result === "FAILURE").length}</b><span>failed</span></div></div>
          <div className="strip">{[...builds].reverse().map((b) => <i key={b.number} title={`#${b.number} ${statusOf(b)}`} className={`seg ${KIND[statusOf(b)] || "mid"} ${b.number === selected ? "sel" : ""}`} onClick={() => setSelected(b.number)} />)}</div>
          <div className="seg-ctl"><button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All</button><button className={filter === "failed" ? "on" : ""} onClick={() => setFilter("failed")}>Failed</button></div>
        </div>
        <ul className="blist">
          {error && <li className="note bad">{error}</li>}
          {loading && !error && [0, 1, 2, 3].map((i) => <li key={i}><div className="sk" style={{ height: 34 }} /></li>)}
          {shown.map((b) => { const s = statusOf(b); return (
            <li key={b.number} tabIndex={0} className={b.number === selected ? "on" : ""} onClick={() => setSelected(b.number)} onKeyDown={(e) => e.key === "Enter" && setSelected(b.number)}>
              <i className={`sd ${KIND[s] || "mid"} ${s === "RUNNING" ? "pulse" : ""}`} />
              <span className="mono num">#{b.number}</span>
              <span className="st">{s.toLowerCase()}</span>
              <span className="mono mu">{dur(b.duration)} · {ago(b.timestamp)}</span>
            </li>); })}
          {!loading && shown.length === 0 && !error && <li className="note">No builds.</li>}
        </ul>
        <div className="rail-foot"><button onClick={() => setSettingsOpen(true)}><svg viewBox="0 0 16 16" width="15" height="15"><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>Settings</button></div>
      </aside>

      {view === "pipelines" && <Pipelines active={pipeline || pipelines.list[0]?.id} data={pipelines} onOpen={openPipeline} refreshMs={prefs.refresh * 1000} />}
      {selected != null ? <AgentPanel key={selected} hidden={view === "pipelines"} detail={detail} number={selected} onJump={setTab} mascot={prefs.mascot} graph={prefs.graph} onGraph={(g) => setPrefs({ graph: g })} /> : view !== "pipelines" && <section className="agent"><div className="empty"><h3>Select a build</h3></div></section>}
      {view === "builds" && selected != null && <Inspector detail={detail} loading={dl} error={de} number={selected} tab={tab} setTab={setTab} />}
    </div>
  );
}
