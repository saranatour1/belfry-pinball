/**
 * Draws the table on a 2D canvas, looking straight down. Everything with height (rails, posts,
 * bumpers, plastics, the ball) is drawn with its top shifted up the screen, as it looks from
 * the player's end, and the page then leans the whole canvas back in perspective.
 */
import * as T from "./table.ts";
import type { Engine, Ball } from "./engine.ts";
import { railPoint, RAIL_TOTAL } from "./engine.ts";

const M = 46; // margin at the sides for the cabinet walls
const MT = 78; // and at the top, for the back wall
export const VIEW_W = T.W + 2 * M;
export const VIEW_H = T.H + MT + 4;
/** How far up the screen a point at this height above the playfield appears: the tangent of the camera's lean. */
const LIFT = 0.7;
/** Tall things also lean away from the middle of the table, as they do to an eye above its centre line. */
const SPREAD = 0.0011;
const CX = T.W / 2;
const WALL_H = 30;
const CAB_H = 96;
/** Draw at a height above the playfield. */
function at(c: CanvasRenderingContext2D, h: number, fn: () => void) {
  c.save();
  c.translate(CX, -h * LIFT);
  c.scale(1 + h * SPREAD, 1);
  c.translate(-CX, 0);
  fn();
  c.restore();
}
const up = (x: number, y: number, h: number): [number, number] => [CX + (x - CX) * (1 + h * SPREAD), y - h * LIFT];
/** Stack a shape from the playfield up to a height, shading the sides, then draw its top. */
function extrude(c: CanvasRenderingContext2D, h: number, side: (t: number) => void, top: () => void) {
  const n = Math.max(2, Math.ceil(h * LIFT / 0.7));
  for (let i = 0; i < n; i++) at(c, (h * i) / n, () => side(i / n));
  at(c, h, top);
}
const rad = (d: number) => (d * Math.PI) / 180;
const mx = (x: number) => 2 * T.MID - x;

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Outline of the playfield floor: the arch and the side walls. */
function floorPath() {
  const p = new Path2D();
  p.moveTo(12, T.H);
  p.lineTo(12, 270);
  p.arc(T.ARCH.cx, T.ARCH.cy, T.ARCH.R, Math.PI, 0);
  p.lineTo(528, T.H);
  p.closePath();
  return p;
}

function railPath() {
  const p = new Path2D();
  for (const c of T.COLLIDERS) {
    if (c.t === "seg" && !c.tag) {
      p.moveTo(c.ax, c.ay);
      p.lineTo(c.bx, c.by);
    } else if (c.t === "arc") {
      const a0 = -rad(c.a1);
      p.moveTo(c.cx + c.R * Math.cos(a0), c.cy + c.R * Math.sin(a0));
      p.arc(c.cx, c.cy, c.R, a0, -rad(c.a0));
    }
  }
  return p;
}

function poly(pts: number[][]) {
  const p = new Path2D();
  pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])));
  p.closePath();
  return p;
}
const inset = (pts: number[][], d: number) => {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => {
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [x - ((x - cx) / l) * d, y - ((y - cy) / l) * d];
  });
};

const { leftIsland, sideBlockL, sideBlockR } = T.SOLIDS;

/** A raised plastic: a dark skirt down to the playfield and a coloured, trimmed top. */
function plastic(c: CanvasRenderingContext2D, pts: number[][], h: number, top: string | CanvasGradient, trim: string) {
  const p = poly(pts);
  c.save();
  c.translate(h * 0.3, h * 0.42);
  c.fillStyle = "rgba(0,0,0,0.42)";
  c.fill(p);
  c.restore();
  extrude(c, h, (t) => {
    const v = Math.round(18 + 44 * t);
    c.fillStyle = t > 0.86 ? "#e9e2c8" : `rgb(${v},${Math.round(v * 0.85)},${Math.round(v * 1.25)})`;
    c.fill(p);
  }, () => {
  c.fillStyle = top;
  c.fill(p);
  c.lineJoin = "round";
  c.strokeStyle = "rgba(255,255,255,0.35)";
  c.lineWidth = 1.2;
  c.stroke(p);
  c.strokeStyle = trim;
  c.lineWidth = 2.2;
  c.stroke(poly(inset(pts, 7)));
  });
}

function post(c: CanvasRenderingContext2D, x: number, y: number, r: number, rubber = "#b3202a") {
  c.fillStyle = "rgba(0,0,0,0.45)";
  c.beginPath();
  c.ellipse(x + 7, y + 9, r + 2, r, 0.6, 0, 7);
  c.fill();
  extrude(c, 28, (t) => {
    const ring = t > 0.3 && t < 0.72;
    const v = Math.round(90 + 90 * t);
    c.fillStyle = ring ? (t > 0.62 ? "#e4525c" : rubber) : `rgb(${v},${v + 4},${v + 14})`;
    c.beginPath();
    c.arc(x, y, ring ? r : r * 0.62, 0, 7);
    c.fill();
  }, () => {
    const g = c.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, r * 0.7);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.5, "#b9bfcc");
    g.addColorStop(1, "#5a6070");
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r * 0.62, 0, 7);
    c.fill();
  });
}

