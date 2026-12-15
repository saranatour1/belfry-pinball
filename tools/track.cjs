// Find the ball in a frame sequence: grey pixels that appeared since the previous frame.
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const dir = "/home/user/work/ref/seq/";
  const times = JSON.parse(fs.readFileSync(dir + "times.json"));
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [tag, t] of times) {
    const u = "data:image/png;base64," + fs.readFileSync(dir + tag + ".png").toString("base64");
    const r = await p.evaluate(async (u) => {
      const im = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
      const c = (window.c ??= document.createElement("canvas")); c.width = im.width; c.height = im.height;
      const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(im, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data; const prev = window.prev; window.prev = d;
      if (!prev) return [0, 0, 0];
      let n = 0, sx = 0, sy = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4; const r = d[i], g = d[i + 1], bl = d[i + 2];
        const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
        if (mx > 150 && mx - mn < 28 && Math.abs(r - prev[i]) + Math.abs(g - prev[i + 1]) + Math.abs(bl - prev[i + 2]) > 120) { n++; sx += x; sy += y; }
      }
      return n ? [n, Math.round(sx / n), Math.round(sy / n)] : [0, 0, 0];
    }, u);
    console.log(tag, t, r.join(","));
  }
  await b.close();
})();
