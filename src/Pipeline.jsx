/* Dev-loop style pipeline: stage cards, running progress, loop-back on failure */
const BAD = ["FAILED", "ABORTED", "UNSTABLE"];

export function normalizeStages(stages) {
  let seen = false;
  return stages.map((s) => {
    if (BAD.includes(s.status)) {
      if (seen) return { ...s, status: "SKIPPED" };
      seen = true;
    }
    return s;
  });
}

function kind(status) {
  if (status === "SUCCESS") return "ok";
  if (BAD.includes(status)) return "bad";
  if (status === "SKIPPED" || status === "NOT_EXECUTED") return "wait";
  return "run";
}

const SUB = { ok: "Passed", bad: "Failed", wait: "Waiting for its turn", run: "Running" };

function Icon({ k }) {
  if (k === "ok")
    return <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="7" fill="currentColor" opacity=".18" /><path d="M4.8 8.4l2.2 2.2 4.2-4.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (k === "bad")
    return <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="7" fill="currentColor" opacity=".18" /><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
  if (k === "run") return <span className="dotspin" />;
  return <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 2.4" /></svg>;
}

export default function Pipeline({ stages }) {
  const list = normalizeStages(stages);
  const n = list.length;
    return (
    <div className="pipe">
      <div className="pipe-row" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
        {list.map((s, i) => {
          const k = kind(s.status);
          return (
            <div key={s.name} className={`stage st-${k}`} style={{ animationDelay: `${i * 60}ms` }}>
              <div className="stage-top">
                <span className="stage-name" title={s.name}>{s.name}</span>
                <span className={`stage-ic ic-${k}`}><Icon k={k} /></span>
              </div>
              <div className="stage-sub">{SUB[k]}</div>
              <div className="stage-foot">
                <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                {k === "bad" && <span className="needs">Needs you</span>}
              </div>
              {k === "run" && <div className="bar"><i /></div>}
              {i < n - 1 && <span className="arrow">▸</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
