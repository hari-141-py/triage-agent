"""Report tools for the triage agent: PDF report, flowchart and graph.

Everything here is read-only: it draws from evidence the agent already collected.
Drawings are built once (reportlab.graphics) and reused for the inline SVG cards and the PDF.

TEMPLATES: add a new entry to THEMES to add a report template. Each theme is just colours plus
a cover style (band | side | full | minimal), so reference pictures map onto it one-to-one.
"""
import html
import re
from datetime import datetime

from reportlab.graphics import renderSVG
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.piecharts import Pie
from reportlab.graphics.shapes import Drawing, Group, Line, Polygon, Rect, String, Wedge, Circle
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (BaseDocTemplate, Frame, KeepTogether, PageBreak, PageTemplate,
                                Paragraph, Preformatted, Spacer, Table, TableStyle)

H = colors.HexColor
THEMES = {
    "midnight": dict(name="Midnight", blurb="Dark page, blue and violet accents", cover="band", dark=True,
                     page="#0f1117", card="#171a23", line="#2a2f3d", ink="#e8eaf0", mute="#8b93a7",
                     ok="#34d399", bad="#f87171", warn="#fbbf24", skip="#64748b", accent="#60a5fa",
                     palette=["#60a5fa", "#a78bfa", "#34d399", "#fbbf24", "#f472b6", "#22d3ee"]),
    "classic": dict(name="Classic", blurb="White page, navy headings, calm blues", cover="side", dark=False,
                    page="#ffffff", card="#f4f6fb", line="#d9deea", ink="#1b2333", mute="#667085",
                    ok="#16a34a", bad="#dc2626", warn="#d97706", skip="#94a3b8", accent="#1d4ed8",
                    palette=["#1d4ed8", "#0891b2", "#16a34a", "#d97706", "#9333ea", "#db2777"]),
    "sunset": dict(name="Sunset", blurb="Warm cream page, orange and rose", cover="full", dark=False,
                   page="#fff8f1", card="#ffeede", line="#f3d3b5", ink="#3a1f12", mute="#8a6a58",
                   ok="#15803d", bad="#be123c", warn="#c2410c", skip="#a8a29e", accent="#ea580c",
                   palette=["#ea580c", "#e11d48", "#f59e0b", "#7c3aed", "#0d9488", "#2563eb"]),
    "forest": dict(name="Forest", blurb="Soft green page, earthy palette", cover="minimal", dark=False,
                   page="#f3f8f4", card="#e4efe7", line="#c4d8c9", ink="#14291d", mute="#5d7366",
                   ok="#15803d", bad="#b91c1c", warn="#b45309", skip="#8aa093", accent="#047857",
                   palette=["#047857", "#0e7490", "#65a30d", "#ca8a04", "#7c3aed", "#be185d"]),
    "neon": dict(name="Neon", blurb="Black page, loud cyan, pink and lime", cover="full", dark=True,
                 page="#08080c", card="#14141c", line="#2b2b3a", ink="#f4f4ff", mute="#9a9ab5",
                 ok="#a3e635", bad="#ff4d6d", warn="#ffd60a", skip="#6b6b85", accent="#22d3ee",
                 palette=["#22d3ee", "#ff4d9d", "#a3e635", "#ffd60a", "#a78bfa", "#fb923c"]),
    "mono": dict(name="Mono", blurb="Print friendly greyscale, one red accent", cover="minimal", dark=False,
                 page="#ffffff", card="#f3f3f3", line="#d4d4d4", ink="#111111", mute="#6b6b6b",
                 ok="#2f2f2f", bad="#d11a2a", warn="#7a7a7a", skip="#b5b5b5", accent="#d11a2a",
                 palette=["#111111", "#555555", "#8a8a8a", "#d11a2a", "#b5b5b5", "#333333"]),
}
DEFAULT = "midnight"


def theme(key):
    return THEMES.get(key) or THEMES[DEFAULT]


def template_list():
    return [{"id": k, **{x: v[x] for x in ("name", "blurb", "cover", "dark", "line", "mute", "page", "card", "ink", "accent", "palette", "ok", "bad", "warn")}}
            for k, v in THEMES.items()]


