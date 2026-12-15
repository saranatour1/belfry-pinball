// Draw the table's collision shapes, switches and lamps as an SVG, to check the layout by eye.
//   node tools/layout.ts out.svg
import { writeFileSync } from "node:fs";
import * as T from "../src/game/table.ts";

const rad = (d: number) => (d * Math.PI) / 180;
let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T.W} ${T.H}" width="${T.W * 1.6}" height="${T.H * 1.6}"><rect width="100%" height="100%" fill="#0c1020"/>`;
for (const c of T.COLLIDERS) {
  const col = c.t !== "arc" && c.tag ? (c.tag.startsWith("drop") ? "#f55" : c.tag.startsWith("banner") ? "#fb3" : "#6cf") : "#ccd";
  if (c.t === "seg") s += `<line x1="${c.ax}" y1="${c.ay}" x2="${c.bx}" y2="${c.by}" stroke="${col}" stroke-width="${c.r * 2}" stroke-linecap="round"/>`;
  else if (c.t === "circ") s += `<circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="${col}"/>`;
  else {
    const p0 = [c.cx + c.R * Math.cos(rad(c.a0)), c.cy - c.R * Math.sin(rad(c.a0))];
    const p1 = [c.cx + c.R * Math.cos(rad(c.a1)), c.cy - c.R * Math.sin(rad(c.a1))];
    s += `<path d="M${p0[0]} ${p0[1]} A${c.R} ${c.R} 0 ${c.a1 - c.a0 > 180 ? 1 : 0} 0 ${p1[0]} ${p1[1]}" fill="none" stroke="${col}" stroke-width="${Math.max(2, c.r * 2)}"/>`;
  }
}
s += `<line x1="${T.GATE.ax}" y1="${T.GATE.ay}" x2="${T.GATE.bx}" y2="${T.GATE.by}" stroke="#5f5" stroke-width="3"/>`;
s += `<polyline points="${T.RAMP.path.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#4db8ff" stroke-width="5" opacity="0.6"/>`;
for (const f of T.FLIPPERS) {
  for (const a of [T.FLIPPER.rest, T.FLIPPER.up]) {
    const x2 = f.x + f.side * T.FLIPPER.len * Math.cos(rad(a));
    const y2 = f.y + T.FLIPPER.len * Math.sin(rad(a));
    s += `<line x1="${f.x}" y1="${f.y}" x2="${x2}" y2="${y2}" stroke="${a === T.FLIPPER.rest ? "#e44" : "#733"}" stroke-width="14" stroke-linecap="round"/>`;
  }
}
for (const z of T.SENSORS) s += `<circle cx="${z.x}" cy="${z.y}" r="${z.r}" fill="none" stroke="#3f8" stroke-dasharray="3 3"/>`;
for (const l of T.LAMPS) s += `<circle cx="${l.x}" cy="${l.y}" r="${(l.size ?? 9) || 3}" fill="${l.color}" opacity="0.8"/>` + (l.label ? `<text x="${l.x}" y="${l.y + 3}" font-size="7" text-anchor="middle" fill="#000" font-family="sans-serif">${l.label}</text>` : "");
s += `<circle cx="${T.SAUCER.x}" cy="${T.SAUCER.y}" r="10" fill="#000" stroke="#c7f"/>`;
s += `<circle cx="${T.LANE_X}" cy="${T.PLUNGER_Y - 12}" r="12" fill="#ddd"/>`;
s += `<circle cx="${T.RING.x}" cy="${T.RING.y}" r="${T.RING.r + 12}" fill="none" stroke="#557"/>`;
s += "</svg>";
writeFileSync(process.argv[2] ?? "layout.svg", s);
