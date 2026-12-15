// node tools/shot.cjs out.png [width height] [action]  — screenshot the running game.
const { chromium } = require("playwright");
(async () => {
  const [, , out, w = "1280", h = "900", action = "attract", scale = "1"] = process.argv;
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +scale });
  const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("http://localhost:5173/", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  if (action !== "attract") {
    await p.keyboard.press("Enter");
    await p.waitForTimeout(3200);
    if (action === "play" || action === "long") {
      await p.keyboard.down("Space"); await p.waitForTimeout(700); await p.keyboard.up("Space");
      await p.waitForTimeout(action === "long" ? 6000 : 1500);
    }
    if (action.startsWith("eval:")) { await p.evaluate(action.slice(5)); await p.waitForTimeout(400); }
  }
  await p.screenshot({ path: out });
  if (errs.length) console.log("ERRORS:\n" + errs.slice(0, 8).join("\n"));
  await b.close();
})();