# ---------- intent detection (the agent's tool router, plain code on purpose) ----------
def detect_tool(text: str):
    t = text.lower()
    if re.search(r"\bpdf\b", t) or (re.search(r"\breport\b", t) and re.search(r"\b(give|build|make|generate|create|download|export|send|need|want|prepare)\b", t)):
        return "pdf"
    if re.search(r"flow\s?-?chart|diagram|workflow", t):
        return "flowchart"
    if re.search(r"\b(graph|graphs|chart|charts|plot|visuali[sz]e)\b", t):
        return "graph"
    return None


# ---------- drawing primitives ----------
def _status_color(T, s):
    s = (s or "").upper()
    return {"SUCCESS": T["ok"], "FAILED": T["bad"], "FAILURE": T["bad"], "SKIPPED": T["skip"],
            "NOT_EXECUTED": T["skip"], "IN_PROGRESS": T["warn"], "UNSTABLE": T["warn"], "ABORTED": T["warn"]}.get(s, T["skip"])


def _canvas(T, w, h, title):
    d = Drawing(w, h)
    d.add(Rect(0, 0, w, h, rx=8, ry=8, fillColor=H(T["card"]), strokeColor=H(T["line"]), strokeWidth=1))
    d.add(String(14, h - 20, title, fontName="Helvetica-Bold", fontSize=10.5, fillColor=H(T["ink"])))
    return d


def _arrow(d, x1, y1, x2, y2, col, w=1.6):
    d.add(Line(x1, y1, x2, y2, strokeColor=H(col), strokeWidth=w))
    dx = 1 if x2 >= x1 else -1
    if abs(x2 - x1) >= abs(y2 - y1):
        d.add(Polygon([x2, y2, x2 - 6 * dx, y2 + 3.5, x2 - 6 * dx, y2 - 3.5], fillColor=H(col), strokeColor=H(col)))
    else:
        dy = 1 if y2 >= y1 else -1
        d.add(Polygon([x2, y2, x2 - 3.5, y2 - 6 * dy, x2 + 3.5, y2 - 6 * dy], fillColor=H(col), strokeColor=H(col)))


def _box(d, x, y, w, h, label, sub, fill, T, bold=False, dim=False):
    d.add(Rect(x, y, w, h, rx=7, ry=7, fillColor=H(fill), strokeColor=H(T["ink"] if bold else fill),
               strokeWidth=2 if bold else 0.6, fillOpacity=0.35 if dim else 1))
    txt = "#ffffff" if not dim else T["mute"]
    d.add(String(x + w / 2, y + h / 2 + (2 if sub else -3), label, textAnchor="middle", fontName="Helvetica-Bold", fontSize=8.6, fillColor=H(txt)))
    if sub:
        d.add(String(x + w / 2, y + h / 2 - 8, sub, textAnchor="middle", fontName="Helvetica", fontSize=6.8, fillColor=H(txt)))


def mark_skipped(stages):
    seen, out = False, []
    for s in stages:
        if s["status"] in ("FAILED", "ABORTED", "UNSTABLE"):
            if seen:
                out.append({**s, "status": "SKIPPED"}); continue
            seen = True
        out.append(s)
    return out


def pipeline_flow(ctx, T, w=500):
    stages = mark_skipped(ctx["evidence"]["stages"]) or [{"name": "no stages", "status": "SKIPPED"}]
    per = 4
    rows = [stages[i:i + per] for i in range(0, len(stages), per)]
    h = 40 + len(rows) * 62
    d = _canvas(T, w, h, "Jenkins pipeline flow")
    bw, gap = 96, (w - 28 - 96 * per) / (per - 1)
    for r, row in enumerate(rows):
        y = h - 40 - 46 - r * 62
        for i, s in enumerate(row):
            x = 14 + i * (bw + gap)
            col = _status_color(T, s["status"])
            _box(d, x, y, bw, 40, s["name"][:15], s["status"].lower(), col, T, bold=s["status"] == "FAILED", dim=s["status"] == "SKIPPED")
            if i < len(row) - 1:
                _arrow(d, x + bw + 2, y + 20, x + bw + gap - 2, y + 20, T["mute"])
        if r < len(rows) - 1:
            d.add(Line(14 + (len(row) - 1) * (bw + gap) + bw / 2, y, 14 + (len(row) - 1) * (bw + gap) + bw / 2, y - 11, strokeColor=H(T["mute"]), strokeWidth=1.2))
            d.add(Line(14 + bw / 2, y - 11, 14 + (len(row) - 1) * (bw + gap) + bw / 2, y - 11, strokeColor=H(T["mute"]), strokeWidth=1.2))
            _arrow(d, 14 + bw / 2, y - 11, 14 + bw / 2, y - 17, T["mute"], 1.2)
    return d