function lampShape(c: CanvasRenderingContext2D, l: T.Lamp) {
  const s = l.size ?? (l.shape === "arrow" ? 13 : l.shape === "tri" ? 8 : 10);
  c.beginPath();
  if (l.shape === "dot" || l.shape === "big") c.arc(0, 0, s, 0, 7);
  else if (l.shape === "bar") c.roundRect(-6, -13, 12, 26, 5);
  else {
    c.rotate(rad(l.rot ?? 0));
    if (l.shape === "tri") {
      c.moveTo(0, -s);
      c.lineTo(s * 0.9, s * 0.7);
      c.lineTo(-s * 0.9, s * 0.7);
    } else {
      c.moveTo(0, -s * 1.25);
      c.lineTo(s, 0);
      c.lineTo(s * 0.45, 0);
      c.lineTo(s * 0.45, s * 1.1);
      c.lineTo(-s * 0.45, s * 1.1);
      c.lineTo(-s * 0.45, 0);
      c.lineTo(-s, 0);
    }
    c.closePath();
  }
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, rot = 0, spacing = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(rad(rot));
  c.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  (c as unknown as { letterSpacing: string }).letterSpacing = spacing + "px";
  c.fillStyle = color;
  c.fillText(text, 0, 0);
  c.restore();
}

