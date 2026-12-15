import { ARCH, DOCK, FLIPPERS, H, MID, RAMP_FLOOR, RING, SPINNER, TOP_LANES, W, bumpers, drops, lamps, rollovers, slings } from "./table.ts";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Paint the playfield: a night sky with the shots marked out. Everything here is drawn, no images. */
export function paintField(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.save();
  ctx.scale(scale, scale);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#241458");
  sky.addColorStop(0.45, "#101c56");
  sky.addColorStop(1, "#070a24");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H + 20);
  const cloud = (x: number, y: number, r: number, color: string, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = a;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };
  cloud(120, 250, 260, "#c33cff", 0.4);
  cloud(420, 520, 240, "#14b8c8", 0.33);
  cloud(250, 880, 280, "#3a4cff", 0.4);
  cloud(300, 330, 150, "#ff4f9a", 0.3);
  cloud(90, 640, 170, "#2a66ff", 0.3);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = rnd() < 0.08 ? 1.5 : rnd() * 0.9 + 0.2;
    ctx.globalAlpha = 0.35 + rnd() * 0.65;
    ctx.fillStyle = rnd() < 0.2 ? "#ffe9b0" : "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Constellation lines, purely decoration.
  ctx.strokeStyle = "rgba(160,190,255,0.22)";
  ctx.lineWidth = 1;
  const chains = [
    [[60, 560], [110, 600], [96, 660], [150, 700], [205, 676]],
    [[470, 610], [416, 650], [430, 708], [372, 730]],
    [[230, 500], [258, 540], [300, 512], [338, 548]],
  ];
  for (const c of chains) {
    ctx.beginPath();
    c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    for (const [x, y] of c) {
      ctx.fillStyle = "#dfe8ff";
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, 7);
      ctx.fill();
    }
  }

  // A ringed planet low on the left and a small moon on the right.
  const planet = (x: number, y: number, r: number, c0: string, c1: string, ringed: boolean) => {
    if (ringed) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.42);
      ctx.strokeStyle = "rgba(255,214,150,0.75)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.75, r * 0.5, 0, Math.PI * 0.03, Math.PI * 0.97);
      ctx.stroke();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
    if (ringed) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.42);
      ctx.strokeStyle = "rgba(255,226,170,0.9)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.75, r * 0.5, 0, Math.PI * 1.03, Math.PI * 1.97);
      ctx.stroke();
      ctx.restore();
    }
  };
  planet(104, 610, 28, "#ffc46b", "#b0452f", true);
  planet(408, 690, 17, "#e9f3ff", "#6f7fb5", false);

  // The centre dial: rank progress around the rim.
  ctx.save();
  ctx.translate(RING.x, RING.y);
  const dial = ctx.createRadialGradient(0, 0, 10, 0, 0, RING.r + 22);
  dial.addColorStop(0, "#0b2a5c");
  dial.addColorStop(0.7, "#0a1440");
  dial.addColorStop(1, "#1a0f44");
  ctx.fillStyle = dial;
  ctx.beginPath();
  ctx.arc(0, 0, RING.r + 20, 0, 7);
  ctx.fill();
  ctx.strokeStyle = "#4ff0c8";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = "rgba(79,240,200,0.45)";
  ctx.lineWidth = 1;
  for (const r of [RING.r - 18, 52]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.stroke();
  }
  for (let i = 0; i < RING.n; i++) {
    const a = -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / RING.n;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
    ctx.lineTo(Math.cos(a) * (RING.r + 20), Math.sin(a) * (RING.r + 20));
    ctx.stroke();
  }
  ctx.fillStyle = "#bfeee4";
  ctx.font = `700 11px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("MISSION", 0, -24);
  ctx.fillText("RANK", 0, 34);
  ctx.restore();

  // Halos under the bumpers and a burst of rays between the flippers.
  for (const b of bumpers) {
    cloud(b.x, b.y, 60, "#ffffff", 0.22);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 10, 0, 7);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(MID, 1010);
  for (let i = -5; i <= 5; i++) {
    const a = -Math.PI / 2 + i * 0.2;
    ctx.fillStyle = i % 2 ? "rgba(79,240,200,0.5)" : "rgba(182,140,255,0.55)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a - 0.07) * 170, Math.sin(a - 0.07) * 170);
    ctx.lineTo(Math.cos(a + 0.07) * 170, Math.sin(a + 0.07) * 170);
    ctx.fill();
  }
  ctx.restore();
  // Lightning under the slingshots and arrows off the flippers.
  for (const s of slings) {
    ctx.fillStyle = "rgba(255,61,110,0.35)";
    ctx.beginPath();
    ctx.moveTo(s.a[0], s.a[1]);
    ctx.lineTo(s.b[0], s.b[1]);
    ctx.lineTo(s.c[0], s.c[1]);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,220,120,0.8)";
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const t = 0.25 + k * 0.25;
      const x = s.a[0] + (s.b[0] - s.a[0]) * t + s.nx * 14;
      const y = s.a[1] + (s.b[1] - s.a[1]) * t + s.ny * 14;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s.nx * 16, y + s.ny * 16);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.5;
  for (const f of FLIPPERS) {
    const dir = f.dir < 0 ? 1 : -1;
    // Inlane and outlane edges.
    const x = f.dir < 0 ? 61 : 2 * MID - 61;
    ctx.strokeRect(Math.min(x, x - dir * 37), 770, 37, 86);
    ctx.strokeRect(Math.min(x, x + dir * 40), 746, 40, 84);
  }

  // Shot markings.
  const label = (text: string, x: number, y: number, rot: number, color: string, size = 12) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(5,6,24,0.85)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  // Orbit lane: a purple runway up the left wall.
  const lane = (x0: number, x1: number, y0: number, y1: number, color: string) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.25, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(x0, y1, x1 - x0, y0 - y1);
  };
  lane(24, 61, 520, 270, "rgba(182,140,255,0.4)");
  lane(451, 493, 520, 276, "rgba(255,180,58,0.38)");
  lane(RAMP_FLOOR.x0 + 3, RAMP_FLOOR.x1 - 3, 520, 345, "rgba(88,200,255,0.42)");
  lane(499, 536, 990, 270, "rgba(255,255,255,0.1)");
  // Chevrons up the lanes.
  const chevrons = (x: number, y0: number, y1: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    for (let y = y0; y > y1; y -= 34) {
      ctx.beginPath();
      ctx.moveTo(x - 8, y + 6);
      ctx.lineTo(x, y - 4);
      ctx.lineTo(x + 8, y + 6);
      ctx.stroke();
    }
  };
  chevrons(SPINNER.x, 380, 280, "rgba(214,190,255,0.8)");
  chevrons(DOCK.x, 440, 320, "rgba(255,214,140,0.8)");
  chevrons(517.5, 900, 300, "rgba(255,255,255,0.35)");
  label("ORBIT", 62, 590, 0, "#d9c4ff", 10);
  label("RAMP", 170, 545, 0, "#a9e2ff");
  label("DOCK", 456, 574, 0, "#ffd58a", 10);
  label("EXTRA BALL", 388, 600, 0, "#ff9a8e", 8);
  label("MULTIBALL", 400, 630, 0, "#9dffb0", 8);
  label("MISSION TARGETS", (drops[0].ax + drops[2].bx) / 2, 482, 0, "#ffb0d2", 9);
  label("KICKBACK", 41, 800, -90, "#ffe98a", 8);
  label("KICKBACK", 2 * MID - 41, 800, 90, "#ffe98a", 8);
  label("BONUS", MID, 563, 0, "#ffc09a", 9);
  label("SHOOT AGAIN", MID, 948, 0, "#9dffb0", 8);
  label("NEBULA", 96, 326, -11, "#c9ffb0", 9);
  label("LAUNCH", 517.5, 640, -90, "rgba(255,255,255,0.6)", 10);

  // Lamp housings: a dark ring under every lamp, with its letter where it has one.
  for (const l of lamps) {
    const size = l.size ?? 8;
    ctx.fillStyle = "rgba(4,4,18,0.75)";
    ctx.beginPath();
    if (l.shape === "arrow") {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(((l.rot ?? 0) * Math.PI) / 180);
      ctx.moveTo(0, -size * 1.25 - 4);
      ctx.lineTo(size * 0.9 + 4, size * 0.8 + 3);
      ctx.lineTo(-size * 0.9 - 4, size * 0.8 + 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.arc(l.x, l.y, size + 2.5, 0, 7);
      ctx.fill();
    }
    if (l.label) label(l.label, l.x, l.y + size + 11, 0, "#fff2c0", 11);
  }
  void TOP_LANES;
  // Rollover slots.
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  for (const r of rollovers) ctx.fillRect(r.x - 2.5, r.y - 11, 5, 22);

  // Darken the edges a little so the middle of the table reads brightest.
  const edge = ctx.createRadialGradient(ARCH.cx, 560, 260, ARCH.cx, 560, 640);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H + 20);
  ctx.restore();
}

/** The printed plastics that sit on top of the blocks and corners. Drawn in table coordinates. */
export function paintPlastics(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.save();
  ctx.scale(scale, scale);
  const half = (x0: number, x1: number, c0: string, c1: string, stripe: string) => {
    const g = ctx.createLinearGradient(0, 0, 0, 520);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, x1 - x0, H + 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, x1 - x0, H + 20);
    ctx.clip();
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 9;
    for (let k = -600; k < 1200; k += 30) {
      ctx.beginPath();
      ctx.moveTo(x0, k);
      ctx.lineTo(x1, k + (x1 - x0) * 0.8);
      ctx.stroke();
    }
    ctx.restore();
  };
  half(0, ARCH.cx, "#3a1f9a", "#6a3cff", "rgba(255,95,168,0.55)");
  half(ARCH.cx, W, "#8a3a08", "#ffb43a", "rgba(255,240,170,0.5)");
  // Stars and a moon on the corner plates, lettering on the blocks.
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 160; i++) {
    ctx.globalAlpha = 0.5 + rnd() * 0.5;
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * 520, rnd() * 1.6 + 0.4, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const word = (text: string, x: number, y: number, rot: number, size: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.font = `900 italic ${size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(10,6,30,0.9)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = "#fff6c8";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  word("COMET RUN", 110, 400, -90, 13);
  word("DOCK", 428, 250, 80, 24);
  word("TARGETS", 418, 400, 76, 12);
  ctx.restore();
}
