// node tools/play.cjs outPrefix seconds [w h] — let a simple bot play in the real page and take screenshots.
const { chromium } = require("playwright");
(async () => {
  const [, , prefix, secs = "40", w = "1280", h = "900"] = process.argv;
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("http://localhost:5173/", { waitUntil: "networkidle" });
  await p.waitForTimeout(1000);
  await p.keyboard.press("Enter");
  await p.evaluate(() => {
    const g = window.__pinball.engine;
    window.__ev = {};
    const orig = g.step.bind(g);
    g.step = (dt) => { orig(dt); for (const e of g.events) window.__ev[e.kind] = (window.__ev[e.kind] || 0) + 1; };
    setInterval(() => {
      if (g.onPlunger && !g.pulling) { g.setPlunger(true); setTimeout(() => g.setPlunger(false), 500 + Math.random() * 400); }
      for (const side of [0, 1]) {
        const fx = side === 0 ? 170 : 346;
        let want = false;
        for (const b of g.balls) {
          if (b.mode !== "free") continue;
          const along = side === 0 ? b.x - fx : fx - b.x;
          if (along > 20 && along < 76 && b.y > 868 && b.y < 950 && b.vy > -200) want = true;
        }
        if (want && !g.flippers[side].on) { g.setFlipper(side, true); setTimeout(() => g.setFlipper(side, false), 180); }
      }
    }, 8);
  });
  const n = 6;
  for (let i = 0; i < n; i++) {
    await p.waitForTimeout((+secs * 1000) / n);
    await p.screenshot({ path: `${prefix}-${i}.png` });
  }
  const st = await p.evaluate(() => { const g = window.__pinball.engine; return { score: g.score, ball: g.ballNo, phase: g.phase, t: g.time.toFixed(1), ev: window.__ev }; });
  console.log(JSON.stringify(st));
  if (errs.length) console.log("ERRORS:\n" + errs.slice(0, 8).join("\n"));
  await b.close();
})();
