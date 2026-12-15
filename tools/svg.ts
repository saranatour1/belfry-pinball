// Top-down drawing of the table straight from the geometry, for checking the layout.
import * as T from "../src/game/table.ts";

export function tableSvg(extra = "", scale = 1): string {
  const out: string[] = [];
  const line = (pts: number[][], w: number, c: string, op = 1) =>
    out.push(`<polyline points="${pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`);
  for (const a of T.arcs) {
    const pts: number[][] = [];
    for (let i = 0; i <= 40; i++) {
      const t = a.a0 + ((a.a1 - a.a0) * i) / 40;
      pts.push([a.cx + a.r * Math.cos(t), a.cy + a.r * Math.sin(t)]);
    }
    line(pts, a.t * 2, "#334");
  }
  for (const w of T.walls) line(w.pts, w.t * 2, w.kind === "block" ? "#7a4" : w.kind === "guide" ? "#557" : "#334");
  for (const p of T.posts) out.push(`<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="#c33"/>`);
  for (const b of T.bumpers) out.push(`<circle cx="${b.x}" cy="${b.y}" r="${b.r}" fill="#e90" stroke="#840" stroke-width="2"/>`);
  for (const s of T.slings) {
    line([s.a, s.c, s.b], 6, "#557");
    line([s.a, s.b], 6, "#e33");
  }
  for (const t of T.targets) line([[t.ax, t.ay], [t.bx, t.by]], 6, "#09c");
  for (const t of T.drops) line([[t.ax, t.ay], [t.bx, t.by]], 8, "#c0c");
  for (const r of T.rollovers) out.push(`<circle cx="${r.x}" cy="${r.y}" r="${r.r}" fill="none" stroke="#0a0" stroke-dasharray="3 3"/>`);
  for (const g of T.gates) line([[g.ax, g.ay], [g.bx, g.by]], 2, "#f0f");
  for (const f of T.FLIPPERS) {
    for (const [a, c] of [[f.rest, "#d22"], [f.up, "#fbb"]] as const) {
      out.push(`<line x1="${f.x}" y1="${f.y}" x2="${f.x + Math.cos(a) * f.len}" y2="${f.y + Math.sin(a) * f.len}" stroke="${c}" stroke-width="${f.r0 + f.r1}" stroke-linecap="round"/>`);
    }
  }
  line(T.RAMP, 3, "#08f", 0.6);
  line(T.DOCK_WIRE, 3, "#0cf", 0.6);
  out.push(`<circle cx="${T.DOCK.x}" cy="${T.DOCK.y}" r="${T.DOCK.r}" fill="#222"/>`);
  for (const l of T.lamps) out.push(`<circle cx="${l.x}" cy="${l.y}" r="${(l.size ?? 8) * 0.6}" fill="${l.color}" opacity="0.5"/>`);
  out.push(`<circle cx="${T.PLUNGER.x}" cy="${T.PLUNGER.y}" r="${T.BALL_R}" fill="#999"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${T.W} ${T.H + 20}" width="${T.W * scale}" height="${(T.H + 20) * scale}"><rect width="100%" height="100%" fill="#f4f2ea"/>${out.join("")}${extra}</svg>`;
}
