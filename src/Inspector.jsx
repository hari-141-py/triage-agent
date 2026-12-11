import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Pipeline from "./Pipeline.jsx";
import { CodeBlock } from "./Markdown.jsx";

const TABS = ["Logs", "Diff", "Stages", "History"];
const HOT = /error|fail|assert|exception|denied|refused|timeout/i;

function Logs({ log }) {
  return (
    <>
      {log.key_lines.length > 0 && (
        <section>
          <h3 className="lbl">Key lines</h3>
          <pre className="logbox">{log.key_lines.map((l, i) => <span key={i} className="hot">{l + "\n"}</span>)}</pre>
        </section>
      )}
      <section>
        <h3 className="lbl">Trimmed log · {log.total_lines} lines</h3>
        <pre className="logbox">{log.tail.split("\n").map((l, i) => <span key={i} className={HOT.test(l) ? "hot" : ""}>{l + "\n"}</span>)}</pre>
      </section>
    </>
  );
}

function Diff({ detail }) {
  const c = detail.commit;
  if (detail.commit_error) return <p className="note">{detail.commit_error}</p>;
  if (!c) return <p className="note">No commit is linked to this build.</p>;
  return (
    <>
      <div className="commit">
        <a href={c.html_url} target="_blank" rel="noreferrer" className="mono">{c.sha.slice(0, 7)}</a>
        <b>{c.message.split("\n")[0]}</b>
        <span>{c.author}</span>
      </div>
      {c.files.map((f) => (
        <section key={f.filename}>
          <div className="filehead"><span className="mono">{f.filename}</span><span className="mono"><i className="add">+{f.additions}</i> <i className="del">−{f.deletions}</i></span></div>
          <CodeBlock code={f.patch || ""} lang="diff" />
        </section>
      ))}
    </>
  );
}

function History({ number }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let off = false;
    setD(null); setErr(null);
    fetch(`/api/builds/${number}/insights`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((x) => !off && setD(x)).catch((e) => !off && setErr(e.message));
    return () => { off = true; };
  }, [number]);
  if (err) return <p className="note">Could not load history: {err}</p>;
  if (!d) return <div className="sk" style={{ height: 120 }} />;
  return (
    <>
      <dl className="facts">
        <div><dt>Last green build</dt><dd>{d.previous_success ? `#${d.previous_success}` : "none in range"}</dd></div>
        <div><dt>Builds since green</dt><dd>{d.builds_since_green ?? "–"}</dd></div>
        <div><dt>Same stage failed</dt><dd>{d.same_stage_failures}× in last 8</dd></div>
      </dl>
      <h3 className="lbl">Recent builds</h3>
      <ul className="hist">
        {d.history.map((h) => (
          <li key={h.number}>
            <span className={`sd ${h.result === "SUCCESS" ? "ok" : h.result === "FAILURE" ? "bad" : "mid"}`} />
            <span className="mono">#{h.number}</span>
            <span>{h.failed_stage ? `failed at ${h.failed_stage}` : (h.result || "running").toLowerCase()}</span>
          </li>
        ))}
      </ul>
      {d.stage_diff && (
        <>
          <h3 className="lbl">Stage changes since #{d.previous_success}</h3>
          {d.stage_diff.length === 0 ? <p className="note">No stage status changed.</p> : (
            <ul className="hist">{d.stage_diff.map((s) => <li key={s.stage}><span>{s.stage}</span><span className="mono">{s.before || "–"} → {s.after}</span></li>)}</ul>
          )}
        </>
      )}
    </>
  );
}

export default function Inspector({ detail, loading, error, number, tab, setTab }) {
  return (
    <aside className="inspector">
      <div className="insp-head">
        <span className="lbl">Evidence</span>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}{tab === t && <motion.i layoutId="tabline" className="tabline" />}</button>)}
        </nav>
      </div>
      <motion.div className="insp-body" key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
        {loading && <div className="sk" style={{ height: 160 }} />}
        {error && <p className="note bad">Could not load build #{number}: {error}</p>}
        {detail && tab === "Logs" && <Logs log={detail.log} />}
        {detail && tab === "Diff" && <Diff detail={detail} />}
        {detail && tab === "Stages" && <Pipeline stages={detail.stages} />}
        {tab === "History" && <History number={number} />}
      </motion.div>
    </aside>
  );
}
