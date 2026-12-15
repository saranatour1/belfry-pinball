const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("http://localhost:5173/", { waitUntil: "networkidle" });
  await p.keyboard.press("Enter");
  await p.waitForTimeout(500);
  // Fast-forward a whole game with no flipping.
  await p.evaluate(() => {
    const g = window.__pinball.engine;
    for (let i = 0; i < 240 * 400 && g.phase !== "over"; i++) {
      if (g.onPlunger && !g.pulling) { g.pull = 0.8; g.pulling = true; g.setPlunger(false); }
      g.step(1 / 240);
      if (g.events.some((e) => e.kind === "gameOver")) break;
      g.events.length = 0;
    }
  });
  await p.waitForTimeout(3000);
  await p.screenshot({ path: "/home/user/work/shots/over.png" });
  await p.getByRole("button", { name: "High scores" }).click();
  await p.waitForTimeout(800);
  await p.screenshot({ path: "/home/user/work/shots/scores.png" });
  await p.getByRole("button", { name: "Close" }).first().click();
  await p.getByRole("button", { name: "How to play" }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: "/home/user/work/shots/help.png" });
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await m.goto("http://localhost:5173/", { waitUntil: "networkidle" });
  await m.getByRole("button", { name: "Start game" }).tap();
  await m.waitForTimeout(4000);
  await m.screenshot({ path: "/home/user/work/shots/phone.png" });
  if (errs.length) console.log("ERRORS:\n" + errs.slice(0, 8).join("\n"));
  await b.close();
})();
