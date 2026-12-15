// node tools/one.ts power out.svg [seconds] — trace a single unflipped launch.
import { writeFileSync } from "node:fs";
import { Engine } from "../src/game/engine.ts";
import { tableSvg } from "./svg.ts";
const DT = 1 / 240;
const g = new Engine(1);
g.start();
for (let i = 0; i < 2000 && !g.onPlunger; i++) g.step(DT);
g.pull = Number(process.argv[2]); g.pulling = true; g.setPlunger(false);
const pts: string[] = [];
for (let t = 0; t < Number(process.argv[4] ?? 8); t += DT) {
  g.step(DT);
  const b = g.balls[0];
  if (!b) break;
  pts.push(b.x.toFixed(0) + "," + b.y.toFixed(0));
  for (const e of g.events) if (!["thud", "bumper", "spin"].includes(e.kind)) console.log(t.toFixed(2), e.kind, b.x.toFixed(0), b.y.toFixed(0));
  g.events.length = 0;
}
writeFileSync(process.argv[3], tableSvg(`<polyline points="${pts.join(" ")}" fill="none" stroke="#e6194b" stroke-width="1.5"/>`, 1));
