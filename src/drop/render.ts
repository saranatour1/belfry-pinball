/**
 * Draws the drop game on one 2D canvas: the square playfield on the left, and on the right a
 * square score panel above a square launch panel. Everything is drawn in a fixed logical space
 * of W x H and scaled to fit.
 */
import {
  BALL_R, COACH, FIELD, GLUE_NEED, TARGET, TARGET_YS, WORD, GUIDE_L, GUIDE_R, RAIL_Y, RAMP, SHOOTER, WINDMILL, tilePieces, type Turbine,
  type Block, type Bumper, type Game, type Glue, type Rope, type Shard, type Slime, type Vec,
} from "./engine.ts";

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
  modeDrop: { x: LAUNCH_BOX.x + SIDE - PAD - 132, y: LAUNCH_BOX.y + PAD - 2, w: 66, h: 22 },
  modeShoot: { x: LAUNCH_BOX.x + SIDE - PAD - 66, y: LAUNCH_BOX.y + PAD - 2, w: 66, h: 22 },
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

function drawBlock(ctx: CanvasRenderingContext2D, b: Block) {
  const flash = b.flash > 0;
  if (b.kind === "crack") {
    // Split tiles: the block is cut into one piece per hit, and each hit knocks a piece out.
    const gone = new Set(b.order.slice(0, b.maxHp - b.hp));
    const pieces = tilePieces(b.maxHp, b.shape).filter((_, i) => !gone.has(i));
    const last = pieces.length === 1 && b.maxHp > 1;
    // The block's full footprint, as a faint dashed outline.
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = 1;
    poly(ctx, inset(b.pts, -3));
    ctx.stroke();
    ctx.restore();
    for (const piece of pieces) {
      const pts = piece.map((p) => ({ x: b.cx + p.x, y: b.cy + p.y }));
      ctx.fillStyle = "#050506";
      poly(ctx, pts.map((p) => ({ x: p.x + 3, y: p.y + 3 })));
      ctx.fill();
      ctx.fillStyle = flash ? "#55555a" : C.block;
      poly(ctx, pts);
      ctx.fill();
      ctx.strokeStyle = flash ? C.text : last ? C.yellow : "#c4c4c8";
      ctx.lineWidth = 1.5;
      ctx.stroke();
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

function drawShard(ctx: CanvasRenderingContext2D, sh: Shard) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, sh.life / 0.9));
  ctx.translate(sh.x, sh.y);
  ctx.rotate(sh.rot);
  poly(ctx, sh.pts);
  ctx.fillStyle = C.block;
  ctx.fill();
  ctx.strokeStyle = C.text;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

/** Slime: a soft, slowly heaving blob with a dashed edge and rising bubbles. */
function drawSlime(ctx: CanvasRenderingContext2D, sl: Slime, t: number, active: boolean) {
  const n = 28;
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wob = Math.sin(a * 3 + sl.seed + t * 1.4) * 2.5 + Math.sin(a * 5 - t * 0.9 + sl.seed * 0.3) * 1.5;
    pts.push({ x: sl.x + Math.cos(a) * (sl.r + wob), y: sl.y + Math.sin(a) * (sl.r + wob) });
  }
  poly(ctx, pts);
  ctx.fillStyle = active ? "rgba(242,194,0,0.2)" : "rgba(242,194,0,0.09)";
  ctx.fill();
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = C.yellow;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  // Bubbles drift up and pop.
  for (let i = 0; i < 6; i++) {
    const ph = (t * 0.35 + i / 6 + (sl.seed % 97) / 97) % 1;
    const bx = sl.x + Math.sin(i * 2.4 + sl.seed) * sl.r * 0.5;
    const by = sl.y + sl.r * 0.55 - ph * sl.r * 1.1;
    ctx.strokeStyle = `rgba(242,194,0,${0.6 * (1 - ph)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(bx, by, 1.5 + ph * 2.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The ramp lane in the top-left corner: a rounded wall, an inner rail, and chevrons along the lane. */
function drawRamp(ctx: CanvasRenderingContext2D, g: Game, i: 0 | 1) {
  const R = RAMP;
  const lit = g.rampLit[i] < 0.6;
  // The right ramp is the left one drawn in a mirror.
  ctx.save();
  if (i === 1) {
    ctx.translate(FIELD, 0);
    ctx.scale(-1, 1);
  }
  const rad = (d: number) => (d * Math.PI) / 180;
  // Fill the corner outside the curve so it reads as solid.
  ctx.fillStyle = "#0e0e0f";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(R.cx, 0);
  ctx.arc(R.cx, R.cy, R.outer, rad(270), rad(180), true);
  ctx.closePath();
  ctx.fill();
  // Outer wall: solid stroke plus a dashed echo outside it.
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(R.cx, R.cy, R.outer, rad(180), rad(270));
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(R.cx, R.cy, R.outer + 7, rad(184), rad(266));
  ctx.stroke();
  ctx.restore();
  // Inner rail, with square posts at each end.
  ctx.strokeStyle = lit ? C.yellow : C.text;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(R.cx, R.cy, R.inner, rad(R.from), rad(R.to));
  ctx.stroke();
  for (const d of [R.from, R.to]) {
    const p = { x: R.cx + Math.cos(rad(d)) * R.inner, y: R.cy + Math.sin(rad(d)) * R.inner };
    ctx.fillStyle = C.bg;
    ctx.fillRect(p.x - 4.5, p.y - 4.5, 9, 9);
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - 4.5, p.y - 4.5, 9, 9);
  }
  // Chevrons along the lane, lighting in sequence after a run.
  const mid = (R.inner + R.outer) / 2 + 1;
  for (let k = 0; k < 5; k++) {
    const d = R.from + 6 + k * ((R.to - R.from - 12) / 4);
    const a = rad(d);
    const on = lit && Math.floor(g.rampLit[i] * 16) % 5 === k;
    ctx.save();
    ctx.translate(R.cx + Math.cos(a) * mid, R.cy + Math.sin(a) * mid);
    ctx.rotate(a + Math.PI / 2);
    ctx.strokeStyle = on ? C.text : C.yellowDim;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, 3); ctx.lineTo(0, -2); ctx.lineTo(4, 3);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  label(ctx, "ramp", i === 0 ? 22 : FIELD - 22, 120, C.mid, 8, i === 0 ? "left" : "right");
}

function drawWindmill(ctx: CanvasRenderingContext2D, g: Game) {
  const w = WINDMILL;
  const lit = g.windmillHit < 0.15;
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(w.x, w.y, w.half + w.r + 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  const dx = Math.cos(g.windmill) * w.half;
  const dy = Math.sin(g.windmill) * w.half;
  ctx.lineCap = "round";
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = w.r * 2;
  ctx.beginPath();
  ctx.moveTo(w.x - dx + 2, w.y - dy + 3); ctx.lineTo(w.x + dx + 2, w.y + dy + 3);
  ctx.stroke();
  ctx.strokeStyle = lit ? C.yellow : "#e6e6e8";
  ctx.beginPath();
  ctx.moveTo(w.x - dx, w.y - dy); ctx.lineTo(w.x + dx, w.y + dy);
  ctx.stroke();
  ctx.fillStyle = C.bg;
  ctx.fillRect(w.x - 3, w.y - 3, 6, 6);
  ctx.fillStyle = C.yellow;
  ctx.fillRect(w.x - 1.5, w.y - 1.5, 3, 3);
}

/** A wind turbine: a mast, three blades, and streaks of wind blowing away from it. */
/** Glue: a pale, sagging puddle with drips hanging off its lower edge and a few strands. */
function drawGlue(ctx: CanvasRenderingContext2D, gl: Glue, t: number, holding: boolean) {
  const n = 30;
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // Heavier at the bottom, as if it were running down.
    const sag = Math.max(0, Math.sin(a)) * 3;
    const wob = Math.sin(a * 4 + gl.seed) * 1.6 + Math.sin(a * 7 - t * 0.6 + gl.seed) * 0.8;
    pts.push({ x: gl.x + Math.cos(a) * (gl.r + wob), y: gl.y + Math.sin(a) * (gl.r + wob + sag) });
  }
  poly(ctx, pts);
  ctx.fillStyle = holding ? "rgba(244,244,242,0.32)" : "rgba(244,244,242,0.16)";
  ctx.fill();
  ctx.strokeStyle = holding ? C.yellow : "#d9d9dc";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Drips: three slow drops that stretch and snap back.
  for (let i = 0; i < 3; i++) {
    const dx = gl.x + (i - 1) * gl.r * 0.55 + Math.sin(gl.seed + i) * 3;
    const ph = (t * 0.4 + i * 0.37 + (gl.seed % 13) / 13) % 1;
    const len = 4 + ph * 9;
    const top = gl.y + Math.sqrt(Math.max(0, gl.r * gl.r - (dx - gl.x) ** 2)) + 1;
    ctx.strokeStyle = "rgba(244,244,242,0.55)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(dx, top); ctx.lineTo(dx, top + len);
    ctx.stroke();
    ctx.fillStyle = "rgba(244,244,242,0.7)";
    ctx.beginPath();
    ctx.arc(dx, top + len, 1.8 + ph, 0, Math.PI * 2);
    ctx.fill();
  }
  // Strands across the middle.
  ctx.save();
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = "rgba(244,244,242,0.35)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const a = gl.seed * 0.01 + i * 1.1;
    ctx.beginPath();
    ctx.moveTo(gl.x + Math.cos(a) * gl.r * 0.8, gl.y + Math.sin(a) * gl.r * 0.8);
    ctx.quadraticCurveTo(gl.x, gl.y + 4, gl.x - Math.cos(a) * gl.r * 0.8, gl.y - Math.sin(a) * gl.r * 0.8);
    ctx.stroke();
  }
  ctx.restore();
  label(ctx, "glue", gl.x, gl.y - gl.r - 7, C.mid, 8, "center");
}

/** The struggle meter: a ring around the stuck ball that fills with each press of Space. */
function drawStuck(ctx: CanvasRenderingContext2D, g: Game) {
  const st = g.stuck;
  if (!st) return;
  const f = Math.min(1, st.meter / GLUE_NEED);
  const R = BALL_R + 9;
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(st.x, st.y, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = f > 0.75 ? C.yellow : C.text;
  ctx.beginPath();
  ctx.arc(st.x, st.y, R, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
  ctx.stroke();
  // Strands from the ball to the glue, stretching as the struggle grows.
  ctx.strokeStyle = "rgba(244,244,242,0.6)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + st.glue.seed;
    const reach = BALL_R + 4 + f * 8;
    ctx.beginPath();
    ctx.moveTo(st.x + Math.cos(a) * BALL_R, st.y + Math.sin(a) * BALL_R);
    ctx.lineTo(st.x + Math.cos(a) * reach, st.y + Math.sin(a) * reach);
    ctx.stroke();
  }
  // Blink the prompt above the ball.
  if (Math.floor(st.time * 3) % 2 === 0) label(ctx, "MASH SPACE", st.x, st.y - R - 10, C.yellow, 10, "center");
}

/** A fan set into a side wall: a square housing, a grille, and blades seen edge-on as they turn. */
function drawWallFan(ctx: CanvasRenderingContext2D, g: Game, t: Turbine) {
  const w = t.wind;
  const inWind = g.phase === "play" && g.ball.x > w.x0 && g.ball.x < w.x1 && g.ball.y > w.y0 && g.ball.y < w.y1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0);
  ctx.clip();
  // The stream fades out the further it gets from the fan.
  const gr = ctx.createLinearGradient(t.dir > 0 ? w.x0 : w.x1, 0, t.dir > 0 ? w.x1 : w.x0, 0);
  gr.addColorStop(0, inWind ? "rgba(244,244,242,0.55)" : "rgba(244,244,242,0.26)");
  gr.addColorStop(1, "rgba(244,244,242,0)");
  ctx.strokeStyle = gr;
  ctx.lineWidth = 1;
  ctx.setLineDash([8, 12]);
  for (let i = 0; i < 4; i++) {
    const y = w.y0 + 5 + i * ((w.y1 - w.y0 - 10) / 3);
    ctx.lineDashOffset = -t.dir * g.time * (150 + i * 30);
    ctx.beginPath();
    ctx.moveTo(w.x0, y); ctx.lineTo(w.x1, y);
    ctx.stroke();
  }
  ctx.restore();
  const hx = t.dir > 0 ? -2 : FIELD - 12;
  ctx.fillStyle = C.bg;
  ctx.fillRect(hx, t.y - 18, 14, 36);
  ctx.strokeStyle = inWind ? C.yellow : C.line;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(hx + 0.5, t.y - 17.5, 13, 35);
  // Blades seen from the side: their tips trace a flattened circle.
  ctx.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    const an = t.angle + (i * Math.PI) / 2;
    const tipY = t.y + Math.sin(an) * 14;
    const tipX = t.x + Math.cos(an) * 3;
    ctx.strokeStyle = Math.cos(an) > 0 ? "#e6e6e8" : C.mid;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y); ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }
  ctx.fillStyle = C.yellow;
  ctx.fillRect(t.x - 2, t.y - 2, 4, 4);
  // Grille bars over the opening.
  ctx.strokeStyle = C.dim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = -12; k <= 12; k += 6) {
    ctx.moveTo(hx + 2, t.y + k); ctx.lineTo(hx + 12, t.y + k);
  }
  ctx.stroke();
}

function drawTurbine(ctx: CanvasRenderingContext2D, g: Game, t: Turbine, fixed: boolean) {
  if (t.wall) return drawWallFan(ctx, g, t);
  const w = t.wind;
  const inWind = g.phase === "play" && g.ball.x > w.x0 && g.ball.x < w.x1 && g.ball.y > w.y0 && g.ball.y < w.y1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0);
  ctx.clip();
  ctx.strokeStyle = inWind ? "rgba(244,244,242,0.5)" : "rgba(244,244,242,0.18)";
  ctx.lineWidth = 1;
  ctx.setLineDash([10, 14]);
  for (let i = 0; i < 4; i++) {
    const y = w.y0 + 5 + i * ((w.y1 - w.y0 - 10) / 3);
    ctx.lineDashOffset = -t.dir * g.time * (120 + i * 25);
    ctx.beginPath();
    ctx.moveTo(w.x0, y); ctx.lineTo(w.x1, y);
    ctx.stroke();
  }
  ctx.restore();
  if (fixed) label(ctx, "← wind", w.x1 - 20, w.y1 + 11, C.mid, 8, "right");
  // Mast down from the hub.
  const mast = fixed ? 34 : 24;
  ctx.strokeStyle = C.mid;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y + mast);
  ctx.stroke();
  ctx.fillStyle = C.mid;
  ctx.fillRect(t.x - 8, t.y + mast - 1, 16, 3);
  const lit = t.hit < 0.15;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const an = t.angle + (i * Math.PI * 2) / 3;
    const tip = { x: t.x + Math.cos(an) * t.len, y: t.y + Math.sin(an) * t.len };
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = t.r * 2;
    ctx.beginPath();
    ctx.moveTo(t.x + 2, t.y + 3); ctx.lineTo(tip.x + 2, tip.y + 3);
    ctx.stroke();
    ctx.strokeStyle = lit ? C.yellow : "#e6e6e8";
    ctx.beginPath();
    ctx.moveTo(t.x, t.y); ctx.lineTo(tip.x, tip.y);
    ctx.stroke();
  }
  ctx.fillStyle = C.bg;
  ctx.beginPath();
  ctx.arc(t.x, t.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.yellow;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** The corner shooter: a square housing on the right guide, its barrel turned to the shot angle. */
function drawShooter(ctx: CanvasRenderingContext2D, g: Game) {
  const s = SHOOTER;
  const ready = g.phase === "aim" && g.mode === "shoot";
  const d = g.mode === "shoot" ? g.shotDir : { x: 0, y: -1 };
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(d.y, d.x) + Math.PI / 2);
  ctx.fillStyle = C.bg;
  ctx.fillRect(-7, -22, 14, 22);
  ctx.strokeStyle = ready ? C.yellow : C.mid;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-7, -22, 14, 22);
  ctx.restore();
  ctx.fillStyle = C.bg;
  ctx.fillRect(s.x - 12, s.y - 2, 24, 16);
  ctx.strokeStyle = ready ? C.text : C.mid;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(s.x - 12, s.y - 2, 24, 16);
  ctx.fillStyle = ready ? C.yellow : C.dim;
  ctx.fillRect(s.x - 3, s.y + 3, 6, 6);
}

/** Magnets, the vault, spinners, SPLIT letters and the wall targets. */
function drawExtras(ctx: CanvasRenderingContext2D, g: Game) {
  for (const m of g.magnets) {
    // Rings that shrink toward the middle, over and over: the pull, made visible.
    ctx.save();
    ctx.setLineDash([3, 5]);
    for (let k = 0; k < 3; k++) {
      const ph = 1 - ((g.time * 0.5 + k / 3) % 1);
      ctx.strokeStyle = `rgba(244,244,242,${0.08 + 0.32 * (1 - ph)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 10 + ph * (m.r - 10), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // A square-cut horseshoe: two legs with yellow tips and a bar.
    ctx.fillStyle = "#d9d9dc";
    ctx.fillRect(m.x - 9, m.y - 2, 18, 6);
    ctx.fillRect(m.x - 9, m.y - 10, 6, 8);
    ctx.fillRect(m.x + 3, m.y - 10, 6, 8);
    ctx.fillStyle = C.yellow;
    ctx.fillRect(m.x - 9, m.y - 14, 6, 4);
    ctx.fillRect(m.x + 3, m.y - 14, 6, 4);
  }

  const v = g.vault;
  if (v) {
    const lit = v.flash > 0 || v.hold > 0;
    ctx.fillStyle = "#050506";
    ctx.fillRect(v.x - 13, v.y - 13, 26, 26);
    ctx.strokeStyle = lit ? C.text : C.mid;
    ctx.lineWidth = 1;
    ctx.strokeRect(v.x - 9.5, v.y - 9.5, 19, 19);
    // Split corners, yellow, a little outside the hole.
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = v.x + sx * 17;
      const cy = v.y + sy * 17;
      ctx.moveTo(cx - sx * 6, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - sy * 6);
    }
    ctx.stroke();
    if (v.hold > 0) {
      // Countdown to the kick, as a shrinking arc.
      ctx.strokeStyle = C.yellow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(v.x, v.y, 14, -Math.PI / 2, -Math.PI / 2 + (v.hold / 0.9) * Math.PI * 2);
      ctx.stroke();
    }
    label(ctx, "vault", v.x, v.y + 28, C.mid, 7, "center");
  }

  for (const sp of g.spinners) {
    // Posts top and bottom, and the plate seen edge-on as it turns.
    for (const py of [sp.y - sp.half - 3, sp.y + sp.half + 3]) {
      ctx.fillStyle = C.bg;
      ctx.fillRect(sp.x - 3.5, py - 3.5, 7, 7);
      ctx.strokeStyle = C.text;
      ctx.lineWidth = 1;
      ctx.strokeRect(sp.x - 3.5, py - 3.5, 7, 7);
    }
    const wdt = Math.max(1.5, Math.abs(Math.cos(sp.angle)) * 9);
    ctx.fillStyle = Math.sin(sp.angle) > 0 ? "#e6e6e8" : "#8d8d92";
    ctx.fillRect(sp.x - wdt / 2, sp.y - sp.half, wdt, sp.half * 2);
    ctx.fillStyle = C.yellow;
    ctx.fillRect(sp.x - wdt / 2, sp.y - 1, wdt, 2);
  }

  for (const lt of g.letters) {
    const bob = Math.sin(g.time * 3 + lt.i) * 1.5;
    const y = lt.y + bob;
    ctx.fillStyle = C.bg;
    ctx.fillRect(lt.x - 9, y - 9, 18, 18);
    ctx.save();
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 1;
    ctx.strokeRect(lt.x - 9.5, y - 9.5, 19, 19);
    ctx.restore();
    ctx.fillStyle = C.text;
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(WORD[lt.i], lt.x, y + 0.5);
  }

  // Wall targets: yellow plates on the left wall while standing, dashed outlines once down.
  TARGET_YS.forEach((ty, i) => {
    const up = g.targets[i];
    const top = ty - TARGET.h / 2;
    if (up) {
      ctx.fillStyle = g.targetFlash[i] > 0 ? C.text : C.yellow;
      ctx.fillRect(0, top, TARGET.w, TARGET.h);
      ctx.strokeStyle = C.bg;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, ty); ctx.lineTo(TARGET.w, ty);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = g.targetFlash[i] > 0 ? C.text : C.dim;
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, top + 0.5, TARGET.w - 1, TARGET.h - 1);
      ctx.restore();
    }
  });
  label(ctx, "+ball", TARGET.w + 4, TARGET_YS[2] + 24, C.mid, 7);
}

