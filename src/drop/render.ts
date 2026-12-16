/**
 * Draws the drop game on one 2D canvas: the square playfield on the left, and on the right a
 * square score panel above a square launch panel. Everything is drawn in a fixed logical space
 * of W x H and scaled to fit.
 */
import { BALL_R, BALLS_PER_GAME, FIELD, GUIDE_L, GUIDE_R, RAIL_Y, type Block, type Bumper, type Game, type Rope, type Vec } from "./engine.ts";

export const W = 1104;
export const H = 744;
const M = 24;
export const FIELD_BOX = { x: M, y: M, size: H - 2 * M };
const K = FIELD_BOX.size / FIELD;
const SIDE_X = FIELD_BOX.x + FIELD_BOX.size + M;
const SIDE = W - SIDE_X - M;
export const SCORE_BOX = { x: SIDE_X, y: M, size: SIDE };
export const LAUNCH_BOX = { x: SIDE_X, y: H - M - SIDE, size: SIDE };

const PAD = 24;
/** Hit regions in the launch panel, in logical units. */
export const UI = {
  aimTrack: { x: LAUNCH_BOX.x + PAD, y: LAUNCH_BOX.y + 96, w: SIDE - 2 * PAD },
  powerTrack: { x: LAUNCH_BOX.x + PAD, y: LAUNCH_BOX.y + 168, w: SIDE - 2 * PAD },
  button: { x: LAUNCH_BOX.x + PAD, y: LAUNCH_BOX.y + 206, w: SIDE - 2 * PAD, h: 56 },
};

const C = {
  bg: "#0b0b0c",
  panel: "#141415",
  grid: "#1a1a1c",
  line: "#8d8d92",
  dim: "#3c3c40",
  mid: "#5f5f64",
  text: "#f4f4f2",
  soft: "#9a9a9e",
  yellow: "#f2c200",
  yellowDim: "#6b5a12",
  block: "#26262a",
  steel: "#1c1c1f",
};
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const fmt = new Intl.NumberFormat();

/** A frame drawn as a split stroke: sides that stop short of the corners, offset corner brackets, and a dashed inner line. */
function splitFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  o: { line?: string; corner?: string; inner?: string | null; gap?: number } = {},
) {
  const gap = o.gap ?? 14;
  ctx.save();
  ctx.lineCap = "butt";
  ctx.strokeStyle = o.line ?? C.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + gap, y); ctx.lineTo(x + w - gap, y);
  ctx.moveTo(x + w, y + gap); ctx.lineTo(x + w, y + h - gap);
  ctx.moveTo(x + w - gap, y + h); ctx.lineTo(x + gap, y + h);
  ctx.moveTo(x, y + h - gap); ctx.lineTo(x, y + gap);
  ctx.stroke();

  const off = 5;
  const arm = 12;
  ctx.strokeStyle = o.corner ?? C.text;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [cx, cy, sx, sy] of [
    [x - off, y - off, 1, 1],
    [x + w + off, y - off, -1, 1],
    [x + w + off, y + h + off, -1, -1],
    [x - off, y + h + off, 1, -1],
  ]) {
    ctx.moveTo(cx + sx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * arm);
  }
  ctx.stroke();

  if (o.inner !== null) {
    ctx.strokeStyle = o.inner ?? C.dim;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  }
  ctx.restore();
}

function poly(ctx: CanvasRenderingContext2D, pts: Vec[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

/** Grow or shrink a convex polygon around its center. */
function inset(pts: Vec[], d: number): Vec[] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  return pts.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const l = Math.hypot(dx, dy);
    return { x: p.x - (dx / l) * d, y: p.y - (dy / l) * d };
  });
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = C.soft, size = 11, align: CanvasTextAlign = "left") {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0.14em";
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.letterSpacing = "0px";
}

