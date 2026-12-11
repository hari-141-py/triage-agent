import { Fragment } from "react";

function inline(text, key) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={key + i}>{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) return <code key={key + i} className="ic">{p.slice(1, -1)}</code>;
    return <Fragment key={key + i}>{p}</Fragment>;
  });
}

export function CodeBlock({ code, lang }) {
  const diff = lang === "diff" || /^[+-]/m.test(code) && /^@@|^[+-]{3}/m.test(code);
  return (
    <div className="codeblock">
      {lang && <span className="codelang">{lang}</span>}
      <pre>
        {code.split("\n").map((l, i) => {
          const c = diff ? (l.startsWith("+") ? "add" : l.startsWith("-") ? "del" : l.startsWith("@@") ? "hunk" : "") : "";
          return <span key={i} className={c}>{l + "\n"}</span>;
        })}
      </pre>
    </div>
  );
}

export default function Markdown({ text }) {
  const lines = text.split("\n");
  const out = [];
  let i = 0, k = 0;
  while (i < lines.length) {
    const l = lines[i];
    const fence = l.match(/^```(\w*)/);
    if (fence) {
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++;
      out.push(<CodeBlock key={k++} code={buf.join("\n")} lang={fence[1]} />);
    } else if (/^#{1,4}\s/.test(l)) {
      out.push(<h4 key={k++} className="md-h">{inline(l.replace(/^#+\s*/, ""), k)}</h4>);
      i++;
    } else if (/^\s*([-*]|\d+\.)\s/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      const Tag = ordered ? "ol" : "ul";
      out.push(<Tag key={k++} className="md-list">{items.map((t, j) => <li key={j}>{inline(t, j)}</li>)}</Tag>);
    } else if (!l.trim()) {
      i++;
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^```|^#{1,4}\s|^\s*([-*]|\d+\.)\s/.test(lines[i])) buf.push(lines[i++]);
      out.push(<p key={k++} className="md-p">{inline(buf.join(" "), k)}</p>);
    }
  }
  return <div className="md">{out}</div>;
}