export class TableView {
  private c: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private over: HTMLCanvasElement;
  private scale = 1;
  reducedMotion = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext("2d")!;
    this.base = document.createElement("canvas");
    this.over = document.createElement("canvas");
    this.resize(1.5);
  }

  /** Pixels per table unit. */
  resize(scale: number) {
    scale = Math.max(0.5, Math.min(3, scale));
    if (Math.abs(scale - this.scale) < 0.01 && this.base.width > 0 && this.canvas.width === this.base.width) return;
    this.scale = scale;
    for (const cv of [this.canvas, this.base, this.over]) {
      cv.width = Math.round(VIEW_W * scale);
      cv.height = Math.round(VIEW_H * scale);
    }
    this.paintBase();
    this.paintOver();
  }

  private begin(cv: HTMLCanvasElement) {
    const c = cv.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(this.scale, 0, 0, this.scale, M * this.scale, MT * this.scale);
    return c;
  }

  // ---- the painted table, drawn once --------------------------------------------------------------

  private paintBase() {
    const c = this.begin(this.base);
    const floor = floorPath();
    // Cabinet: a steel frame around a dark timber top.
    const frame = c.createLinearGradient(-M, 0, T.W + M, 0);
    frame.addColorStop(0, "#5d6270");
    frame.addColorStop(0.5, "#9da3b2");
    frame.addColorStop(1, "#4b505c");
    void frame;
    // The floor of the cabinet outside the arch: dark timber.
    c.fillStyle = "#2a150d";
    c.fillRect(0, 0, T.W, T.H + 10);

    // The playfield.
    c.save();
    c.clip(floor);
    const g = c.createRadialGradient(T.MID, 700, 40, T.MID, 560, 640);
    g.addColorStop(0, "#27357a");
    g.addColorStop(0.35, "#18214f");
    g.addColorStop(0.75, "#0d1230");
    g.addColorStop(1, "#070917");
    c.fillStyle = g;
    c.fillRect(0, 0, T.W, T.H);
    this.flagstones(c);
    this.painting(c);
    // Shooter lane: bare timber.
    const lane = c.createLinearGradient(492, 0, 528, 0);
    lane.addColorStop(0, "#6b3a1c");
    lane.addColorStop(0.5, "#9a5a2c");
    lane.addColorStop(1, "#5c3018");
    c.fillStyle = lane;
    c.fillRect(492, 300, 36, T.H);
    c.fillStyle = "rgba(255,220,150,0.5)";
    for (let y = 420; y < 960; y += 60) {
      c.beginPath();
      c.moveTo(510, y - 9);
      c.lineTo(518, y + 5);
      c.lineTo(502, y + 5);
      c.fill();
    }
    // The dungeon hole and the outlane troughs.
    const S = T.SAUCER;
    const hole = c.createRadialGradient(S.x, S.y + 2, 2, S.x, S.y, 13);
    hole.addColorStop(0, "#000");
    hole.addColorStop(0.8, "#06040a");
    hole.addColorStop(1, "#5d5870");
    c.fillStyle = hole;
    c.beginPath();
    c.arc(S.x, S.y, 13, 0, 7);
    c.fill();
    c.restore();

    // Unlit lamps: dark jewels set into the playfield.
    T.LAMPS.forEach((l) => {
      if (l.id.startsWith("bumper")) return;
      c.save();
      c.translate(l.x, l.y);
      lampShape(c, l);
      c.fillStyle = l.color;
      c.fill();
      c.fillStyle = "rgba(4,5,14,0.66)";
      c.fill();
      c.strokeStyle = "rgba(0,0,0,0.8)";
      c.lineWidth = 1.6;
      c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.14)";
      c.lineWidth = 0.6;
      c.stroke();
      c.restore();
    });

    // Aprons at the bottom corners.
    const apron = c.createLinearGradient(0, 960, 0, T.H);
    apron.addColorStop(0, "#2a2d3a");
    apron.addColorStop(1, "#0d0e14");
    for (const f of [(x: number) => x, mx]) {
      const pts = [[f(12), 975], [f(150), 1036], [f(150), T.H + 10], [f(12), T.H + 10]];
      c.fillStyle = apron;
      c.fill(poly(pts));
      c.strokeStyle = "#c9a03c";
      c.lineWidth = 1.5;
      c.stroke(poly(inset(pts, 6)));
    }

    // Raised plastics.
    const crimson = c.createLinearGradient(0, 60, 200, 560);
    crimson.addColorStop(0, "#7c1626");
    crimson.addColorStop(0.5, "#b3202a");
    crimson.addColorStop(1, "#5c0f22");
    plastic(c, leftIsland, 30, crimson, "#f0c14b");
    plastic(c, sideBlockL, 30, "#2b1d52", "#f0c14b");
    plastic(c, sideBlockR, 30, "#2b1d52", "#f0c14b");
    at(c, 30, () => this.heraldry(c, 0));

    // Rails: shadow, steel sides, bright top.
    const rails = railPath();
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    c.save();
    c.translate(9, 13);
    c.strokeStyle = "rgba(0,0,0,0.42)";
    c.lineWidth = 9;
    c.stroke(rails);
    c.restore();
    extrude(c, WALL_H, (t) => {
      // A steel band: dark at the foot, a bright reflection two thirds up.
      const v = Math.round(50 + 150 * Math.exp(-((t - 0.62) ** 2) / 0.03) + 40 * t);
      c.strokeStyle = `rgb(${v},${v + 4},${Math.min(255, v + 16)})`;
      c.lineWidth = 6.4;
      c.stroke(rails);
    }, () => {
      c.strokeStyle = "#eef1f7";
      c.lineWidth = 6.4;
      c.stroke(rails);
      c.strokeStyle = "#8b91a1";
      c.lineWidth = 3.4;
      c.stroke(rails);
      c.strokeStyle = "#ffffff";
      c.lineWidth = 1.1;
      c.translate(-0.7, -0.9);
      c.stroke(rails);
    });
    c.restore();
    this.cabinet(c);

    for (const col of T.COLLIDERS) if (col.t === "circ" && !col.tag) post(c, col.x, col.y, col.r);
  }

  /** The cabinet's inner walls, standing well above the playfield, and the steel trim on top of them. */
  private cabinet(c: CanvasRenderingContext2D) {
    const wall = new Path2D();
    wall.moveTo(4, T.H + 10);
    wall.lineTo(4, 270);
    wall.arc(T.ARCH.cx, T.ARCH.cy, T.ARCH.R + 8, Math.PI, 0);
    wall.lineTo(536, T.H + 10);
    c.save();
    c.lineJoin = "round";
    extrude(c, CAB_H, (t) => {
      const v = 0.45 + 0.55 * t;
      c.strokeStyle = `rgb(${Math.round(96 * v)},${Math.round(50 * v)},${Math.round(26 * v)})`;
      c.lineWidth = 10;
      c.stroke(wall);
    }, () => {
      c.strokeStyle = "#2b2e38";
      c.lineWidth = 15;
      c.stroke(wall);
      c.strokeStyle = "#a9afbd";
      c.lineWidth = 11;
      c.stroke(wall);
      c.strokeStyle = "#f4f6fa";
      c.lineWidth = 2;
      c.translate(-2.5, -2.5);
      c.stroke(wall);
    });
    c.restore();
  }

  /** Faint flagstone joints, so the dark field is not flat. */
  private flagstones(c: CanvasRenderingContext2D) {
    const r = rng(42);
    c.strokeStyle = "rgba(120,150,255,0.10)";
    c.lineWidth = 1;
    const step = 58;
    for (let y = 0; y < T.H; y += step) {
      for (let x = 0; x < T.W; x += step) {
        const ox = x + r() * 30;
        const oy = y + r() * 30;
        c.beginPath();
        c.moveTo(ox, oy);
        c.lineTo(ox + step * (0.6 + r() * 0.6), oy + r() * 20 - 10);
        c.moveTo(ox, oy);
        c.lineTo(ox + r() * 20 - 10, oy + step * (0.6 + r() * 0.6));
        c.stroke();
      }
    }
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},${0.03 + r() * 0.05})`;
      c.fillRect(r() * T.W, r() * T.H, 1.4, 1.4);
    }
  }

  /** The art printed on the playfield. */
  private painting(c: CanvasRenderingContext2D) {
    // Sunburst between the flippers.
    c.save();
    c.translate(T.MID, 1030);
    for (let i = 0; i < 17; i++) {
      const a = -Math.PI + ((i + 0.5) / 17) * Math.PI;
      const long = i % 2 === 0;
      const len = long ? 230 : 150;
      const w = 0.085;
      const g = c.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      g.addColorStop(0, long ? "#ffd75e" : "#ff7a3c");
      g.addColorStop(0.6, long ? "#e0672a" : "#b3202a");
      g.addColorStop(1, "rgba(120,20,60,0.25)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(Math.cos(a - w) * 22, Math.sin(a - w) * 22);
      c.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      c.lineTo(Math.cos(a + w) * 22, Math.sin(a + w) * 22);
      c.fill();
    }
    c.restore();

    // The round table: a glowing dish with a gold rim.
    const R = T.RING;
    const dish = c.createRadialGradient(R.x, R.y, 4, R.x, R.y, R.r + 22);
    dish.addColorStop(0, "#7fe9ff");
    dish.addColorStop(0.3, "#2386c9");
    dish.addColorStop(0.75, "#102a66");
    dish.addColorStop(1, "#070b22");
    c.fillStyle = dish;
    c.beginPath();
    c.arc(R.x, R.y, R.r + 22, 0, 7);
    c.fill();
    c.strokeStyle = "#f0c14b";
    c.lineWidth = 2.5;
    c.stroke();
    c.strokeStyle = "rgba(240,193,75,0.5)";
    c.lineWidth = 1;
    c.beginPath();
    c.arc(R.x, R.y, R.r - 16, 0, 7);
    c.stroke();
    for (let i = 0; i < R.n; i++) {
      const a = ((i + 0.5) / R.n) * Math.PI * 2;
      c.beginPath();
      c.moveTo(R.x + Math.cos(a) * (R.r - 16), R.y + Math.sin(a) * (R.r - 16));
      c.lineTo(R.x + Math.cos(a) * (R.r + 22), R.y + Math.sin(a) * (R.r + 22));
      c.stroke();
    }

    // A keep behind the bumpers.
    c.save();
    c.fillStyle = "#1b1846";
    c.strokeStyle = "rgba(170,160,255,0.55)";
    c.lineWidth = 1.4;
    const keep = new Path2D();
    const battlements = (x0: number, x1: number, y: number, n: number) => {
      const w = (x1 - x0) / (2 * n - 1);
      for (let i = 0; i < 2 * n - 1; i++) {
        const up = i % 2 === 0;
        keep.lineTo(x0 + i * w, up ? y : y + 10);
        keep.lineTo(x0 + (i + 1) * w, up ? y : y + 10);
      }
    };
    keep.moveTo(150, 430);
    keep.lineTo(150, 250);
    battlements(150, 206, 240, 3);
    keep.lineTo(206, 300);
    battlements(206, 334, 205, 5);
    keep.lineTo(334, 250);
    battlements(334, 390, 240, 3);
    keep.lineTo(390, 430);
    keep.closePath();
    c.fill(keep);
    c.stroke(keep);
    c.fillStyle = "#ffcf5a";
    for (const [x, y] of [[172, 290], [368, 290], [240, 250], [300, 250], [172, 350], [368, 350]]) {
      c.beginPath();
      c.roundRect(x - 5, y - 10, 10, 20, [5, 5, 0, 0]);
      c.fill();
    }
    c.fillStyle = "#0a0822";
    c.beginPath();
    c.roundRect(248, 372, 44, 58, [22, 22, 0, 0]);
    c.fill();
    c.restore();

    // Shot lanes painted on the floor.
    const strip = (pts: number[][], color: string) => {
      c.fillStyle = color;
      c.fill(poly(pts));
    };
    strip([[14, 270], [52, 270], [52, 430], [108, 556], [78, 596], [14, 430]], "rgba(60,200,120,0.16)");
    strip([[296, 556], [340, 566], [322, 660], [288, 652]], "rgba(77,184,255,0.18)");
    strip([[436, 392], [470, 400], [416, 560], [380, 548]], "rgba(196,123,255,0.16)");
    label(c, "ORBIT", 140, 668, 12, "#7df0a8", -32, 3);
    label(c, "QUESTS", 206, 596, 11, "#ff8f84", -22, 3);
    label(c, "RAMP", 332, 664, 12, "#8fd2ff", 12, 3);
    label(c, "DUNGEON", 388, 566, 11, "#dcb0ff", 20, 2);
    label(c, "BANNERS", 186, 388, 10, "#ffd27a", -47, 2);
    label(c, "THE ROUND TABLE", T.RING.x, T.RING.y + T.RING.r + 34, 9, "#f0c14b", 0, 3);
    label(c, "BONUS", T.MID, 646, 9, "#fff3d6", 0, 4);
  }

  /** Shields and trim on top of the plastics. */
  private heraldry(c: CanvasRenderingContext2D, lift: number) {
    const shield = (x: number, y: number, s: number, a: string, b: string) => {
      c.save();
      c.translate(x, y - lift);
      c.beginPath();
      c.moveTo(-s, -s);
      c.lineTo(s, -s);
      c.lineTo(s, s * 0.2);
      c.quadraticCurveTo(s, s * 1.1, 0, s * 1.5);
      c.quadraticCurveTo(-s, s * 1.1, -s, s * 0.2);
      c.closePath();
      c.fillStyle = a;
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = b;
      c.fillRect(-s * 0.28, -s, s * 0.56, s * 3);
      c.fillRect(-s, -s * 0.35, s * 2, s * 0.56);
      c.restore();
      c.strokeStyle = "#f0c14b";
      c.lineWidth = 1.6;
      c.stroke();
      c.restore();
    };
    shield(92, 196, 17, "#1c2a78", "#f0c14b");
    shield(96, 450, 12, "#0f6b4b", "#fff3d6");
    shield(40, 660, 11, "#b3202a", "#f0c14b");
    shield(mx(40), 660, 11, "#b3202a", "#f0c14b");
    label(c, "KEEP", 132, 262 - lift, 13, "#f0c14b", -47, 4);
  }

  /** Things that sit above the ball: the ramp and its wire. */
  private paintOver() {
    const c = this.begin(this.over);
    const height = (s: number) => (s < 0 ? 0 : s < T.RAMP.climb ? (s / T.RAMP.climb) * 50 : 50 - ((s - T.RAMP.climb) / (RAIL_TOTAL - T.RAMP.climb)) * 22);
    const flat: [number, number, number][] = [];
    for (let s = -52; s <= RAIL_TOTAL; s += 4) {
      if (s < 0) {
        const [x0, y0, ux, uy] = railPoint(0);
        flat.push([x0 + ux * s, y0 + uy * s, s]);
      } else flat.push([...railPoint(s).slice(0, 2), s] as [number, number, number]);
    }
    /** The track offset sideways by d, lifted by its height plus dh. */
    const side = (d: number, from: number, to: number, dh = 0, ground = false) => {
      const p = new Path2D();
      let first = true;
      for (let i = 0; i < flat.length; i++) {
        if (flat[i][2] < from || flat[i][2] > to) continue;
        const a = flat[Math.max(0, i - 1)];
        const b = flat[Math.min(flat.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const [x, y] = up(flat[i][0] - ((b[1] - a[1]) / l) * d, flat[i][1] + ((b[0] - a[0]) / l) * d, ground ? 0 : height(flat[i][2]) + dh);
        if (first) p.moveTo(x, y);
        else p.lineTo(x, y);
        first = false;
      }
      return p;
    };
    c.lineCap = "round";
    c.lineJoin = "round";
    // Shadow of the whole track on the playfield.
    c.save();
    c.translate(14, 20);
    c.strokeStyle = "rgba(0,0,0,0.3)";
    c.lineWidth = 22;
    c.stroke(side(0, -52, RAIL_TOTAL, 0, true));
    c.restore();
    const bend = T.RAMP.climb + 130;
    // Posts holding the wire up.
    for (const s of [bend + 40, bend + 150, bend + 260]) {
      const [x, y] = railPoint(s);
      const [tx, ty] = up(x, y, height(s));
      c.strokeStyle = "#5c6270";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(tx, ty);
      c.stroke();
    }
    // The moulded part: a see-through blue channel with walls.
    c.lineCap = "butt";
    c.strokeStyle = "rgba(60,150,255,0.30)";
    c.lineWidth = 36;
    c.stroke(side(0, -52, bend));
    c.lineCap = "round";
    for (const d of [-19, 19]) {
      for (let k = 0; k <= 12; k += 1.5) {
        c.strokeStyle = `rgba(${30 + k * 8},${90 + k * 10},${200 + k * 4},0.5)`;
        c.lineWidth = 3;
        c.stroke(side(d, -52, bend, k));
      }
      c.strokeStyle = "#d6f0ff";
      c.lineWidth = 1.6;
      c.stroke(side(d, -52, bend, 13));
    }
    // Then two steel wires down to the inlane, with hoops.
    for (const d of [-9, 9]) {
      c.strokeStyle = "#2c303c";
      c.lineWidth = 4.6;
      c.stroke(side(d, bend - 6, RAIL_TOTAL));
      c.strokeStyle = "#f0f2f7";
      c.lineWidth = 2;
      c.stroke(side(d, bend - 6, RAIL_TOTAL, 0.8));
    }
    for (let s = bend + 20; s < RAIL_TOTAL; s += 56) {
      const [x, y] = railPoint(s);
      const [tx, ty] = up(x, y, height(s) + 6);
      c.strokeStyle = "#aeb4c2";
      c.lineWidth = 2.2;
      c.beginPath();
      c.ellipse(tx, ty, 13, 10, 0, Math.PI, 0);
      c.stroke();
    }
  }

  // ---- every frame ----------------------------------------------------------------------------------

  draw(e: Engine) {
    const c = this.c;
    const k = this.scale;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.base, 0, 0);
    const sx = e.shake > 0 && !this.reducedMotion ? Math.sin(e.shake * 80) * 3 * (e.shakeDir || 0.4) : 0;
    const sy = e.shake > 0 && !this.reducedMotion ? -Math.abs(Math.sin(e.shake * 60)) * 2 : 0;
    c.setTransform(k, 0, 0, k, (M + sx) * k, (MT + sy) * k);

    // Lamps.
    T.LAMPS.forEach((l, i) => {
      if (l.id.startsWith("bumper")) return;
      const b = e.lamp(l, i);
      if (b <= 0.06) return;
      c.save();
      c.translate(l.x, l.y);
      c.save();
      lampShape(c, l);
      c.globalAlpha = Math.min(1, b);
      c.fillStyle = l.color;
      c.fill();
      const s = l.size ?? 10;
      const core = c.createRadialGradient(0, 0, 0, 0, 0, s);
      core.addColorStop(0, "rgba(255,255,255,0.9)");
      core.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = core;
      c.fill();
      c.restore();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 0.5 * b;
      const glow = c.createRadialGradient(0, 0, 0, 0, 0, s * 2.8);
      glow.addColorStop(0, l.color);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = glow;
      c.fillRect(-s * 3, -s * 3, s * 6, s * 6);
      c.restore();
    });
    // Lamp lettering stays readable lit or not.
    for (const l of T.LAMPS) {
      if (!l.label) continue;
      const small = l.label.length > 2;
      const words = l.label.split(" ");
      words.forEach((w, i) => label(c, w, l.x, l.y + (i - (words.length - 1) / 2) * 6.5 + 0.5, small ? 5.6 : 12, "rgba(10,8,20,0.9)", 0, small ? 0.3 : 0));
    }

    this.targets(c, e);
    this.spinner(c, e);
    this.slings(c, e);
    this.plunger(c, e);
    for (const f of e.flippers) this.flipper(c, f);
    for (const b of e.balls) if (b.mode !== "rail") this.ball(c, b, 0);
    T.BUMPERS.forEach((b, i) => this.bumper(c, b.x, b.y, e.bumperFlash[i] > 0, e.lamp({ id: "bumper" + i, x: b.x, y: b.y, shape: "dot", color: "" }, i)));
    c.setTransform(1, 0, 0, 1, sx * k, sy * k);
    c.drawImage(this.over, 0, 0);
    c.setTransform(k, 0, 0, k, (M + sx) * k, (MT + sy) * k);
    for (const b of e.balls) {
      if (b.mode !== "rail") continue;
      const h = b.s < T.RAMP.climb ? (b.s / T.RAMP.climb) * 50 : 50 - ((b.s - T.RAMP.climb) / (RAIL_TOTAL - T.RAMP.climb)) * 22;
      this.ball(c, b, h);
    }
    if (e.cupFlash > 0) {
      c.globalCompositeOperation = "lighter";
      const g = c.createRadialGradient(T.SAUCER.x, T.SAUCER.y, 0, T.SAUCER.x, T.SAUCER.y, 46);
      g.addColorStop(0, "rgba(220,170,255,0.9)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(T.SAUCER.x - 50, T.SAUCER.y - 50, 100, 100);
      c.globalCompositeOperation = "source-over";
    }
  }

  private ball(c: CanvasRenderingContext2D, b: Ball, h: number) {
    const R = T.BALL_R;
    const [x, y] = up(b.x, b.y, R + h);
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.beginPath();
    c.ellipse(b.x + 5 + h * 0.3, b.y + 6 + h * 0.42, R * 1.05, R * 0.85, 0.5, 0, 7);
    c.fill();
    b = { ...b, x };
    const g = c.createRadialGradient(b.x - 4, y - 5, 1, b.x, y, R);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.18, "#e4e8f0");
    g.addColorStop(0.55, "#8a90a0");
    g.addColorStop(0.85, "#343846");
    g.addColorStop(1, "#14161e");
    c.fillStyle = g;
    c.beginPath();
    c.arc(b.x, y, R, 0, 7);
    c.fill();
    // A warm glint from the playfield lights, low on the ball.
    c.strokeStyle = "rgba(255,190,110,0.5)";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(b.x, y, R - 2.4, 0.35 * Math.PI, 0.8 * Math.PI);
    c.stroke();
  }

  private bumper(c: CanvasRenderingContext2D, x: number, y: number, hit: boolean, lit: number) {
    c.fillStyle = "rgba(0,0,0,0.5)";
    c.beginPath();
    c.ellipse(x + 14, y + 18, 30, 24, 0.5, 0, 7);
    c.fill();
    // Skirt ring on the playfield.
    c.fillStyle = "#c8ccd6";
    c.beginPath();
    c.arc(x, y, 24, 0, 7);
    c.fill();
    c.fillStyle = "#23252e";
    c.beginPath();
    c.arc(x, y, 21, 0, 7);
    c.fill();
    if (lit > 0.3) {
      c.save();
      c.globalCompositeOperation = "lighter";
      const glow = c.createRadialGradient(x, y, 4, x, y, 58);
      glow.addColorStop(0, `rgba(255,200,110,${0.6 * lit})`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = glow;
      c.fillRect(x - 60, y - 60, 120, 120);
      c.restore();
    }
    // The body: a cream drum with a red band, shaded round.
    extrude(c, hit ? 30 : 34, (t) => {
      const band = t > 0.25 && t < 0.5;
      const g = c.createLinearGradient(x - 17, 0, x + 17, 0);
      const base = band ? [200, 40, 48] : [236, 226, 190];
      const sh = (m: number) => `rgb(${base.map((v) => Math.round(v * m)).join(",")})`;
      g.addColorStop(0, sh(0.5));
      g.addColorStop(0.35, sh(1.05));
      g.addColorStop(1, sh(0.42));
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, t < 0.12 ? 19 : 16.5, 0, 7);
      c.fill();
    }, () => {});
    // The cap: a thick disc with a crimson sun and a jewel.
    const capH = hit ? 34 : 38;
    for (let k = 0; k < 6; k += 0.8) {
      at(c, capH + k, () => {
        c.fillStyle = k < 4.5 ? "#9a9070" : "#f1e9cc";
        c.beginPath();
        c.arc(x, y, 27, 0, 7);
        c.fill();
      });
    }
    at(c, capH + 6, () => {
      const cap = c.createRadialGradient(x - 9, y - 10, 2, x, y, 28);
      cap.addColorStop(0, "#fffdf2");
      cap.addColorStop(0.7, "#ece2bd");
      cap.addColorStop(1, "#b9ad85");
      c.fillStyle = cap;
      c.beginPath();
      c.arc(x, y, 27, 0, 7);
      c.fill();
      c.fillStyle = "#b3202a";
      c.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? 24 : 11.5;
        c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      c.fill();
      c.fillStyle = "#f1e9cc";
      c.beginPath();
      c.arc(x, y, 12, 0, 7);
      c.fill();
      const on = hit || lit > 0.6;
      const jewel = c.createRadialGradient(x - 3, y - 3, 0.5, x, y, 9.5);
      jewel.addColorStop(0, "#ffffff");
      jewel.addColorStop(0.3, on ? "#ffe28a" : "#ffb02e");
      jewel.addColorStop(1, on ? "#ff8a1e" : "#8a4a08");
      c.fillStyle = jewel;
      c.beginPath();
      c.arc(x, y, 9, 0, 7);
      c.fill();
    });
  }

  private flipper(c: CanvasRenderingContext2D, f: { x: number; y: number; side: number; a: number }) {
    const F = T.FLIPPER;
    const shape = (grow: number) => {
      const p = new Path2D();
      const a = Math.asin((F.rBase - F.rTip) / F.len);
      p.arc(0, 0, F.rBase + grow, Math.PI / 2 - a, -Math.PI / 2 + a);
      p.arc(F.len, 0, F.rTip + grow, -Math.PI / 2 + a, Math.PI / 2 - a);
      p.closePath();
      return p;
    };
    const place = () => {
      c.translate(f.x, f.y);
      c.scale(f.side, 1);
      c.rotate(f.a);
    };
    c.save();
    c.translate(7, 10);
    place();
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.fill(shape(1));
    c.restore();
    extrude(c, 16, (t) => {
      place();
      // Red rubber round a cream bat.
      c.fillStyle = t > 0.2 && t < 0.8 ? (t > 0.6 ? "#e8404a" : "#a0141e") : "#b5ab84";
      c.fill(shape(t > 0.2 && t < 0.8 ? 0 : -1.5));
    }, () => {
      place();
      c.fillStyle = "#d4242e";
      c.fill(shape(0));
      const g = c.createLinearGradient(0, -8, 0, 8);
      g.addColorStop(0, "#fffbe8");
      g.addColorStop(1, "#d8cfa6");
      c.fillStyle = g;
      c.fill(shape(-2.6));
      c.fillStyle = "#b3202a";
      c.beginPath();
      c.moveTo(14, -2.4);
      c.lineTo(F.len - 8, -1.2);
      c.lineTo(F.len - 8, 1.2);
      c.lineTo(14, 2.4);
      c.fill();
      const bolt = c.createRadialGradient(-1, -1, 0.5, 0, 0, 4.5);
      bolt.addColorStop(0, "#fff");
      bolt.addColorStop(1, "#6a7080");
      c.fillStyle = bolt;
      c.beginPath();
      c.arc(0, 0, 4.2, 0, 7);
      c.fill();
    });
  }

  private targets(c: CanvasRenderingContext2D, e: Engine) {
    const block = (t: { ax: number; ay: number; bx: number; by: number }, h: number, face: string, top: string) => {
      c.lineCap = "butt";
      c.strokeStyle = "rgba(0,0,0,0.4)";
      c.lineWidth = 8;
      c.beginPath();
      c.moveTo(t.ax + h * 0.3, t.ay + h * 0.4);
      c.lineTo(t.bx + h * 0.3, t.by + h * 0.4);
      c.stroke();
      const line = () => {
        c.beginPath();
        c.moveTo(t.ax, t.ay);
        c.lineTo(t.bx, t.by);
        c.stroke();
      };
      extrude(c, h, () => {
        c.strokeStyle = face;
        c.lineWidth = 7;
        line();
      }, () => {
        c.strokeStyle = top;
        c.lineWidth = 7;
        line();
      });
    };
    T.DROPS.forEach((t, i) => {
      if (e.drops[i]) block(t, 26, "#b9bcc8", "#ffffff");
      else block(t, 1.5, "#30323c", "#454856");
    });
    T.BANNERS.forEach((t, i) => block(t, 22, e.banners[i] ? "#ffb02e" : "#a36a12", e.banners[i] ? "#fff0b8" : "#e0a030"));
  }

  private spinner(c: CanvasRenderingContext2D, e: Engine) {
    const s = T.SPINNER;
    const h = Math.cos(e.spinAngle) * 10;
    at(c, 18, () => {
      c.strokeStyle = "#cfd3dc";
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(s.x - s.half, s.y);
      c.lineTo(s.x + s.half, s.y);
      c.stroke();
      c.fillStyle = h >= 0 ? "#2fae62" : "#f0c14b";
      c.strokeStyle = "#0b3d22";
      c.lineWidth = 1;
      c.beginPath();
      c.rect(s.x - s.half + 3, s.y - Math.abs(h), s.half * 2 - 6, Math.abs(h) * 2 + 1.5);
      c.fill();
      c.stroke();
    });
  }

  private slings(c: CanvasRenderingContext2D, e: Engine) {
    T.SLINGS.forEach((s, i) => {
      const hit = e.slingFlash[i] > 0;
      // The rubber band round the three posts, bowing out when it fires.
      const nx = i === 0 ? 1 : -1;
      const bow = hit ? 9 : 0;
      const midx = (s.a[0] + s.c[0]) / 2 + nx * bow;
      const midy = (s.a[1] + s.c[1]) / 2 - bow * 0.5;
      const band = () => {
        c.beginPath();
        c.moveTo(s.a[0], s.a[1]);
        c.quadraticCurveTo(midx, midy, s.c[0], s.c[1]);
        c.lineTo(s.b[0], s.b[1]);
        c.closePath();
        c.stroke();
      };
      c.lineCap = "round";
      c.lineJoin = "round";
      for (let h = 10; h <= 16; h += 1.2) {
        at(c, h, () => {
          c.strokeStyle = h > 14.5 ? "#ffffff" : "#cfc9b4";
          c.lineWidth = 4.5;
          band();
        });
      }
      const g = c.createLinearGradient(s.a[0], s.a[1], s.c[0], s.c[1]);
      g.addColorStop(0, hit ? "#ff5a4a" : "#8c1622");
      g.addColorStop(1, hit ? "#ffb02e" : "#4a0d1c");
      // The plastic floats above the band on its posts.
      const pts = inset([s.a, s.b, s.c], 2);
      const p = poly(pts);
      for (let h = 30; h <= 34; h += 0.8) {
        at(c, h, () => {
          c.fillStyle = h < 33.5 ? "#e9e2c8" : g;
          c.fill(p);
        });
      }
      at(c, 34, () => {
        c.fillStyle = g;
        c.fill(p);
        c.strokeStyle = "rgba(255,255,255,0.4)";
        c.lineWidth = 1;
        c.stroke(p);
        c.strokeStyle = "#f0c14b";
        c.lineWidth = 2;
        c.stroke(poly(inset(pts, 8)));
        for (const q of inset(pts, 7)) {
          const bolt = c.createRadialGradient(q[0] - 1, q[1] - 1, 0.3, q[0], q[1], 3.4);
          bolt.addColorStop(0, "#fff");
          bolt.addColorStop(1, "#6a7080");
          c.fillStyle = bolt;
          c.beginPath();
          c.arc(q[0], q[1], 3, 0, 7);
          c.fill();
        }
      });
    });
  }

  private plunger(c: CanvasRenderingContext2D, e: Engine) {
    const y = T.PLUNGER_Y + e.plunger * 34;
    c.strokeStyle = "#9aa0ae";
    c.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const yy = y + 8 + i * ((T.H - y - 8) / 7);
      c.beginPath();
      c.ellipse(T.LANE_X, yy - 6, 8, 3.4, 0, 0, 7);
      c.stroke();
    }
    extrude(c, 14, (t) => {
      const g = c.createLinearGradient(T.LANE_X - 9, 0, T.LANE_X + 9, 0);
      g.addColorStop(0, "#5c6070");
      g.addColorStop(0.4, t > 0.8 ? "#ffffff" : "#c9ccd6");
      g.addColorStop(1, "#4a4e5c");
      c.fillStyle = g;
      c.beginPath();
      c.roundRect(T.LANE_X - 9, y - 4, 18, 10, 3);
      c.fill();
    }, () => {});
  }
}
