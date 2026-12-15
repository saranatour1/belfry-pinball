const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const out = "/home/user/work/ref/seq/";
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY }, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1000, height: 760 } });
  await p.goto("https://98.js.org/programs/pinball/space-cadet.html", { waitUntil: "load", timeout: 60000 });
  await p.waitForTimeout(9000);
  await p.mouse.click(400, 400);
  await p.keyboard.press("F2");
  await p.waitForTimeout(9000);
  const clip = { x: 200, y: 180, width: 370, height: 420 };
  const times = [];
  const t0 = Date.now();
  const snap = async (tag) => { times.push([tag, Date.now() - t0]); await p.screenshot({ path: out + tag + ".png", clip }); };
  await p.keyboard.down("Space"); await p.waitForTimeout(2200);
  await snap("a_pulled");
  await p.keyboard.up("Space");
  for (let i = 0; i < 20; i++) await snap("b" + String(i).padStart(2, "0"));
  // Then flip both flippers every 700 ms for a while, snapping as we go.
  for (let i = 0; i < 700; i++) {
    if (i % 8 === 0) { await p.keyboard.down("z"); await p.keyboard.down("/"); }
    if (i % 8 === 3) { await p.keyboard.up("z"); await p.keyboard.up("/"); }
    await snap("c" + String(i).padStart(3, "0"));
  }
  await p.screenshot({ path: out + "zz_full.png" });
  fs.writeFileSync(out + "times.json", JSON.stringify(times));
  await b.close();
})();
