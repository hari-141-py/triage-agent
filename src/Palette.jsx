import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

export default function Palette({ open, onClose, items }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef(null);
  const list = useMemo(() => items.filter((x) => (x.label + " " + (x.hint || "")).toLowerCase().includes(q.toLowerCase())).slice(0, 9), [items, q]);
  useEffect(() => { if (open) { setQ(""); setI(0); setTimeout(() => input.current?.focus(), 20); } }, [open]);
  useEffect(() => setI(0), [q]);
  const run = (x) => { onClose(); x?.run(); };
  const key = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((v) => Math.min(v + 1, list.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((v) => Math.max(v - 1, 0)); }
    else if (e.key === "Enter") run(list[i]);
    else if (e.key === "Escape") onClose();
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="pal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div className="pal" initial={{ opacity: 0, y: -12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ type: "spring", stiffness: 500, damping: 36 }} onMouseDown={(e) => e.stopPropagation()}>
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Type a command or build number…" />
            <ul>
              {list.map((x, n) => (
                <li key={x.label} className={n === i ? "on" : ""} onMouseEnter={() => setI(n)} onClick={() => run(x)}>
                  <span>{x.label}</span><kbd>{x.hint}</kbd>
                </li>
              ))}
              {list.length === 0 && <li className="none">No matches</li>}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
