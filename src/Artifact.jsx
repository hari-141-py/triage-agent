import { useState } from "react";
import { motion } from "motion/react";
import Markdown from "./Markdown.jsx";

const RX = /\[\[artifact:(pdf|flowchart|graph):([^\]]+)\]\]/g;
const META = {
  pdf: { title: "Build failure report", sub: "PDF · summary, flowcharts, graphs, analysis", file: "build-failure-report.pdf" },
  flowchart: { title: "Failure flowchart", sub: "Pipeline flow and agent routing", file: "failure-flowchart.svg" },
  graph: { title: "Failure graphs", sub: "Durations, history, pass/fail mix, confidence", file: "failure-graphs.svg" },
};

function Card({ kind, url }) {
  const m = META[kind], [loaded, setLoaded] = useState(false), [bad, setBad] = useState(false);
  const inline = url + "&inline=1";
  return (
    <motion.div className={`artifact ${kind}`} initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 340, damping: 26 }}>
      <div className="art-head">
        <span className="art-ico"><svg viewBox="0 0 16 16" width="16" height="16"><path d={kind === "pdf" ? "M4 1.8h5.5L13 5.3V14.2H4zM9.5 1.8v3.5H13M6 9h5M6 11.3h5" : kind === "graph" ? "M2 13V3M2 13h12M5 10V7M8 10V4M11 10V8" : "M2 3h4v3H2zM10 3h4v3h-4zM6 4.5h4M8 6v4M5 10h6v3H5z"} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
        <div><b>{m.title}</b><span>{m.sub}</span></div>
        <div className="art-actions">
          {kind === "pdf" && <a className="btn" href={inline} target="_blank" rel="noreferrer">Preview</a>}
          {kind !== "pdf" && <a className="btn" href={url} target="_blank" rel="noreferrer">Open</a>}
          <a className="btn primary" href={url} download={m.file}>Download</a>
        </div>
      </div>
      {kind !== "pdf" && !bad && (
        <div className={`art-img ${loaded ? "in" : ""}`}>
          {!loaded && <div className="sk" style={{ height: 160 }} />}
          <img src={url} alt={m.title} onLoad={() => setLoaded(true)} onError={() => setBad(true)} />
        </div>
      )}
      {bad && <p className="note bad">Could not draw this one. Is Jenkins reachable?</p>}
      {kind === "pdf" && <div className="pdf-steps">{["Collect", "Draw flowcharts", "Plot graphs", "Write analysis", "Ready"].map((s, i) => <motion.span key={s} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 * i }}>{s}</motion.span>)}</div>}
    </motion.div>
  );
}

// Renders markdown plus [[artifact:kind:url]] markers the agent's tools emit.
export default function Rich({ text }) {
  const out = []; let last = 0, m, k = 0;
  RX.lastIndex = 0;
  while ((m = RX.exec(text))) {
    if (m.index > last) out.push(<Markdown key={k++} text={text.slice(last, m.index)} />);
    out.push(<Card key={k++} kind={m[1]} url={m[2]} />);
    last = RX.lastIndex;
  }
  const rest = text.slice(last).replace(/\[\[artifact[^\]]*$/, "");
  if (rest.trim()) out.push(<Markdown key={k++} text={rest} />);
  return <>{out}</>;
}
