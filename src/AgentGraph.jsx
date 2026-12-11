import { useEffect, useRef } from "react";
import { gsap } from "gsap";

export const NODES = [
  { id: "collect", label: "Collect context" },
  { id: "classify", label: "Classify" },
  { id: "analyze", label: "Analyze" },
  { id: "propose", label: "Propose fix" },
  { id: "approve", label: "Human approval" },
  { id: "report", label: "Report" },
];
export const W = 900, H = 236, MAIN = 118;
export const POS = { collect: [80, MAIN], classify: [238, MAIN], propose: [596, MAIN], approve: [738, MAIN], report: [850, MAIN] };
const SZ = { collect: [128, 52], classify: [128, 52], propose: [128, 52], approve: [128, 52], report: [112, 52] };
const LANES = [{ id: "test", y: 32 }, { id: "sonar", y: 92 }, { id: "docker", y: 146 }, { id: "generic", y: 204 }];
export const LX = 418, LW = 128, LH = 42;
const GLYPH = {
  collect: "M7 3a4 4 0 100 8 4 4 0 000-8zM10 10l3.5 3.5",
  classify: "M4 2.5v11M4 8c5 0 8-1 8-5.5M4 8c5 0 8 1 8 5.5",
  analyze: "M8 1.5l1.6 4.9L14.5 8l-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z",
  propose: "M3 13l.8-3.6 7.2-7.2 2.8 2.8-7.2 7.2zM9.6 3.6l2.8 2.8",
  approve: "M8 7.5a2.8 2.8 0 100-5.6 2.8 2.8 0 000 5.6zM2.8 14a5.2 5.2 0 0110.4 0",
  report: "M4 1.8h5.5L13 5.3V14.2H4zM9.5 1.8v3.5H13M6 9h5M6 11.3h5",
};
const laneOf = (c) => (["test", "sonar", "docker"].includes(c) ? c : c ? "generic" : null);
const right = (id) => POS[id][0] + SZ[id][0] / 2, left = (id) => POS[id][0] - SZ[id][0] / 2;
const curve = (x1, y1, x2, y2) => { const m = (x2 - x1) * 0.55; return `M${x1} ${y1} C ${x1 + m} ${y1}, ${x2 - m} ${y2}, ${x2} ${y2}`; };

function edges() {
  const list = [
    { id: "e-collect", src: "collect", dst: "classify", d: curve(right("collect"), MAIN, left("classify"), MAIN) },
    { id: "e-propose", src: "propose", dst: "approve", d: curve(right("propose"), MAIN, left("approve"), MAIN) },
    { id: "e-approve", src: "approve", dst: "report", d: curve(right("approve"), MAIN, left("report"), MAIN) },
  ];
  LANES.forEach((l) => {
    list.push({ id: `in-${l.id}`, lane: l.id, kind: "in", src: "classify", d: curve(right("classify"), MAIN, LX - LW / 2, l.y) });
    list.push({ id: `out-${l.id}`, lane: l.id, kind: "out", src: "analyze", d: curve(LX + LW / 2, l.y, left("propose"), MAIN) });
  });
  return list;
}
const EDGES = edges();

function Card({ id, x, y, w, h, label, detail, state, dim, cp }) {
  return (
    <g className={`n st-${state} ${dim ? "dim" : ""}`} data-id={id} transform={`translate(${x - w / 2} ${y - h / 2})`}>
      <rect className="halo" width={w} height={h} rx="13" />
      <rect className="body" width={w} height={h} rx="13" />
      <rect className="runb" width={w} height={h} rx="13" />
      <circle className="ico" cx="25" cy={h / 2} r="13" />
      <path className="glyph" d={GLYPH[id.replace(/^lane-.*/, "analyze")]} transform={`translate(17 ${h / 2 - 8})`} />
      <text className="t1" x="46" y={detail ? h / 2 - 3 : h / 2 + 4}>{label}</text>
      {detail && <text className="t2" x="46" y={h / 2 + 11}>{detail}</text>}
      <g className="badge"><circle cx={w - 3} cy="3" r="8" /><path className="tick" d={`M${w - 7} 3.4l2.6 2.6 4.4-5.2`} pathLength="1" /></g>
      <g className="wait"><circle cx={w - 3} cy="3" r="8" /><path d={`M${w - 3} -1v5`} /><circle cx={w - 3} cy="6.4" r=".8" /></g>
      {cp && <g className="cpchip" data-cp={cp.id} transform={`translate(${w / 2 - 34} ${h + 8})`}><rect width="68" height="17" rx="8.5" /><path d="M9 8.5l2.6 2.6 4-5" /><text x="21" y="12">{cp.id}</text></g>}
    </g>
  );
}

