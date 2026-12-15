/**
 * The Belfry table: every wall, post and toy, in table units (600 wide, 1000 tall, y down).
 * The playfield runs from x 30 to 520, with the shooter lane from 520 to 570 on the right.
 * Left and right halves mirror around x 275.
 */
export const TABLE_W = 600;
export const TABLE_H = 1000;
export const BALL_R = 11;

export type Vec = { x: number; y: number };
export type Seg = {
  a: Vec;
  b: Vec;
  /** Bounciness along the normal: 0 is dead, 1 is perfectly elastic. */
  e: number;
  /** One-way gates only stop a ball on the side this normal points to. */
  oneWay?: Vec;
};

const mirror = (p: Vec): Vec => ({ x: 550 - p.x, y: p.y });
const seg = (ax: number, ay: number, bx: number, by: number, e = 0.3): Seg => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, e });
const mirrorSeg = (s: Seg): Seg => ({ a: mirror(s.b), b: mirror(s.a), e: s.e });

export const ARC = { cx: 300, cy: 290, r: 270 };

function arcSegments(): Seg[] {
  const out: Seg[] = [];
  const n = 36;
  for (let i = 0; i < n; i++) {
    const t0 = Math.PI + (Math.PI * i) / n;
    const t1 = Math.PI + (Math.PI * (i + 1)) / n;
    out.push(seg(ARC.cx + ARC.r * Math.cos(t0), ARC.cy + ARC.r * Math.sin(t0), ARC.cx + ARC.r * Math.cos(t1), ARC.cy + ARC.r * Math.sin(t1), 0.35));
  }
  return out;
}

const leftInlane = [seg(75, 735, 75, 830, 0.3), seg(75, 830, 181, 891, 0.2)];
const leftSlingBack = [seg(112, 735, 112, 812, 0.3), seg(112, 812, 162, 846, 0.3)];
const topGuides = [155, 215, 275, 335, 395].map((x) => seg(x, 118, x, 172, 0.3));

/** Everything a ball bounces off that never moves. */
export const WALLS: Seg[] = [
  ...arcSegments(),
  seg(30, 290, 30, 1040), // left outer wall
  seg(570, 290, 570, 1040), // right outer wall
  seg(520, 1040, 520, 345), // shooter lane wall
  ...leftInlane,
  ...leftInlane.map(mirrorSeg),
  ...leftSlingBack,
  ...leftSlingBack.map(mirrorSeg),
  ...topGuides,
  // The left orbit comes down onto this guide, which rolls the ball into the left inlane.
  seg(30, 648, 72, 716, 0.2),
  // Ramp-shaped shoulder above the chapel saucer on the right.
  seg(520, 470, 488, 492, 0.3),
];

/** The shooter-lane gate: lets the ball out to the top, stops it falling back in. */
export const GATE: Seg = (() => {
  const s = seg(520, 345, 570, 296, 0.3);
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  s.oneWay = { x: dy / len, y: -dx / len }; // points up and to the left, into the playfield
  if (s.oneWay.y > 0) s.oneWay = { x: -s.oneWay.x, y: -s.oneWay.y };
  return s;
})();

/** Slingshots: the kicker face of each triangle, facing the middle of the table. */
export const SLINGS: Seg[] = [seg(112, 735, 162, 846, 0.2), mirrorSeg(seg(112, 735, 162, 846, 0.2))];

/** The three bells: pop bumpers that kick the ball away. */
export const BELLS = [
  { x: 200, y: 330, r: 27 },
  { x: 350, y: 330, r: 27 },
  { x: 275, y: 432, r: 27 },
];

/** Posts at the bottom of the inlane guides and between top lanes. */
export const POSTS = [{ x: 75, y: 735, r: 5 }, { x: 475, y: 735, r: 5 }];

/** Top rollover lanes, spelling T O L L. */
export const LANES = [185, 245, 305, 365].map((x, i) => ({ x, y: 150, letter: "TOLL"[i] }));

/**
 * The gargoyle drop targets: a bank of three across the middle, facing the flippers. The bank
 * is angled so a ball that lands behind it rolls off the low end instead of resting on it.
 */
export const DROP_ANGLE = -0.22;
export const DROPS = [0, 1, 2].map((i) => ({
  x: 230 + i * 45 * Math.cos(DROP_ANGLE),
  y: 500 + i * 45 * Math.sin(DROP_ANGLE),
  w: 40,
}));
/** A drop target's face as a segment. */
export function dropSeg(d: { x: number; y: number; w: number }): Seg {
  const c = (Math.cos(DROP_ANGLE) * d.w) / 2;
  const s = (Math.sin(DROP_ANGLE) * d.w) / 2;
  return { a: { x: d.x - c, y: d.y - s }, b: { x: d.x + c, y: d.y + s }, e: 0.3 };
}

/** The chapel saucer: holds the ball, scores, then spits it back out. */
export const SAUCER = { x: 470, y: 525, r: 16 };

export const FLIPPER_LEN = 80;
export const FLIPPERS = [
  { x: 184, y: 904, side: 1 as const },
  { x: 366, y: 904, side: -1 as const },
];

/** Where a new ball waits on the plunger. */
export const LANE_X = 545;
export const LANE_REST_Y = 950;

/** The playfield outline, for clipping the artwork. */
export function playfieldPath(ctx: CanvasRenderingContext2D | Path2D) {
  ctx.moveTo(30, 1000);
  ctx.lineTo(30, ARC.cy);
  ctx.arc(ARC.cx, ARC.cy, ARC.r, Math.PI, 2 * Math.PI);
  ctx.lineTo(570, 1000);
  ctx.closePath();
}

/**
 * The Stair: a ramp on the left. Its plastic entrance rises from the mouth, then a wire
 * track climbs over the top of the table and comes down the right side into the right
 * inlane. Points are x, y and height above the playfield, all in table units.
 */
export const RAMP = {
  mouth: { x1: 97, x2: 143, y: 610 },
  /** The plastic part ends here; the rest is wire. */
  plasticEnd: 3,
  path: [
    [120, 610, 0],
    [120, 540, 16],
    [121, 480, 30],
    [124, 420, 44],
    [136, 340, 58],
    [170, 262, 66],
    [230, 222, 70],
    [300, 212, 70],
    [370, 230, 68],
    [430, 280, 64],
    [474, 360, 58],
    [494, 450, 50],
    [496, 540, 40],
    [486, 630, 28],
    [470, 700, 14],
    [458, 760, 0],
  ] as [number, number, number][],
};

/**
 * The ramp's footprint on the playfield: its entrance walls, the sides of the plastic
 * (too low to roll under), a pointed top so nothing rests on it, and the back of the
 * slope inside the mouth, which stops a weak shot.
 */
export const RAMP_WALLS: Seg[] = [
  seg(97, 652, 97, 420, 0.3),
  seg(143, 652, 143, 420, 0.3),
  seg(97, 420, 120, 398, 0.3),
  seg(120, 398, 143, 420, 0.3),
  seg(97, 588, 143, 588, 0.05),
];
/** The visible entrance rails in front of the plastic. */
export const RAMP_ENTRANCE: Seg[] = [seg(97, 652, 97, 600), seg(143, 652, 143, 600)];
