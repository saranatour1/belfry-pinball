// Open the reference game the person linked, press keys, and take timed screenshots.
const { chromium } = require("playwright");
(async () => {
  const out = "/home/user/work/ref/";
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY }, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1000, height: 760 } });
  const failed = new Set();
  p.on("requestfailed", (r) => failed.add(new URL(r.url()).host + " " + (r.failure()?.errorText ?? "")));
  p.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 200)));
  await p.goto("https://98.js.org/programs/pinball/space-cadet.html", { waitUntil: "load", timeout: 60000 }).catch((e) => console.log("goto", String(e).slice(0, 200)));
  await p.waitForTimeout(12000);
  await p.screenshot({ path: out + "r0.png" });
  console.log("title", await p.title(), "canvases", await p.locator("canvas").count());
  console.log("failed:", [...failed].join(" | "));
  const mode = process.argv[2];
  if (mode === "play") {
    await p.mouse.click(400, 400);
    await p.keyboard.press("F2");
    await p.waitForTimeout(3000);
    await p.screenshot({ path: out + "r1.png" });
    await p.keyboard.down("Space"); await p.waitForTimeout(1500); await p.keyboard.up("Space");
    for (let i = 0; i < 16; i++) { await p.waitForTimeout(125); await p.screenshot({ path: out + `l${String(i).padStart(2, "0")}.png` }); }
    for (let i = 0; i < 6; i++) { await p.waitForTimeout(1500); await p.screenshot({ path: out + `g${i}.png` }); }
  }
  await b.close();
})();
