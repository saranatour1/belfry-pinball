// node tools/png.cjs in.svg out.png  — rasterise an SVG with the pre-installed browser.
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const [, , src, dst] = process.argv;
  const svg = fs.readFileSync(src, "utf8");
  const m = svg.match(/width="([\d.]+)" height="([\d.]+)"/);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: Math.ceil(+m[1]), height: Math.ceil(+m[2]) } });
  await p.setContent(`<body style="margin:0">${svg}</body>`);
  await p.screenshot({ path: dst });
  await b.close();
})();
