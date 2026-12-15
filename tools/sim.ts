// Plays the table headless to check it.
//   node tools/sim.ts launch        what each plunger strength does
//   node tools/sim.ts flip          what each flipper can hit, by timing
//   node tools/sim.ts soak [n]      drop balls everywhere with dead flippers: none may get stuck
//   node tools/sim.ts bot [games]   a simple bot plays whole games
import { Engine, type Ball } from "../src/game/engine.ts";
import * as T from "../src/game/table.ts";

const DT = 1 / 240;
const mode = process.argv[2] ?? "bot";
const arg = +(process.argv[3] ?? 0);

function fresh(seed: number) {
  const e = new Engine(seed);
  e.start();
  e.events.length = 0;
  return e;
}
function ball(e: Engine, x: number, y: number, vx = 0, vy = 0): Ball {
  const b: Ball = { x, y, vx, vy, mode: "free", s: 0, sv: 0, held: 0, still: 0, inside: new Set(), rescued: false, roll: 0, lastY: y };
  e.balls.length = 0;
  e.balls.push(b);
  return b;
}
const INTEREST = new Set(["bumper", "lane", "rampUp", "ramp", "rampFail", "orbit", "drop", "target", "cupIn", "sling", "outlane", "drain", "spin", "roll"]);

if (mode === "launch") {
  for (let p = 0; p <= 1.0001; p += 0.05) {
    const e = fresh(5);
    for (let i = 0; i < 240; i++) e.step(DT);
    e.events.length = 0;
    e.setPlunger(true);
    for (let i = 0; i < Math.round(p * 1.1 * 240); i++) e.step(DT);
    e.setPlunger(false);
    const seen: string[] = [];
    let minY = 2000;
    let t = 0;
    for (; t < 240 * 8 && seen.length < 3; t++) {
      e.step(DT);
      for (const b of e.balls) minY = Math.min(minY, b.y);
      for (const ev of e.events) if (INTEREST.has(ev.kind)) seen.push(ev.kind + (ev.kind === "bumper" ? ev.v : ""));
      e.events.length = 0;
      if (e.onPlunger && t > 400) break;
    }
    const b = e.balls[0];
    console.log(`pull ${p.toFixed(2)}  top y=${minY.toFixed(0)}  ${e.onPlunger ? "came back to the plunger" : seen.join(", ")}  lanes=${e.lanes.map((l) => (l ? 1 : 0)).join("")} at ${b ? b.x.toFixed(0) + "," + b.y.toFixed(0) : "-"}`);
  }
} else if (mode === "flip") {
  for (const side of [0, 1]) {
    for (const feed of ["inlane roll", "cradle release", "drop from above"]) {
      console.log(`\n== ${side === 0 ? "LEFT" : "RIGHT"} flipper, ${feed}`);
      const tally = new Map<string, number[]>();
      for (let d = 0; d <= 240; d += feed === "cradle release" ? 3 : 2) {
        const e = fresh(11 + d);
        e.balls.length = 0;
        const f = T.FLIPPERS[side];
        if (feed === "inlane roll") ball(e, side === 0 ? 74 : 2 * T.MID - 74, 800, 0, 100);
        else if (feed === "cradle release") {
          ball(e, f.x + f.side * 40, 880, 0, 0);
          e.setFlipper(side, true);
          for (let i = 0; i < 480; i++) e.step(DT);
          e.setFlipper(side, false);
        } else ball(e, f.x + f.side * (14 + d * 0.25), 600, 0, 200);
        // Wait until the ball is over the flipper, then flip after d steps.
        let armed = -1;
        let first = "";
        const delay = feed === "drop from above" ? 0 : d;
        for (let t = 0; t < 240 * 6; t++) {
          const b = e.balls[0];
          if (!b) { first ||= "drain"; break; }
          const over = feed === "drop from above" ? b.y > 925 - 40 && b.vy > 0 : feed === "cradle release" ? true : f.side * (b.x - f.x) > -4 && b.y > 880;
          if (armed < 0 && over) armed = t;
          if (armed >= 0 && t === armed + delay) e.setFlipper(side, true);
          if (armed >= 0 && t === armed + delay + 70) e.setFlipper(side, false);
          e.step(DT);
          for (const ev of e.events) if (!first && INTEREST.has(ev.kind) && ev.kind !== "roll") first = ev.kind;
          e.events.length = 0;
          if (first) break;
        }
        first ||= "nothing";
        if (!tally.has(first)) tally.set(first, []);
        tally.get(first)!.push(d);
      }
      for (const [k, v] of tally) console.log(`  ${k.padEnd(10)} ${v.length.toString().padStart(3)}  at ${v.join(" ")}`);
    }
  }
} else if (mode === "soak") {
  const n = arg || 3000;
  let stuck = 0;
  let never = 0;
  let s = 12345;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const where = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const e = fresh(i + 1);
    e.ballSave = 0;
    let px = 0, py = 0;
    for (;;) {
      px = 20 + r() * 470; py = 20 + r() * 950;
      const inPoly = (p: number[][]) => { let c = false; for (let a = 0, z = p.length - 1; a < p.length; z = a++) if ((p[a][1] > py) !== (p[z][1] > py) && px < ((p[z][0] - p[a][0]) * (py - p[a][1])) / (p[z][1] - p[a][1]) + p[a][0]) c = !c; return c; };
      const fromArch = Math.hypot(px - T.ARCH.cx, py - T.ARCH.cy);
      if (py < T.ARCH.cy && fromArch > T.ARCH.R - 16) continue;
      if (Object.values(T.SOLIDS).some(inPoly)) continue;
      if (px < 60 && py > 745 && py < 760) continue;
      break;
    }
    const b = ball(e, px, py, (r() - 0.5) * 3000, (r() - 0.5) * 3000);
    let done = false;
    let lastx = 0, lasty = 0;
    for (let t = 0; t < 240 * 40; t++) {
      e.step(DT);
      if (e.balls[0]) { lastx = e.balls[0].x; lasty = e.balls[0].y; }
      if (e.stuckFixes > 0) break;
      if (e.balls.length === 0 || e.balls[0] !== b || e.onPlunger) { done = true; break; }
    }
    if (e.stuckFixes > 0) {
      stuck++;
      const k = `${Math.round(lastx / 10) * 10},${Math.round(lasty / 10) * 10}`;
      where.set(k, (where.get(k) ?? 0) + 1);
    } else if (!done) { never++; console.log('still moving at', lastx.toFixed(0), lasty.toFixed(0)); }
  }
  console.log(`${n} balls: ${stuck} came to rest somewhere, ${never} still moving after 40 s`);
  console.log([...where].sort((a, b) => b[1] - a[1]).slice(0, 15));
} else {
  const games = arg || 20;
  const tot: Record<string, number> = {};
  let score = 0, time = 0, stuck = 0, balls = 0;
  const scores: number[] = [];
  for (let g = 0; g < games; g++) {
    const e = fresh(100 + g);
    let t = 0;
    const hold = [0, 0];
    while (e.phase !== "over" && t < 240 * 60 * 30) {
      if (e.onPlunger && !(e as unknown as { plunging: boolean }).plunging) e.setPlunger(true);
      else if ((e as unknown as { plunging: boolean }).plunging && e.plunger > 0.45 + ((g * 7 + e.ballNo * 3) % 10) / 20) e.setPlunger(false);
      for (const side of [0, 1]) {
        const f = e.flippers[side];
        const near = e.balls.some((b) => b.mode === "free" && f.side * (b.x - f.x) > 8 && f.side * (b.x - f.x) < 78 && b.y > f.y - 34 && b.y < f.y + 40 && b.vy > -200);
        if (near && hold[side] === 0) { e.setFlipper(side, true); hold[side] = 36; }
        else if (hold[side] > 0 && --hold[side] === 0) e.setFlipper(side, false);
      }
      e.step(DT);
      for (const ev of e.events) tot[ev.kind] = (tot[ev.kind] ?? 0) + 1;
      e.events.length = 0;
      t++;
    }
    if (e.stuckAt.length) console.log('ball search at', JSON.stringify(e.stuckAt));
    score += e.score; time += t / 240; stuck += e.stuckFixes; balls += 3;
    scores.push(e.score);
  }
  scores.sort((a, b) => a - b);
  console.log(`${games} games: mean score ${Math.round(score / games).toLocaleString()}, median ${scores[games >> 1].toLocaleString()}, ${(time / games).toFixed(0)} s per game, ball searches ${stuck}`);
  const keys = ["launch", "lane", "skill", "bumper", "sling", "spin", "orbit", "rampUp", "ramp", "rampFail", "cupIn", "drop", "target", "offer", "questStart", "questDone", "rankUp", "outlane", "drain", "saved", "extraBall", "multiball", "jackpot", "laneDone", "bank"];
  console.log(keys.map((k) => `${k} ${((tot[k] ?? 0) / games).toFixed(1)}`).join("  "));
}