def agent_flow(ctx, T, w=500):
    lane = ctx["cls"] if ctx["cls"] in ("test", "sonar", "docker") else "generic"
    h = 206
    d = _canvas(T, w, h, f"Triage agent flow  |  routed to the {lane} analyzer")
    P = T["palette"]
    mid = 95
    nodes = [("Collect", "evidence", 14, P[0]), ("Classify", ctx["cls"] or "rules", 98, P[1])]
    for label, sub, x, c in nodes:
        _box(d, x, mid - 20, 70, 40, label, sub[:12], c, T)
    _arrow(d, 86, mid, 98 + 0, mid, T["mute"])
    lanes = ["test", "sonar", "docker", "generic"]
    for i, ln in enumerate(lanes):
        y = 146 - i * 34
        on = ln == lane
        c = P[2 + (i % 3)]
        _box(d, 212, y - 13, 96, 26, ln.title() + " analyzer", None, c, T, bold=on, dim=not on)
        _arrow(d, 170, mid, 211, y, c if on else T["line"], 1.6 if on else 0.9)
        _arrow(d, 309, y, 346, mid, c if on else T["line"], 1.6 if on else 0.9)
    rest = [("Propose fix", ctx["conf"] or "", 348, P[3]), ("Approve", "human", 424, P[4])]
    _box(d, 346, mid - 20, 70, 40, "Propose", ("conf " + (ctx["conf"] or "n/a"))[:12], P[3], T)
    _box(d, 424, mid - 20, 70, 40, "Approve", "human", P[4], T)
    _arrow(d, 417, mid, 424, mid, T["mute"])
    d.add(String(w / 2, 12, "Report is posted only after a human approves. Tools are read-only.", textAnchor="middle", fontName="Helvetica-Oblique", fontSize=7.5, fillColor=H(T["mute"])))
    return d


def stage_bars(ctx, T, w=500):
    st = mark_skipped(ctx["evidence"]["stages"])
    h = 40 + max(1, len(st)) * 20
    d = _canvas(T, w, h, "Stage duration (seconds)")
    mx = max([(s.get("ms") or 0) for s in st] + [1])
    for i, s in enumerate(st):
        y = h - 44 - i * 20
        col = _status_color(T, s["status"])
        ms = s.get("ms") or 0
        d.add(String(14, y + 3, s["name"][:20], fontName="Helvetica", fontSize=7.8, fillColor=H(T["ink"])))
        d.add(Rect(120, y, w - 190, 11, rx=3, ry=3, fillColor=H(T["line"]), strokeColor=None))
        d.add(Rect(120, y, max(3, (w - 190) * ms / mx), 11, rx=3, ry=3, fillColor=H(col), strokeColor=None))
        d.add(String(w - 62, y + 3, f"{ms / 1000:.1f}s  {s['status'].lower()}", fontName="Helvetica", fontSize=7, fillColor=H(T["mute"])))
    return d