/** Crack lines for a block, more of them the more hits it has taken. Seeded so they stay put. */
function cracks(ctx: CanvasRenderingContext2D, b: Block) {
  const taken = b.maxHp - b.hp;
  if (taken <= 0) return;
  let s = b.seed;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const half = b.size / 2 - 3;
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < taken * 2; i++) {
    let x = b.cx + (r() - 0.5) * 6;
    let y = b.cy + (r() - 0.5) * 6;
    const a = r() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 3; j++) {
      x = Math.max(b.cx - half, Math.min(b.cx + half, x + Math.cos(a + (r() - 0.5)) * half * 0.5));
      y = Math.max(b.cy - half, Math.min(b.cy + half, y + Math.sin(a + (r() - 0.5)) * half * 0.5));
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = C.bg;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = "rgba(244,244,242,0.8)";
    ctx.lineWidth = 1;
    ctx.translate(0.8, 0.8);
    ctx.stroke();
    ctx.translate(-0.8, -0.8);
  }
  ctx.restore();
}

function drawBlock(ctx: CanvasRenderingContext2D, b: Block) {
  const flash = b.flash > 0;
  if (b.kind === "crack") {
    // Offset shadow square, the block, and an inner split stroke.
    ctx.fillStyle = "#050506";
    poly(ctx, b.pts.map((p) => ({ x: p.x + 3, y: p.y + 3 })));
    ctx.fill();
    ctx.fillStyle = flash ? "#4a4a4f" : C.block;
    poly(ctx, b.pts);
    ctx.fill();
    ctx.strokeStyle = flash ? C.text : "#b9b9bd";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = C.mid;
    ctx.lineWidth = 1;
    poly(ctx, inset(b.pts, 5));
    ctx.stroke();
    ctx.restore();
    cracks(ctx, b);
    // Hits left, as small squares along the bottom edge.
    for (let i = 0; i < b.hp; i++) {
      ctx.fillStyle = C.yellow;
      ctx.fillRect(b.cx - b.size / 2 + 5 + i * 6, b.cy + b.size / 2 - 8, 3, 3);
    }
  } else if (b.kind === "steel") {
    ctx.fillStyle = C.steel;
    poly(ctx, b.pts);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "#2c2c30";
    ctx.lineWidth = 1;
    for (let d = -b.size; d < b.size; d += 5) {
      ctx.beginPath();
      ctx.moveTo(b.cx + d - b.size / 2, b.cy + b.size / 2);
      ctx.lineTo(b.cx + d + b.size / 2, b.cy - b.size / 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = C.mid;
    ctx.lineWidth = 1.5;
    poly(ctx, b.pts);
    ctx.stroke();
    ctx.strokeStyle = "#45454a";
    ctx.lineWidth = 1;
    poly(ctx, b.pts.map((p) => ({ x: p.x + 3, y: p.y - 3 })));
    ctx.stroke();
  } else if (b.kind === "kick") {
    ctx.fillStyle = flash ? C.yellow : "#101011";
    poly(ctx, b.pts);
    ctx.fill();
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = flash ? C.bg : C.yellowDim;
    poly(ctx, inset(b.pts, -6));
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = flash ? C.bg : C.yellow;
    ctx.fillRect(b.cx - 3, b.cy - 3, 6, 6);
  }
}

/** A round bumper: a split ring of four arcs around a solid core. */
function drawBumper(ctx: CanvasRenderingContext2D, b: Bumper) {
  const lit = b.flash > 0;
  ctx.fillStyle = "#050506";
  ctx.beginPath();
  ctx.arc(b.x + 3, b.y + 3, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lit ? C.text : "#1b1b1d";
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = lit ? C.yellow : "#cfcfd2";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Outer ring split into four arcs, turned a little each frame it is lit.
  const turn = Math.PI / 4;
  ctx.strokeStyle = lit ? C.text : C.yellow;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 5, turn + (i * Math.PI) / 2 + 0.22, turn + ((i + 1) * Math.PI) / 2 - 0.22);
    ctx.stroke();
  }
  ctx.save();
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = lit ? C.bg : C.mid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r - 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = lit ? C.bg : C.yellow;
  ctx.fillRect(b.x - 3, b.y - 3, 6, 6);
}

/** A rope between two square posts. It bends where the ball hit it and wobbles back. */
function drawRope(ctx: CanvasRenderingContext2D, r: Rope) {
  const wob = r.bend * Math.cos(r.since * 30);
  const m = {
    x: r.a.x + (r.b.x - r.a.x) * r.t + r.nx * wob,
    y: r.a.y + (r.b.y - r.a.y) * r.t + r.ny * wob,
  };
  const path = (dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(r.a.x + dx, r.a.y + dy);
    ctx.quadraticCurveTo(m.x + dx, m.y + dy, r.b.x + dx, r.b.y + dy);
  };
  ctx.save();
  ctx.lineCap = "round";
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = C.mid;
  ctx.lineWidth = 1;
  path(0, 4);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = r.since < 0.15 ? C.yellow : C.text;
  ctx.lineWidth = 2.5;
  path(0, 0);
  ctx.stroke();
  ctx.restore();
  for (const p of [r.a, r.b]) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(p.x - 6, p.y - 6, 12, 12);
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - 6, p.y - 6, 12, 12);
    ctx.fillStyle = C.yellow;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
}

