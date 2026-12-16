// Plays the drop game headless with a simple bot and reports scores, so physics changes can be checked.
import { Game, FIELD } from "../src/drop/engine.ts";

const games = Number(process.argv[2] ?? 20);
let total = 0, escapes = 0, maxT = 0, glued = 0, stuckT = 0;
for (let i = 0; i < games; i++) {
  const g = new Game(i + 1);
  let t = 0;
  g.setAim(Math.random()); g.setPower(Math.random()); g.act();
  while (g.phase !== "over" && t < 600) {
    const b = g.ball;
    // Flip the paddle on the ball's side when it is close above it.
    const near = b.y > 470 && b.y < 545 && b.vy > 40;
    g.press(-1, near && b.x < FIELD / 2);
    g.press(1, near && b.x >= FIELD / 2);
    // Stuck in glue: mash Space about eight times a second.
    if (g.stuck && Math.floor(t * 60) % 7 === 0) g.act();
    if (g.phase === "aim") { g.setAim(Math.random()); g.setPower(Math.random()); g.act(); }
    const was = !!g.stuck;
    g.update(1 / 60); t += 1 / 60;
    if (!was && g.stuck) glued++;
    if (g.stuck) stuckT += 1 / 60;
    if (g.phase === "play" && (b.x < -5 || b.x > FIELD + 5 || b.y < -5)) escapes++;
  }
  maxT = Math.max(maxT, t);
  total += g.score;
  console.log(`game ${i + 1}: score ${g.score} wave ${g.wave} cracked ${g.cracked} time ${t.toFixed(0)}s`);
}
console.log(`avg ${Math.round(total / games)}  escapes ${escapes}  longest ${maxT.toFixed(0)}s  glued ${glued} times, ${(stuckT / Math.max(1, glued)).toFixed(1)}s each`);