def history_chart(ctx, T, w=330, h=170):
    bs = [b for b in reversed(ctx["builds"]) if not b.get("building")][-14:] or [{"number": 0, "duration": 0, "result": ""}]
    d = _canvas(T, w, h, "Build history: duration (s), colour = result")
    bc = VerticalBarChart()
    bc.x, bc.y, bc.width, bc.height = 34, 26, w - 50, h - 64
    bc.data = [[(b.get("duration") or 0) / 1000 for b in bs]]
    bc.categoryAxis.categoryNames = [f"#{b['number']}" for b in bs]
    bc.categoryAxis.labels.fontSize = 6.2
    bc.categoryAxis.labels.angle = 45
    bc.categoryAxis.labels.dy = -8
    bc.categoryAxis.labels.fillColor = H(T["mute"])
    bc.valueAxis.labels.fontSize = 6.5
    bc.valueAxis.labels.fillColor = H(T["mute"])
    bc.valueAxis.valueMin = 0
    bc.valueAxis.gridStrokeColor = H(T["line"])
    bc.valueAxis.visibleGrid = True
    bc.categoryAxis.strokeColor = H(T["line"]); bc.valueAxis.strokeColor = H(T["line"])
    bc.barWidth = 9
    for i, b in enumerate(bs):
        bc.bars[(0, i)].fillColor = H(T["ok"] if b.get("result") == "SUCCESS" else T["bad"] if b.get("result") == "FAILURE" else T["warn"])
        bc.bars[(0, i)].strokeColor = None
    d.add(bc)
    return d


def pass_pie(ctx, T, w=160, h=170):
    bs = [b for b in ctx["builds"] if not b.get("building")]
    ok = sum(b.get("result") == "SUCCESS" for b in bs); bad = sum(b.get("result") == "FAILURE" for b in bs)
    other = len(bs) - ok - bad
    d = _canvas(T, w, h, "Pass / fail mix")
    p = Pie(); p.x, p.y, p.width, p.height = 30, 40, 100, 100
    vals = [(ok, "pass", T["ok"]), (bad, "fail", T["bad"]), (other, "other", T["warn"])]
    vals = [v for v in vals if v[0]] or [(1, "none", T["skip"])]
    p.data = [v[0] for v in vals]
    for i, v in enumerate(vals):
        p.slices[i].fillColor = H(v[2]); p.slices[i].strokeColor = H(T["card"]); p.slices[i].strokeWidth = 1.5
    d.add(p)
    d.add(String(w / 2, 16, "  ".join(f"{v[1]} {v[0]}" for v in vals), textAnchor="middle", fontName="Helvetica", fontSize=7.5, fillColor=H(T["mute"])))
    return d


def gauge(ctx, T, w=160, h=130):
    lvl = {"high": 0.9, "medium": 0.55, "low": 0.2}.get(ctx["conf"] or "", 0.05)
    col = T["ok"] if lvl > 0.7 else T["warn"] if lvl > 0.4 else T["bad"]
    d = _canvas(T, w, h, "Agent confidence")
    cx, cy, r = w / 2, 34, 52
    d.add(Wedge(cx, cy, r, 0, 180, fillColor=H(T["line"]), strokeColor=None))
    d.add(Wedge(cx, cy, r, 180 - 180 * lvl, 180, fillColor=H(col), strokeColor=None))
    d.add(Circle(cx, cy, r - 16, fillColor=H(T["card"]), strokeColor=None))
    d.add(Rect(cx - r, cy - 3, 2 * r, 3, fillColor=H(T["card"]), strokeColor=None))
    d.add(String(cx, cy + 6, (ctx["conf"] or "n/a").upper(), textAnchor="middle", fontName="Helvetica-Bold", fontSize=11, fillColor=H(T["ink"])))
    return d


def to_svg(d):
    return renderSVG.drawToString(d)


def flowchart_svg(ctx, key):
    T = theme(key)
    a, b = pipeline_flow(ctx, T), agent_flow(ctx, T)
    g = Drawing(500, a.height + b.height + 12)
    ga, gb = Group(a), Group(b)
    ga.translate(0, b.height + 12)
    g.add(ga); g.add(gb)
    return to_svg(g)


def graph_svg(ctx, key):
    T = theme(key)
    parts = [stage_bars(ctx, T, 500), history_chart(ctx, T, 330), pass_pie(ctx, T, 160), gauge(ctx, T, 160)]
    s, hist, pie, ga = parts
    total = s.height + 12 + hist.height + 12 + ga.height
    g = Drawing(500, total)
    y = total - s.height; gs = Group(s); gs.translate(0, y); g.add(gs)
    y -= hist.height + 12
    gh = Group(hist); gh.translate(0, y); g.add(gh)
    gp = Group(pie); gp.translate(340, y); g.add(gp)
    gg = Group(ga); gg.translate(170, y - ga.height - 12); g.add(gg)
    return to_svg(g)