function drawField(ctx: CanvasRenderingContext2D, g: Game) {
  const f = FIELD_BOX;
  ctx.fillStyle = C.panel;
  ctx.fillRect(f.x, f.y, f.size, f.size);
  splitFrame(ctx, f.x, f.y, f.size, f.size);

  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(K, K);
  ctx.beginPath();
  ctx.rect(0, 0, FIELD, FIELD);
  ctx.clip();

  // Faint grid, one line per block cell.
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1 / K;
  ctx.beginPath();
  for (let i = 40; i < FIELD; i += 40) {
    ctx.moveTo(i, 0); ctx.lineTo(i, FIELD);
    ctx.moveTo(0, i); ctx.lineTo(FIELD, i);
  }
  ctx.stroke();

  // Top rail, with tick marks.
  ctx.strokeStyle = C.mid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(12, RAIL_Y - 14); ctx.lineTo(FIELD - 12, RAIL_Y - 14);
  for (let x = 12; x <= FIELD - 12; x += 24) {
    ctx.moveTo(x, RAIL_Y - 14); ctx.lineTo(x, RAIL_Y - (x % 120 === 12 ? 6 : 10));
  }
  ctx.stroke();

  // Guides and drain.
  for (const guide of [GUIDE_L, GUIDE_R]) {
    ctx.fillStyle = "#0e0e0f";
    poly(ctx, guide);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(guide === GUIDE_L ? guide[0].x : guide[3].x, guide === GUIDE_L ? guide[0].y : guide[3].y);
    const end = guide === GUIDE_L ? guide[1] : guide[2];
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const a = guide === GUIDE_L ? guide[0] : guide[3];
    ctx.moveTo(a.x, a.y + 10);
    ctx.lineTo(end.x, end.y + 10);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.setLineDash([2, 6]);
  ctx.strokeStyle = C.yellowDim;
  ctx.beginPath();
  ctx.moveTo(206, FIELD - 14); ctx.lineTo(FIELD - 206, FIELD - 14);
  ctx.stroke();
  ctx.restore();
  label(ctx, "drain", FIELD / 2, FIELD - 22, C.mid, 9, "center");

  // Transfer gates: hollow dashed squares, labeled.
  for (const gt of g.gates) {
    const s = gt.size / 2;
    const lit = gt.flash > 0;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = lit ? C.text : C.yellow;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gt.x - s, gt.y - s, gt.size, gt.size);
    ctx.setLineDash([]);
    ctx.strokeStyle = lit ? C.yellow : C.yellowDim;
    ctx.strokeRect(gt.x - s + 5, gt.y - s + 5, gt.size - 10, gt.size - 10);
    ctx.restore();
    ctx.fillStyle = lit ? C.yellow : C.text;
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(gt.label, gt.x, gt.y + 0.5);
  }

  for (const b of g.blocks) if (b.alive && b.kind !== "wall") drawBlock(ctx, b);
  for (const r of g.ropes) drawRope(ctx, r);
  for (const b of g.bumpers) drawBumper(ctx, b);

  // Slider.
  const s = g.slider;
  ctx.fillStyle = "#d9d9dc";
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = C.mid;
  ctx.lineWidth = 1;
  ctx.strokeRect(s.x + 3.5, s.y + 3.5 + s.h, s.w - 1, 2);
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = C.dim;
  ctx.beginPath();
  ctx.moveTo(s.min, s.y + s.h / 2); ctx.lineTo(s.x, s.y + s.h / 2);
  ctx.moveTo(s.x + s.w, s.y + s.h / 2); ctx.lineTo(s.max + s.w, s.y + s.h / 2);
  ctx.stroke();
  ctx.restore();

  // Paddles: a white capsule with an offset ghost stroke and a yellow pivot.
  for (const p of g.paddles) {
    const tip = { x: p.px + Math.cos(p.angle) * p.len, y: p.py + Math.sin(p.angle) * p.len };
    ctx.lineCap = "round";
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = p.r * 2;
    ctx.beginPath();
    ctx.moveTo(p.px + 3, p.py + 4); ctx.lineTo(tip.x + 3, tip.y + 4);
    ctx.stroke();
    ctx.strokeStyle = p.pressed ? "#ffffff" : "#e6e6e8";
    ctx.beginPath();
    ctx.moveTo(p.px, p.py); ctx.lineTo(tip.x, tip.y);
    ctx.stroke();
    ctx.fillStyle = C.yellow;
    ctx.beginPath();
    ctx.arc(p.px, p.py, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // The drop carriage and its preview, while aiming.
  if (g.phase === "aim") {
    const x = g.dropX;
    const len = 40 + g.power * 150;
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, RAIL_Y + BALL_R + 4);
    ctx.lineTo(x, RAIL_Y + BALL_R + 4 + len);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = C.yellow;
    ctx.beginPath();
    const ay = RAIL_Y + BALL_R + 8 + len;
    ctx.moveTo(x - 5, ay - 6); ctx.lineTo(x + 5, ay - 6); ctx.lineTo(x, ay);
    ctx.fill();
    // Carriage bracket.
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 16, RAIL_Y - 8); ctx.lineTo(x - 16, RAIL_Y - 16); ctx.lineTo(x + 16, RAIL_Y - 16); ctx.lineTo(x + 16, RAIL_Y - 8);
    ctx.stroke();
    drawBall(ctx, { x, y: RAIL_Y }, []);
  }

  if (g.phase === "play" || g.phase === "drain") drawBall(ctx, g.ball, g.ball.trail);

  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, b: Vec, trail: Vec[]) {
  trail.forEach((p, i) => {
    const t = (i + 1) / (trail.length + 1);
    ctx.strokeStyle = `rgba(160,160,166,${t * 0.35})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, BALL_R * t, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.strokeStyle = C.mid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(b.x + 2.5, b.y + 2.5, BALL_R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = C.text;
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.yellow;
  ctx.beginPath();
  ctx.arc(b.x - 2.5, b.y - 2.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function stat(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, name: string, value: string, hot = false) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(x, y, size, size);
  splitFrame(ctx, x, y, size, size, { line: C.mid, corner: hot ? C.yellow : C.soft, inner: null, gap: 8 });
  label(ctx, name, x + 12, y + 22, C.soft, 10);
  ctx.fillStyle = hot ? C.yellow : C.text;
  ctx.font = `600 30px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(value, x + 12, y + size - 14);
}

function drawScore(ctx: CanvasRenderingContext2D, g: Game, title: string) {
  const { x, y, size } = SCORE_BOX;
  ctx.fillStyle = C.panel;
  ctx.fillRect(x, y, size, size);
  splitFrame(ctx, x, y, size, size);

  ctx.fillStyle = C.yellow;
  ctx.fillRect(x + PAD, y + PAD + 2, 10, 10);
  label(ctx, title, x + PAD + 18, y + PAD + 12, C.text, 12);
  label(ctx, `best ${fmt.format(g.best)}`, x + size - PAD, y + PAD + 12, C.soft, 10, "right");

  label(ctx, "score", x + PAD, y + 82, C.soft, 10);
  ctx.fillStyle = C.text;
  ctx.font = `600 54px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(fmt.format(g.score), x + PAD - 2, y + 138);

  const gap = 16;
  const s = (size - 2 * PAD - 2 * gap) / 3;
  const sy = y + 166;
  stat(ctx, x + PAD, sy, s, "ball", `${g.ballNo}/${BALLS_PER_GAME}`, g.phase === "aim");
  stat(ctx, x + PAD + s + gap, sy, s, "wave", String(g.wave));
  stat(ctx, x + PAD + 2 * (s + gap), sy, s, "cracked", String(g.cracked));

  // This ball's twist.
  const ty = y + 276;
  label(ctx, "twist", x + PAD, ty, C.soft, 10);
  ctx.fillStyle = g.twist.mult === 1 && g.twist.gravity === 1 && g.twist.slider === 1 ? C.soft : C.yellow;
  ctx.font = `600 14px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(g.twist.name + (g.twist.mult !== 1 ? `  ×${g.twist.mult}` : ""), x + PAD + 58, ty + 1);
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 1;
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.moveTo(x + PAD, ty + 11); ctx.lineTo(x + size - PAD, ty + 11);
  ctx.stroke();
  ctx.restore();

  // Message strip.
  const my = y + size - PAD - 4;
  ctx.fillStyle = C.yellow;
  ctx.fillRect(x + PAD, my - 9, 3, 12);
  ctx.fillStyle = g.messageT > 0 ? C.text : C.soft;
  ctx.font = `500 14px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(g.message, x + PAD + 12, my + 2);
}

function slider(ctx: CanvasRenderingContext2D, t: { x: number; y: number; w: number }, v: number, name: string, value: string, active: boolean) {
  label(ctx, name, t.x, t.y - 22, C.soft, 10);
  label(ctx, value, t.x + t.w, t.y - 22, active ? C.text : C.mid, 10, "right");
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    const tx = t.x + (t.w * i) / 10;
    ctx.moveTo(tx, t.y - (i % 5 === 0 ? 7 : 4));
    ctx.lineTo(tx, t.y + (i % 5 === 0 ? 7 : 4));
  }
  ctx.stroke();
  ctx.strokeStyle = C.mid;
  ctx.beginPath();
  ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + t.w, t.y);
  ctx.stroke();
  ctx.strokeStyle = active ? C.yellow : C.mid;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + t.w * v, t.y);
  ctx.stroke();
  const kx = t.x + t.w * v;
  ctx.fillStyle = active ? C.text : C.mid;
  ctx.fillRect(kx - 6, t.y - 6, 12, 12);
  ctx.strokeStyle = active ? C.yellow : C.dim;
  ctx.lineWidth = 1;
  ctx.strokeRect(kx - 9.5, t.y - 9.5, 19, 19);
}

function drawLaunch(ctx: CanvasRenderingContext2D, g: Game, hover: string | null) {
  const { x, y, size } = LAUNCH_BOX;
  ctx.fillStyle = C.panel;
  ctx.fillRect(x, y, size, size);
  splitFrame(ctx, x, y, size, size);

  const aiming = g.phase === "aim";
  label(ctx, "launch", x + PAD, y + PAD + 12, C.text, 12);
  label(ctx, aiming ? "ready" : g.phase === "over" ? "game over" : "in play", x + size - PAD, y + PAD + 12, aiming ? C.yellow : C.soft, 10, "right");

  slider(ctx, UI.aimTrack, g.aim, "drop point", `${Math.round(g.aim * 100)}%`, aiming);
  slider(ctx, UI.powerTrack, g.power, "speed", `${Math.round(g.power * 100)}%`, aiming);

  const b = UI.button;
  const live = aiming || g.phase === "over";
  ctx.fillStyle = live ? (hover === "button" ? C.yellow : "#1d1a0c") : C.bg;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  splitFrame(ctx, b.x, b.y, b.w, b.h, { line: live ? C.yellow : C.dim, corner: live ? C.text : C.dim, inner: null, gap: 10 });
  ctx.fillStyle = live ? (hover === "button" ? C.bg : C.yellow) : C.mid;
  ctx.font = `700 16px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.letterSpacing = "0.2em";
  ctx.fillText(g.phase === "over" ? "NEW GAME" : aiming ? "DROP" : "BALL LIVE", b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.letterSpacing = "0px";

  const ky = y + size - PAD - 8;
  label(ctx, "← → aim   ↑ ↓ speed   space drop", x + PAD, ky - 18, C.mid, 9);
  label(ctx, "z  /  paddles   or tap each half", x + PAD, ky, C.mid, 9);
}

export function draw(ctx: CanvasRenderingContext2D, g: Game, title: string, hover: string | null) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  drawField(ctx, g);
  drawScore(ctx, g, title);
  drawLaunch(ctx, g, hover);
}