export default function AgentGraph({ run }) {
  const root = useRef(null), paths = useRef({}), dots = useRef({}), prev = useRef({}), burst = useRef(null), wave = useRef({});
  const lane = laneOf(run.cls);
  const st = (id) => run.nodes[id]?.state || "idle";
  const live = run.status === "running" || run.status === "awaiting";

  const progress = (e) => st(e.src) === "done" && (!e.lane || e.lane === lane);
  const active = (e) => {
    if (!live || (e.lane && e.lane !== lane)) return false;
    if (e.id === "e-collect") return st("collect") === "done" && st("classify") !== "done";
    if (e.kind === "in") return st("classify") === "done" && st("analyze") !== "done";
    if (e.kind === "out") return st("analyze") === "running" || (st("analyze") === "done" && st("propose") !== "done");
    if (e.id === "e-propose") return st("propose") === "done" && st("approve") !== "done";
    return false;
  };
  const activeKey = EDGES.filter(active).map((e) => e.id).join("|");

  // entrance
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".n", { opacity: 0, y: 14, scale: 0.92, duration: 0.55, stagger: 0.05, ease: "back.out(1.8)", transformOrigin: "50% 50%", transformBox: "fill-box" });
      gsap.from(".e-base", { opacity: 0, duration: 0.6, stagger: 0.03, delay: 0.2 });
    }, root);
    return () => ctx.revert();
  }, []);

  // draw progress along finished edges
  useEffect(() => {
    EDGES.forEach((e) => {
      const el = paths.current[e.id + "p"];
      if (!el) return;
      gsap.to(el, { strokeDashoffset: progress(e) ? 0 : 1, duration: progress(e) ? 0.8 : 0.25, ease: "power2.inOut", overwrite: true });
    });
  }, [run.nodes.collect?.state, run.nodes.classify?.state, run.nodes.analyze?.state, run.nodes.propose?.state, run.nodes.approve?.state, run.cls, run.status === "idle"]);

  // travelling particles
  useEffect(() => {
    const tweens = [];
    EDGES.filter(active).forEach((e) => {
      const path = paths.current[e.id], len = path.getTotalLength();
      [0, 0.33, 0.66].forEach((off, k) => {
        const c = dots.current[e.id + k]; const o = { p: off };
        gsap.set(c, { opacity: 1 });
        tweens.push(gsap.to(o, { p: off + 1, duration: 1.7, ease: "none", repeat: -1, onUpdate() {
          const q = o.p % 1, pt = path.getPointAtLength(q * len);
          c.setAttribute("cx", pt.x); c.setAttribute("cy", pt.y);
          c.setAttribute("r", 2 + Math.sin(q * Math.PI) * 1.8);
        } }));
      });
    });
    return () => { tweens.forEach((t) => t.kill()); Object.values(dots.current).forEach((c) => c && gsap.set(c, { opacity: 0 })); };
  }, [activeKey]);

  // pop on state change, ripple on checkpoint, tick draw
  useEffect(() => {
    const ctx = gsap.context(() => {
      Object.entries(run.nodes).forEach(([id, n]) => {
        if (prev.current[id] === n.state) return;
        prev.current[id] = n.state;
        const el = root.current.querySelector(id === "analyze" ? `[data-id="lane-${lane || "generic"}"]` : `[data-id="${id}"]`);
        if (!el) return;
        gsap.fromTo(el, { scale: 0.93 }, { scale: 1, duration: 0.5, ease: "back.out(3)", transformOrigin: "50% 50%", transformBox: "fill-box" });
        if (n.state === "done") gsap.fromTo(el.querySelector(".tick"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.45, delay: 0.1 });
      });
    }, root);
    return () => ctx.revert();
  }, [run.nodes, lane]);

  useEffect(() => {
    const last = run.cps[run.cps.length - 1];
    if (!last) return;
    const el = root.current.querySelector(`[data-cp="${last.id}"]`);
    if (el) gsap.fromTo(el, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: "back.out(3)", transformOrigin: "50% 50%", transformBox: "fill-box" });
  }, [run.cps.length]);

  // celebration
  useEffect(() => {
    if (run.status !== "approved") return;
    const g = burst.current; if (!g) return;
    for (let i = 0; i < 22; i++) {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", POS.report[0]); c.setAttribute("cy", MAIN); c.setAttribute("r", gsap.utils.random(1.6, 3.4));
      c.setAttribute("class", i % 3 ? "conf a" : "conf");
      g.appendChild(c);
      const a = (i / 22) * Math.PI * 2 + gsap.utils.random(-0.2, 0.2), d = gsap.utils.random(40, 110);
      gsap.to(c, { attr: { cx: POS.report[0] + Math.cos(a) * d, cy: MAIN + Math.sin(a) * d * 0.8 }, opacity: 0, duration: gsap.utils.random(0.8, 1.4), ease: "power3.out", onComplete: () => c.remove() });
    }
  }, [run.status]);

  // idle float: nodes breathe gently until a run starts
  useEffect(() => {
    if (live) return;
    const ts = [...root.current.querySelectorAll(".n")].map((n, i) => gsap.to(n, { y: "+=3", duration: 1.8 + (i % 4) * 0.25, yoyo: true, repeat: -1, ease: "sine.inOut", delay: i * 0.12 }));
    return () => ts.forEach((t) => { t.kill(); });
  }, [live]);

  // shockwave ring whenever a node finishes
  useEffect(() => {
    const g = burst.current; if (!g) return;
    Object.entries(run.nodes).forEach(([id, n]) => {
      if (n.state !== "done" || wave.current[id]) return;
      wave.current[id] = 1;
      const [cx, cy] = id === "analyze" ? [LX, (LANES.find((l) => l.id === (lane || "generic")) || LANES[3]).y] : [POS[id][0], MAIN];
      [0, 0.18].forEach((d) => {
        const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("cx", cx); c.setAttribute("cy", cy); c.setAttribute("r", 14); c.setAttribute("class", "wave"); g.appendChild(c);
        gsap.to(c, { attr: { r: 72 }, opacity: 0, duration: 1, delay: d, ease: "power2.out", onStart: () => gsap.set(c, { opacity: 0.8 }), onComplete: () => c.remove() });
      });
    });
    if (run.status === "idle") wave.current = {};
  }, [run.nodes, run.status]);

  // route chip pops in under the classifier
  useEffect(() => {
    const c = root.current.querySelector(".route"); if (c && run.cls) gsap.fromTo(c, { y: -8, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: "back.out(2.6)", transformOrigin: "50% 50%", transformBox: "fill-box" });
  }, [run.cls]);

  // scan sweep while busy
  useEffect(() => {
    const sweep = root.current.querySelector(".sweep");
    if (!live) { gsap.set(sweep, { opacity: 0 }); return; }
    gsap.set(sweep, { opacity: 1 });
    const t = gsap.fromTo(sweep, { x: -260 }, { x: W, duration: 2.6, repeat: -1, ease: "none" });
    return () => t.kill();
  }, [live]);

  const cpFor = (id) => run.cps.find((c) => c.node === id);
  const chosen = lane || null;
  return (
    <svg ref={root} className="graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Agent run graph">
      <defs>
        <pattern id="gdots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" className="gdot" /></pattern>
        <linearGradient id="sweepg" x1="0" x2="1"><stop offset="0" stopColor="var(--acc)" stopOpacity="0" /><stop offset=".5" stopColor="var(--acc)" stopOpacity=".16" /><stop offset="1" stopColor="var(--acc)" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width={W} height={H} fill="url(#gdots)" />
      <rect className="sweep" width="260" height={H} fill="url(#sweepg)" opacity="0" />
      {EDGES.map((e) => {
        const off = e.lane && e.lane !== chosen;
        return (
          <g key={e.id} className={`edge ${off ? "off" : ""} ${active(e) ? "act" : ""}`}>
            <path ref={(el) => (paths.current[e.id] = el)} d={e.d} className="e-base" />
            <path ref={(el) => (paths.current[e.id + "p"] = el)} d={e.d} className="e-prog" pathLength="1" strokeDasharray="1" strokeDashoffset="1" />
            {[0, 1, 2].map((k) => <circle key={k} ref={(el) => (dots.current[e.id + k] = el)} className="part" r="3" opacity="0" />)}
          </g>
        );
      })}
      {LANES.map((l) => {
        const on = chosen === l.id;
        return <Card key={l.id} id={`lane-${l.id}`} x={LX} y={l.y} w={LW} h={on ? 52 : LH} label={l.id === "generic" ? "Generic analyzer" : `${l.id[0].toUpperCase() + l.id.slice(1)} analyzer`}
          detail={on ? run.nodes.analyze?.detail : null} state={on ? st("analyze") : "idle"} dim={!on && !!chosen} cp={on ? cpFor("analyze") : null} />;
      })}
      {["collect", "classify", "propose", "approve", "report"].map((id) => {
        const n = NODES.find((x) => x.id === id);
        return <Card key={id} id={id} x={POS[id][0]} y={MAIN} w={SZ[id][0]} h={SZ[id][1]} label={n.label} detail={run.nodes[id]?.detail} state={st(id)} cp={cpFor(id)} />;
      })}
      {run.cls && <g className="route" transform={`translate(${POS.classify[0] - 46} ${MAIN + 40})`}><rect width="92" height="20" rx="10" /><text x="46" y="13.5">{`routed → ${lane}`}</text></g>}
      <g ref={burst} />
    </svg>
  );
}