# ---------- PDF ----------
def _md(text):
    t = html.escape(text)
    t = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", t)
    return re.sub(r"`([^`]+)`", r"<font name='Courier'>\1</font>", t)


def build_pdf(ctx, key, path_or_buf):
    T = theme(key)
    ev = ctx["evidence"]
    PW, PH = A4
    def deco(c, doc):
        c.saveState()
        c.setFillColor(H(T["page"])); c.rect(0, 0, PW, PH, stroke=0, fill=1)
        if doc.page == 1:
            style = T["cover"]
            if style == "band":
                c.setFillColor(H(T["accent"])); c.rect(0, PH - 70 * mm, PW, 70 * mm, stroke=0, fill=1)
                for i, col in enumerate(T["palette"]):
                    c.setFillColor(H(col)); c.rect(i * PW / 6, PH - 72 * mm, PW / 6, 2 * mm, stroke=0, fill=1)
            elif style == "side":
                c.setFillColor(H(T["accent"])); c.rect(0, 0, 14 * mm, PH, stroke=0, fill=1)
                c.setFillColor(H(T["palette"][1])); c.rect(14 * mm, 0, 3 * mm, PH, stroke=0, fill=1)
            elif style == "full":
                c.setFillColor(H(T["accent"])); c.rect(0, PH - 120 * mm, PW, 120 * mm, stroke=0, fill=1)
                c.setFillColor(H(T["palette"][1])); c.circle(PW - 25 * mm, PH - 30 * mm, 38 * mm, stroke=0, fill=1)
                c.setFillColor(H(T["palette"][2])); c.circle(PW - 8 * mm, PH - 95 * mm, 18 * mm, stroke=0, fill=1)
            else:
                c.setFillColor(H(T["accent"])); c.rect(18 * mm, PH - 30 * mm, 40 * mm, 2.2 * mm, stroke=0, fill=1)
        else:
            c.setFillColor(H(T["accent"])); c.rect(0, PH - 6 * mm, PW, 6 * mm, stroke=0, fill=1)
        c.setFillColor(H(T["mute"])); c.setFont("Helvetica", 7.5)
        c.drawString(18 * mm, 9 * mm, f"{ev['job']} #{ev['number']}  |  read-only triage agent, verify against the evidence")
        c.drawRightString(PW - 18 * mm, 9 * mm, f"Page {doc.page}")
        c.restoreState()

    def S(n, **k): return ParagraphStyle(n, **k)
    cover_ink = "#ffffff" if T["cover"] in ("band", "full") else T["ink"]
    h1 = S("h1", fontName="Helvetica-Bold", fontSize=26, leading=30, textColor=H(cover_ink))
    sub = S("sub", fontName="Helvetica", fontSize=11.5, leading=15, textColor=H(cover_ink))
    h2 = S("h2", fontName="Helvetica-Bold", fontSize=13.5, leading=17, textColor=H(T["accent"]), spaceBefore=10, spaceAfter=5)
    body = S("b", fontName="Helvetica", fontSize=9.4, leading=13.5, textColor=H(T["ink"]), alignment=TA_LEFT, spaceAfter=4)
    code = S("c", fontName="Courier", fontSize=7.4, leading=9.6, textColor=H(T["ink"]))
    left = 24 * mm if T["cover"] == "side" else 18 * mm
    doc = BaseDocTemplate(path_or_buf, pagesize=A4, leftMargin=left, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm,
                          title=f"Build failure report {ev['job']} #{ev['number']}", author="Triage agent")
    fw = PW - left - 18 * mm
    doc.addPageTemplates([PageTemplate(id="p", frames=[Frame(left, 18 * mm, fw, PH - 34 * mm, id="f", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=deco)])

    failed = ev["result"] == "FAILURE"
    el = [Spacer(1, 18 * mm if T["cover"] != "minimal" else 30 * mm),
          Paragraph("Build failure report" if failed else "Build report", h1),
          Spacer(1, 3 * mm), Paragraph(f"{html.escape(ev['job'])} &nbsp;|&nbsp; build #{ev['number']}", sub),
          Paragraph(datetime.now().strftime("%d %b %Y, %H:%M") + f" &nbsp;|&nbsp; template: {T['name']}", sub),
          Spacer(1, 52 * mm if T["cover"] in ("band", "full") else 18 * mm)]
    ms = ev.get("duration") or 0
    commit = ev.get("commit")
    rows = [["Result", ev["result"] or "RUNNING"], ["Failed stage", ev["failed_stage"] or "none"], ["Classified as", ctx["cls"] or "n/a"],
            ["Why", ctx["why"] or "n/a"], ["Confidence", ctx["conf"] or "n/a"], ["Duration", f"{ms / 1000:.1f}s"],
            ["Commit", f"{commit['sha'][:7]} by {commit['author']}: {commit['message'][:60]}" if commit else "n/a"]]
    tbl = Table([[Paragraph(f"<b>{a}</b>", body), Paragraph(html.escape(str(b)), body)] for a, b in rows], colWidths=[34 * mm, fw - 34 * mm])
    tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), H(T["card"])), ("LINEBELOW", (0, 0), (-1, -1), 0.4, H(T["line"])),
                             ("TEXTCOLOR", (1, 0), (1, 0), H(T["bad"] if failed else T["ok"])), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
    el += [Paragraph("At a glance", h2), tbl, PageBreak()]
    el += [Paragraph("Flowcharts", h2), Paragraph("Where the pipeline stopped, and how the agent routed the failure.", body),
           pipeline_flow(ctx, T, fw / 1 if False else 500), Spacer(1, 4 * mm), agent_flow(ctx, T, 500), PageBreak()]
    pair = Table([[history_chart(ctx, T), pass_pie(ctx, T)]], colWidths=[335, 165], hAlign="LEFT")
    pair.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    pair2 = Table([[gauge(ctx, T), ""]], colWidths=[165, 335], hAlign="LEFT")
    el += [Paragraph("Graphs", h2), stage_bars(ctx, T, 500), Spacer(1, 4 * mm), pair, Spacer(1, 4 * mm), pair2, PageBreak()]
    el.append(Paragraph("Triage analysis", h2))
    ans = (ctx.get("answer") or "").strip()
    if not ans:
        el.append(Paragraph("No triage run was recorded for this build yet. Run triage in the dashboard and ask for the report again to include the analysis.", body))
    else:
        buf, fence = [], False
        for line in ans.split("\n"):
            if line.startswith("```"):
                if fence:
                    pre = Preformatted("\n".join(buf), code, maxLineLength=95, dedent=0)
                    box = Table([[pre]], colWidths=[fw]); box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), H(T["card"])), ("BOX", (0, 0), (-1, -1), 0.5, H(T["line"])), ("LEFTPADDING", (0, 0), (-1, -1), 8)]))
                    el += [box, Spacer(1, 3 * mm)]; buf = []
                fence = not fence; continue
            if fence: buf.append(line); continue
            if re.match(r"#{1,4}\s", line):
                el.append(Paragraph(_md(re.sub(r"^#+\s*", "", line)), S("h3", parent=body, fontName="Helvetica-Bold", fontSize=10.5, textColor=H(T["palette"][1]), spaceBefore=6)))
            elif line.strip():
                el.append(Paragraph(_md(line), body))
    keys = ev["log"]["key_lines"][:18]
    if keys:
        el += [Paragraph("Key log lines", h2), Preformatted("\n".join(k[:110] for k in keys), code)]
    if commit and commit["files"]:
        data = [[Paragraph("<b>File</b>", body), Paragraph("<b>+</b>", body), Paragraph("<b>-</b>", body)]] + \
               [[Paragraph(html.escape(f["filename"]), body), f["additions"], f["deletions"]] for f in commit["files"][:12]]
        t2 = Table(data, colWidths=[fw - 30 * mm, 15 * mm, 15 * mm])
        t2.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), H(T["card"])), ("LINEBELOW", (0, 0), (-1, -1), 0.4, H(T["line"])),
                                ("TEXTCOLOR", (1, 1), (1, -1), H(T["ok"])), ("TEXTCOLOR", (2, 1), (2, -1), H(T["bad"])), ("FONTSIZE", (0, 0), (-1, -1), 8.5)]))
        el += [Paragraph("Changed files", h2), t2]
    doc.build(el)
