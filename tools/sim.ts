// Headless checks of the table: node tools/sim.ts <test> [out.svg]
import { writeFileSync } from "node:fs";
import { Engine } from "../src/game/engine.ts";
import * as T from "../src/game/table.ts";
import { tableSvg } from "./svg.ts";

const DT = 1 / 240;
const test = process.argv[2];
const out = process.argv[3];
const traces: string[] = [];
const colors = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#008080", "#9a6324", "#000075", "#e6beff", "#808000", "#000"];
function trace(pts: number[][], c: string) {
  traces.push(`<polyline points="${pts.map((p) => p[0].toFixed(0) + "," + p[1].toFixed(0)).join(" ")}" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.8"/>`);
}
function ready(seed = 1) {
  const g = new Engine(seed);
  g.start();
  for (let i = 0; i < 2000 && !g.onPlunger; i++) g.step(DT);
  g.events.length = 0;
  return g;
}

if (test === "launch") {
  for (let p = 0; p <= 1.001; p += 0.05) {
    const g = ready();
    g.pull = p; g.pulling = true; g.setPlunger(false);
    const pts: number[][] = [];
    let res = "?"; let t = 0;
    for (; t < 8; t += DT) {
      g.step(DT);
      const b = g.balls[0];
      if (!b) { res = "drained"; break; }
      pts.push([b.x, b.y]);
      const lane = g.events.find((e) => e.kind === "lane");
      if (lane) { res = "lane " + (lane as any).i; break; }
      if (b.mode === "plunger" && t > 0.5) { res = "back"; break; }
    }
    console.log(p.toFixed(2), res, t.toFixed(2) + "s");
    trace(pts, colors[Math.round(p * 20) % colors.length]);
  }
}

/** Put a free ball somewhere and watch it. */
function drop(g: Engine, x: number, y: number, vx = 0, vy = 0) {
  const b = g.balls[0];
  b.mode = "free"; b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.launched = true;
  return b;
}

if (test === "flip") {
  // A ball rolls down each inlane; flip after a delay and see where it goes.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 81 : T.MID * 2 - 81;
    for (let d = 0.1; d <= 0.45; d += 0.005) {
      const g = ready();
      g.saveT = 0; g.kickLit = [false, false];
      drop(g, x0, 800);
      // find when ball first touches flipper area: just run delay from when y>890
      let t0 = -1; const pts: number[][] = []; const seen: string[] = []; let top = 1000; let vmax = 0; let flipped = false; let ang = 0;
      for (let t = 0; t < 4; t += DT) {
        const b = g.balls[0]; if (!b) { seen.push("DRAIN"); break; }
        if (t0 < 0 && b.y > 880) t0 = t;
        if (t0 >= 0 && t - t0 >= d && !flipped) { g.setFlipper(side, true); flipped = true; }
        if (flipped && t - t0 > d + 0.25) g.setFlipper(side, false);
        g.step(DT);
        if (flipped && b.y < 860 && !ang && b.vy < 0) { ang = Math.atan2(b.vx, -b.vy) * 180 / Math.PI; vmax = Math.hypot(b.vx, b.vy); }
        pts.push([b.x, b.y]); top = Math.min(top, b.y);
        for (const e of g.events) if (!["flip", "thud", "inlane", "loaded", "serve"].includes(e.kind)) seen.push(e.kind + ((e as any).i ?? ""));
        g.events.length = 0;
        if (seen.length >= 3) break;
      }
      console.log(side ? "R" : "L", "delay", d.toFixed(2), "angle", ang.toFixed(0), "speed", vmax.toFixed(0), "top", top.toFixed(0), seen.slice(0, 4).join(","));
      trace(pts, colors[Math.round(d * 50) % colors.length]);
    }
  }
}

