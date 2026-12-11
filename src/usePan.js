import { useEffect } from "react";

// Drag / shift-wheel horizontal panning for a scroll box whose scrollbar is hidden.
// Adds can-l / can-r classes so CSS can fade the edges that still have content.
export function usePan(ref, dep) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let down = false, sx = 0, sl = 0, moved = false;
    const edges = () => {
      el.classList.toggle("can-l", el.scrollLeft > 4);
      el.classList.toggle("can-r", el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
    };
    const md = (e) => { if (e.button !== 0) return; down = true; moved = false; sx = e.clientX; sl = el.scrollLeft; };
    const mm = (e) => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 3) { moved = true; el.classList.add("grab"); }
      el.scrollLeft = sl - dx;
    };
    const mu = () => { down = false; el.classList.remove("grab"); if (moved) el.dataset.touched = String(Date.now()); };
    const wh = (e) => { if (e.shiftKey && el.scrollWidth > el.clientWidth) { e.preventDefault(); el.scrollLeft += e.deltaY || e.deltaX; el.dataset.touched = String(Date.now()); } };
    el.addEventListener("mousedown", md); window.addEventListener("mousemove", mm); window.addEventListener("mouseup", mu);
    el.addEventListener("wheel", wh, { passive: false }); el.addEventListener("scroll", edges, { passive: true });
    const ro = new ResizeObserver(edges); ro.observe(el); edges();
    return () => {
      el.removeEventListener("mousedown", md); window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu);
      el.removeEventListener("wheel", wh); el.removeEventListener("scroll", edges); ro.disconnect();
    };
  }, [ref, dep]);
}
