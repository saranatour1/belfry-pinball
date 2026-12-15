// node tools/pocket.ts — what a launched ball does in its first seconds, by plunger power.
import { Engine } from "../src/game/engine.ts";
const DT = 1 / 240;
for (let p = 0.15; p <= 1.001; p += 0.025) {
  const g = new Engine(1);
  g.start();
  for (let i = 0; i < 2000 && !g.onPlunger; i++) g.step(DT);
  g.events.length = 0;
  g.pull = p; g.pulling = true; g.setPlunger(false);
  const seen: string[] = []; let exit = "";
  for (let t = 0; t < 15 && !exit; t += DT) {
    g.step(DT);
    const b = g.balls[0];
    for (const e of g.events) { if (e.kind === "bumper" || e.kind === "lane") seen.push(e.kind[0] + (e as any).i); if (e.kind === "inlane" || e.kind === "outlane" || e.kind === "sling") exit = e.kind; }
    g.events.length = 0;
    if (!b) { exit = "drain"; break; }
    if (!exit && b.y > 880 && b.x < 490) exit = "low " + t.toFixed(1) + "s at x=" + b.x.toFixed(0);
  }
  console.log(p.toFixed(2), seen.join(" "), "->", exit || "still up");
}