if (test === "cradle") {
  // Hold the flipper up, let the ball settle, drop it, and flip again after a delay.
  for (const side of [0, 1]) {
    for (let d = 0.02; d <= 0.9; d += 0.01) {
      const g = ready(); g.saveT = 0;
      g.setFlipper(side, true);
      const b = drop(g, side === 0 ? 81 : T.MID * 2 - 81, 800);
      for (let t = 0; t < 3; t += DT) g.step(DT);
      const rest = [b.x.toFixed(0), b.y.toFixed(0), Math.hypot(b.vx, b.vy).toFixed(0)];
      g.setFlipper(side, false);
      for (let t = 0; t < d; t += DT) g.step(DT);
      g.setFlipper(side, true);
      g.events.length = 0;
      const pts: number[][] = []; const seen: string[] = []; let ang = 0; let v = 0;
      for (let t = 0; t < 3; t += DT) {
        g.step(DT); if (!g.balls[0]) { seen.push("DRAIN"); break; }
        pts.push([b.x, b.y]);
        if (!ang && b.y < 850 && b.vy < 0) { ang = Math.atan2(b.vx, -b.vy) * 180 / Math.PI; v = Math.hypot(b.vx, b.vy); }
        for (const e of g.events) if (!["flip", "thud", "inlane"].includes(e.kind)) seen.push(e.kind + ((e as any).i ?? ""));
        g.events.length = 0;
        if (seen.length >= 3) break;
      }
      console.log(side ? "R" : "L", "rest", rest.join(","), "delay", d.toFixed(2), "angle", ang.toFixed(0), "speed", v.toFixed(0), seen.join(","));
      trace(pts, colors[Math.round(d * 50) % colors.length]);
    }
  }
}

if (test === "bot") {
  // A simple player: flips when a ball comes down onto a flipper. Reports how games go.
  const games = Number(process.argv[4] ?? 20);
  const tally: Record<string, number> = {};
  let ballTime = 0; let ballsPlayed = 0; let total = 0; const scores: number[] = []; let shakes = 0; const heat = new Map<string, number>();
  const ranks: number[] = [];
  for (let n = 0; n < games; n++) {
    const g = new Engine(1000 + n);
    g.start();
    let t = 0; let hold = [0, 0]; let lastBalls = 0;
    const skill = Number(process.argv[5] ?? 0.7);
    while (g.phase !== "over" && t < 3600) {
      t += DT;
      if (g.onPlunger && !g.pulling && g.random() < 0.02) { g.pulling = true; g.pull = 0.45 + g.random() * 0.55; g.setPlunger(false); }
      for (const side of [0, 1]) {
        const f = T.FLIPPERS[side];
        let want = false;
        for (const b of g.balls) {
          if (b.mode !== "free") continue;
          const along = side === 0 ? b.x - f.x : f.x - b.x;
          if (along > 8 && along < 78 && b.y > 868 && b.y < 950 && b.vy > -200) want = true;
        }
        if (want && hold[side] <= 0 && g.random() < skill) hold[side] = 0.18;
        hold[side] -= DT;
        g.setFlipper(side, hold[side] > 0);
      }
      const before = g.balls.filter((b) => b.mode === "free").map((b) => b.still);
      g.step(DT);
      for (const b of g.balls) {
        if (b.mode === "free") { ballTime += DT / Math.max(1, g.balls.length); const k = `${Math.round(b.x / 10)},${Math.round(b.y / 10)}`; heat.set(k, (heat.get(k) ?? 0) + 1); }
      }
      g.balls.filter((b) => b.mode === "free").forEach((b, i) => { if (before[i] > 1.15 && b.still === 0) { shakes++; console.log("stuck at", b.x.toFixed(0), b.y.toFixed(0)); } });
      for (const e of g.events) { tally[e.kind] = (tally[e.kind] ?? 0) + 1; if (e.kind === "drain" || e.kind === "save") ballsPlayed++; }
      g.events.length = 0;
    }
    scores.push(g.score); ranks.push(g.rank); total += t;
  }
  scores.sort((a, b) => a - b);
  console.log("games", games, "avg game", (total / games).toFixed(0) + "s", "avg ball", (ballTime / ballsPlayed).toFixed(1) + "s", "stuck", shakes);
  console.log("score median", scores[Math.floor(games / 2)], "min", scores[0], "max", scores[games - 1], "ranks", ranks.join(""));
  console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / games).toFixed(1)}`).join(" | "));
  const max = Math.max(...heat.values());
  for (const [k, v] of heat) { const [x, y] = k.split(",").map(Number); traces.push(`<rect x="${x * 10 - 5}" y="${y * 10 - 5}" width="10" height="10" fill="#f00" opacity="${Math.min(0.9, Math.sqrt(v / max) * 1.2).toFixed(2)}"/>`); }
}

if (out) writeFileSync(out, tableSvg(traces.join(""), 1));
