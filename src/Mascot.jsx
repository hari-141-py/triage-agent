import { useEffect, useRef } from "react";
import { gsap } from "gsap";

/* A cloud with eyes. Moods: idle | thinking | working | happy | worried | sad | dizzy */
const BROWS = {
  working: ["M38 37 l13 4", "M69 41 l13 -4"],
  thinking: [null, "M69 37 l13 -3"],
  worried: ["M39 42 l13 -4", "M68 38 l13 4"],
  sad: ["M39 42 l13 -4", "M68 38 l13 4"],
};
const MOUTH = {
  idle: "M54 65 q6 4 12 0", happy: "M49 62 q11 11 22 0", thinking: "M56 66 h9",
  working: "M55 65 h10", worried: "M51 67 q4.5 -4 9 0 q4.5 4 9 0", sad: "M52 68 q8 -6 16 0", dizzy: "M53 67 q7 -3 14 0",
};

export default function Mascot({ mood = "idle", size = 64, follow = true }) {
  const root = useRef(null), eyes = useRef(null), lids = useRef(null), body = useRef(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.to(body.current, { y: mood === "working" ? -3.5 : -2, duration: mood === "working" ? 0.35 : 1.6, yoyo: true, repeat: -1, ease: "sine.inOut" });
      const blink = () => {
        gsap.timeline({ delay: gsap.utils.random(2.2, 5), onComplete: blink })
          .to(lids.current, { scaleY: 0.08, duration: 0.07, transformOrigin: "50% 50%" })
          .to(lids.current, { scaleY: 1, duration: 0.1 });
      };
      blink();
    }, root);
    return () => ctx.revert();
  }, [mood]);

  useEffect(() => {
    if (!follow) return;
    const mx = gsap.quickTo(eyes.current, "x", { duration: 0.35, ease: "power3" });
    const my = gsap.quickTo(eyes.current, "y", { duration: 0.35, ease: "power3" });
    const target = { thinking: [3.5, -3.5], worried: [0, 1.5], sad: [0, 2.5], working: [0, 1.5] }[mood];
    if (target) { mx(target[0]); my(target[1]); return; }
    const move = (e) => {
      const r = root.current?.getBoundingClientRect();
      if (!r) return;
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
      mx((dx / d) * 3.4 * k); my((dy / d) * 2.8 * k);
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, [mood, follow]);

  const happy = mood === "happy", dizzy = mood === "dizzy";
  const brows = BROWS[mood];
  return (
    <svg ref={root} className={`mascot m-${mood}`} width={size} height={size * 0.84} viewBox="-10 -10 140 118" role="img" aria-label={`Assistant mood: ${mood}`}>
      <g ref={body}>
        {[0, 1].map((pass) => (
          <g key={pass} className={pass ? "cloud-fill" : "cloud-line"}>
            <circle cx="36" cy="52" r="19" /><circle cx="62" cy="40" r="25" /><circle cx="86" cy="52" r="19" />
            <rect x="28" y="50" width="66" height="26" rx="13" />
          </g>
        ))}
        <g key={mood} className="face">
          {!happy && !dizzy && (
            <g ref={eyes}>
              <g ref={lids} className="lids">
                <ellipse cx="48" cy="53" rx="6" ry="7.6" className="eye" /><ellipse cx="72" cy="53" rx="6" ry="7.6" className="eye" />
                <circle cx="50" cy="50.5" r="1.9" className="glint" /><circle cx="74" cy="50.5" r="1.9" className="glint" />
              </g>
            </g>
          )}
          {happy && <g className="stroke"><path d="M41 55 q7 -10 14 0" /><path d="M65 55 q7 -10 14 0" /></g>}
          {dizzy && <g className="stroke"><path d="M43 48 l10 10 M53 48 l-10 10 M67 48 l10 10 M77 48 l-10 10" /></g>}
          {brows && <g className="stroke brow">{brows.map((d, i) => d && <path key={i} d={d} />)}</g>}
          <path d={MOUTH[mood] || MOUTH.idle} className={`stroke mouth ${mood === "working" ? "talk" : ""}`} fill="none" />
          {happy && <g className="cheek"><circle cx="38" cy="63" r="4" /><circle cx="82" cy="63" r="4" /></g>}
          {mood === "worried" && <path className="sweat" d="M92 34 q-4 7 0 9 q4 -2 0 -9z" />}
          {mood === "thinking" && <g className="dots"><circle cx="96" cy="22" r="2.2" /><circle cx="104" cy="14" r="2.8" /><circle cx="114" cy="6" r="3.4" /></g>}
          {mood === "working" && <g className="orbit"><circle cx="102" cy="40" r="2.4" /><circle cx="18" cy="38" r="2" /><path d="M60 8 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6z" /></g>}
        </g>
      </g>
    </svg>
  );
}