function drawField(ctx: CanvasRenderingContext2D, g: Game) {
  const f = FIELD_BOX;
  ctx.fillStyle = C.panel;
  ctx.fillRect(f.x, f.y, f.size, f.size);
  splitFrame(ctx, f.x, f.y, f.size, f.size);

  ctx.save();
  // A small shake after big hits, unless the player prefers less motion.
  const shake = g.shake > 0 && !g.calm ? g.shake * 14 : 0;
  ctx.translate(f.x + Math.sin(g.time * 90) * shake, f.y + Math.cos(g.time * 77) * shake);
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

  // Slime sits under everything else, so gates and blocks stay readable on top of it.
  for (const sl of g.slimes) drawSlime(ctx, sl, g.time, g.slimed && Math.hypot(g.ball.x - sl.x, g.ball.y - sl.y) < sl.r);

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

  for (const gl of g.glues) drawGlue(ctx, gl, g.time, g.stuck?.glue === gl);
  drawRamp(ctx, g, 0);
  drawRamp(ctx, g, 1);
  g.turbines.forEach((t, i) => drawTurbine(ctx, g, t, i === 0));
  drawShooter(ctx, g);
  drawExtras(ctx, g);
  for (const b of g.blocks) if (b.alive && b.kind !== "wall") drawBlock(ctx, b);
  drawWindmill(ctx, g);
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

  // The shot preview, while aiming in shoot mode: a dashed arc along the path it will take.
  if (g.phase === "aim" && g.mode === "shoot") {
    const d = g.shotDir;
    const v = g.dropSpeed;
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(SHOOTER.x, SHOOTER.y);
    // About a third of a second of flight, under plain gravity.
    for (let t = 0; t <= 0.34; t += 0.02) ctx.lineTo(SHOOTER.x + d.x * v * t, SHOOTER.y + d.y * v * t + 410 * t * t);
    ctx.stroke();
    ctx.restore();
    drawBall(ctx, { x: SHOOTER.x, y: SHOOTER.y }, []);
  }

  // The drop carriage and its preview, while aiming.
  if (g.phase === "aim" && g.mode === "drop") {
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

  for (const sh of g.shards) drawShard(ctx, sh);
  // Hit rings: four corner brackets flying apart, the split-stroke look in motion.
  for (const r of g.rings) {
    const k = 1 - r.life / 0.35;
    const h = r.size * (0.4 + k * 0.8);
    const arm = 6;
    ctx.strokeStyle = `rgba(242,194,0,${1 - k})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = r.x + sx * h;
      const cy = r.y + sy * h;
      ctx.moveTo(cx - sx * arm, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - sy * arm);
    }
    ctx.stroke();
  }
  if (g.phase === "play" || g.phase === "drain") {
    // A stuck ball shivers a little after each press.
    const st = g.stuck;
    const jig = st && st.kick < 0.12 ? (1 - st.kick / 0.12) * 2.5 : 0;
    const at = jig ? { x: g.ball.x + Math.sin(g.time * 90) * jig, y: g.ball.y + Math.cos(g.time * 70) * jig * 0.6 } : g.ball;
    drawBall(ctx, at, st ? [] : g.ball.trail, g.slimed);
    drawStuck(ctx, g);
  }
  // Score pop-ups float up and fade: white, or yellow for the big ones.
  for (const p of g.pops) {
    const a = Math.min(1, p.life / 0.4);
    ctx.font = `700 ${p.points >= 300 ? 15 : 11}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(11,11,12,${a * 0.8})`;
    ctx.fillText(`+${fmt.format(p.points)}`, p.x + 1.5, p.y + 1.5);
    ctx.fillStyle = p.points >= 300 ? `rgba(242,194,0,${a})` : `rgba(244,244,242,${a})`;
    ctx.fillText(`+${fmt.format(p.points)}`, p.x, p.y);
  }

  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, b: Vec, trail: Vec[], slimed = false) {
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
  if (slimed) {
    // A coat of slime: a yellow film and a dashed ring.
    ctx.fillStyle = "rgba(242,194,0,0.35)";
    ctx.fill();
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = C.yellow;
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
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
  // The SPLIT letters collected so far light up in the title itself.
  if (title.toUpperCase().startsWith(WORD)) {
    ctx.font = `600 12px ${FONT}`;
    ctx.letterSpacing = "0.14em";
    ctx.textAlign = "left";
    for (let i = 0; i < WORD.length; i++) {
      if (!g.got[i] && g.splitMult === 1) continue;
      const lx = x + PAD + 18 + ctx.measureText(title.toUpperCase().slice(0, i)).width;
      ctx.fillStyle = C.yellow;
      ctx.fillText(WORD[i], lx, y + PAD + 12);
    }
    if (g.splitMult > 1) ctx.fillText(`×${g.splitMult}`, x + PAD + 18 + ctx.measureText(title.toUpperCase() + " ").width, y + PAD + 12);
    ctx.letterSpacing = "0px";
  }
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
  stat(ctx, x + PAD, sy, s, "ball", `${g.ballNo}/${g.ballsTotal}`, g.phase === "aim");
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
  // Drop or shoot: a two-part switch with a split frame around the chosen half.
  for (const [mode, r] of [["drop", UI.modeDrop], ["shoot", UI.modeShoot]] as const) {
    const on = g.mode === mode;
    ctx.fillStyle = on ? (aiming ? C.yellow : C.mid) : C.bg;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = on ? C.text : C.dim;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    label(ctx, mode, r.x + r.w / 2, r.y + r.h / 2 + 4, on ? C.bg : aiming ? C.soft : C.dim, 10, "center");
  }

  const shoot = g.mode === "shoot";
  slider(ctx, UI.aimTrack, g.aim, shoot ? "angle" : "drop point", shoot ? `${Math.round(g.aim * SHOOTER.maxAngle)}°` : `${Math.round(g.aim * 100)}%`, aiming);
  slider(ctx, UI.powerTrack, g.power, "speed", `${Math.round(g.power * 100)}%`, aiming);

  const b = UI.button;
  const live = aiming || g.phase === "over" || !!g.stuck;
  ctx.fillStyle = live ? (hover === "button" ? C.yellow : "#1d1a0c") : C.bg;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  splitFrame(ctx, b.x, b.y, b.w, b.h, { line: live ? C.yellow : C.dim, corner: live ? C.text : C.dim, inner: null, gap: 10 });
  ctx.fillStyle = live ? (hover === "button" ? C.bg : C.yellow) : C.mid;
  ctx.font = `700 16px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.letterSpacing = "0.2em";
  ctx.fillText(g.phase === "over" ? "NEW GAME" : aiming ? (shoot ? "SHOOT" : "DROP") : g.stuck ? "BREAK FREE" : "BALL LIVE", b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.letterSpacing = "0px";

  const ky = y + size - PAD - 8;
  label(ctx, "f slide  ← → aim  ↑ ↓ speed  space go  m mode", x + PAD, ky - 18, C.mid, 9);
  label(ctx, "a  d (or l)  paddles   or tap each half", x + PAD, ky, C.mid, 9);
}

/** The onboarding: a card at the top of the field, and a pulsing frame around what it is about. */
function drawCoach(ctx: CanvasRenderingContext2D, g: Game) {
  if (g.coach === null) return;
  const step = COACH[g.coach];
  const fade = Math.min(1, g.coachT / 0.25) * (step.id === "done" ? Math.min(1, (5 - g.coachT) / 0.5) : 1);
  if (fade <= 0) return;
  ctx.save();
  ctx.globalAlpha = fade;
  // What to look at.
  const fx = (x: number) => FIELD_BOX.x + x * K;
  const fy = (y: number) => FIELD_BOX.y + y * K;
  let r: { x: number; y: number; w: number; h: number } | null = null;
  if (step.id === "slide") {
    r = g.mode === "drop"
      ? { x: fx(0) + 8, y: fy(RAIL_Y) - 18, w: FIELD * K - 16, h: 36 }
      : { x: UI.aimTrack.x - 10, y: UI.aimTrack.y - 34, w: UI.aimTrack.w + 20, h: 50 };
  } else if (step.id === "speed") {
    r = { x: UI.powerTrack.x - 10, y: UI.powerTrack.y - 34, w: UI.powerTrack.w + 20, h: 50 };
  } else if (step.id === "drop") {
    r = { x: UI.button.x - 6, y: UI.button.y - 6, w: UI.button.w + 12, h: UI.button.h + 12 };
  } else if (step.id === "paddles") {
    r = { x: fx(170), y: fy(470), w: 260 * K, h: 110 * K };
  }
  if (r) {
    const pulse = 0.55 + 0.45 * Math.sin(g.time * 5);
    ctx.save();
    ctx.globalAlpha = fade * pulse;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -g.time * 20;
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }
  // The card.
  const w = 470;
  const h = 70;
  const x = FIELD_BOX.x + (FIELD_BOX.size - w) / 2;
  const y = step.id === "slide" && g.mode === "drop" ? fy(RAIL_Y) + 34 : FIELD_BOX.y + 70;
  ctx.fillStyle = "rgba(11,11,12,0.92)";
  ctx.fillRect(x, y, w, h);
  splitFrame(ctx, x, y, w, h, { line: C.mid, corner: C.yellow, inner: null, gap: 10 });
  const n = COACH.length - 1;
  label(ctx, step.id === "done" ? "READY" : `STEP ${g.coach + 1} OF ${n}`, x + 18, y + 22, C.yellow, 9);
  label(ctx, "esc to skip", x + w - 18, y + 22, C.mid, 9, "right");
  ctx.fillStyle = C.text;
  ctx.font = `500 15px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(step.text, x + 18, y + 50);
  ctx.restore();
}

export function draw(ctx: CanvasRenderingContext2D, g: Game, title: string, hover: string | null) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  drawField(ctx, g);
  drawScore(ctx, g, title);
  drawLaunch(ctx, g, hover);
  drawCoach(ctx, g);
}
