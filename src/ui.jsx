import { useEffect, useRef, useState } from "react";

const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };

export function toast(message, kind = "info") {
  let host = document.querySelector(".toasts");
  if (!host) { host = el("div", "toasts"); host.setAttribute("aria-live", "polite"); document.body.append(host); }
  const t = el("div", `toast ${kind}`), x = el("button", "", "✕");
  t.setAttribute("role", kind === "error" ? "alert" : "status");
  x.setAttribute("aria-label", "Dismiss"); x.onclick = () => t.remove();
  t.append(el("i", "", { success: "✓", error: "!", warning: "▲", info: "i" }[kind]), el("span", "", message), x);
  host.append(t); setTimeout(() => t.remove(), kind === "error" ? 8000 : 4000);
}

export function confirmDialog({ title, body, action }) {
  return new Promise((resolve) => {
    const d = el("dialog", "confirm"), row = el("div", "confirm-actions");
    const no = el("button", "btn", "Cancel"), yes = el("button", "btn danger", action);
    no.onclick = () => d.close(); yes.onclick = () => d.close("yes");
    d.onkeydown = (e) => e.stopPropagation();
    d.onmousedown = (e) => e.stopPropagation();
    d.onclose = () => { d.remove(); resolve(d.returnValue === "yes"); };
    row.append(no, yes); d.append(el("h3", "", title), el("p", "", body), row);
    document.body.append(d); d.showModal(); no.focus();
  });
}

export function Dropdown({ value, options, onChange, label }) {
  const [open, setOpen] = useState(false), [i, setI] = useState(0), [q, setQ] = useState("");
  const root = useRef(null), trigger = useRef(null);
  const search = options.length > 7;
  const shown = options.filter(([, n]) => String(n).toLowerCase().includes(q.toLowerCase()));
  const close = () => { setOpen(false); setQ(""); trigger.current.focus(); };
  const pick = (v) => { close(); if (v !== value) onChange(v); };
  const show = () => { setI(Math.max(0, options.findIndex(([v]) => v === value))); setOpen(true); };
  useEffect(() => {
    if (!open) return;
    root.current.querySelector("input, [role=listbox]")?.focus();
    const out = (e) => !root.current.contains(e.target) && (setOpen(false), setQ(""));
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  const key = (e) => {
    if (!open) { if (e.key === "ArrowDown") { e.preventDefault(); show(); } return; }
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, Math.min(shown.length - 1, n + (e.key === "ArrowDown" ? 1 : -1)))); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[i]) pick(shown[i][0]); }
    else if (e.key === "Tab") { setOpen(false); setQ(""); }
  };
  return (
    <div className="dd" ref={root} onKeyDown={key}>
      <button type="button" ref={trigger} className="dd-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => (open ? close() : show())}>
        <span>{options.find(([v]) => v === value)?.[1] ?? "Select"}</span><i aria-hidden="true">▾</i>
      </button>
      {open && (
        <div className="dd-menu">
          {search && <input value={q} placeholder="Search" aria-label={`Search ${label}`} onChange={(e) => { setQ(e.target.value); setI(0); }} />}
          <ul role="listbox" tabIndex={-1} aria-label={label} aria-activedescendant={shown[i] ? `${label}-${i}` : undefined}>
            {shown.map(([v, n], k) => <li key={v} id={`${label}-${k}`} role="option" aria-selected={v === value} className={k === i ? "hi" : ""} onMouseEnter={() => setI(k)} onClick={() => pick(v)}>{n}<b>{v === value ? "✓" : ""}</b></li>)}
            {!shown.length && <li>No matches</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

const THUMBS = {
  tree: "M40 8v10M40 18H18v14M40 18h22v14M18 32v12M62 32v12",
  state: "M10 24h14M36 24h14M62 24h8M30 18c0-14 26-14 26 0",
  lanes: "M6 10h68M6 20h68M6 30h68M6 40h68",
  fleet: "M40 25L16 10M40 25l24-15M40 25L16 40M40 25l24 15",
};
const DOTS = { tree: [[40, 8], [18, 32], [62, 32], [18, 44], [62, 44]], state: [[10, 24], [30, 24], [56, 24], [70, 24]], lanes: [[20, 10], [38, 20], [54, 30], [66, 40]], fleet: [[40, 25], [16, 10], [64, 10], [16, 40], [64, 40]] };

export function GraphPicker({ graphs, value, onChange }) {
  return (
    <fieldset className="gpick">
      <legend>Agent graph</legend>
      {graphs.map(([id, name]) => (
        <label key={id} className={value === id ? "on" : ""}>
          <input type="radio" name="graph" checked={value === id} onChange={() => onChange(id)} />
          <svg viewBox="0 0 80 50" aria-hidden="true"><path d={THUMBS[id]} />{DOTS[id].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />)}</svg>
          <span>{name}{value === id && <b> ✓</b>}</span>
        </label>
      ))}
    </fieldset>
  );
}
