/**
 * The table, as data. One unit is about a millimetre of a real table, so the ball, the lanes
 * and the flippers keep real proportions. y grows down the table, towards the player.
 * Physics, the drawing and the checking tools are all built from this file.
 */

export const W = 540;
export const H = 1060;
export const BALL_R = 12;
/** Below this line a ball has drained. */
export const DRAIN_Y = 1046;

export type Seg = {
  t: "seg";
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Half thickness of the wall. */
  r: number;
  /** Bounciness, 0 to 1. */
  e: number;
  tag?: string;
};
export type Arc = {
  t: "arc";
  cx: number;
  cy: number;
  R: number;
  /** Degrees, counter-clockwise from east as seen on screen, a0 < a1. */
  a0: number;
  a1: number;
  r: number;
  e: number;
};
export type Circ = { t: "circ"; x: number; y: number; r: number; e: number; tag?: string };
export type Collider = Seg | Arc | Circ;

const METAL = 0.32;
const RUBBER = 0.62;

const seg = (ax: number, ay: number, bx: number, by: number, r = 3, e = METAL, tag?: string): Seg => ({ t: "seg", ax, ay, bx, by, r, e, tag });
const post = (x: number, y: number, r = 6, e = RUBBER, tag?: string): Circ => ({ t: "circ", x, y, r, e, tag });
const line = (pts: number[][], r = 3, e = METAL): Seg[] => pts.slice(1).map((p, i) => seg(pts[i][0], pts[i][1], p[0], p[1], r, e));

/** The big arch over the top of the table. */
export const ARCH = { cx: 270, cy: 270, R: 258 };
export const INNER_R = 216;
export const onArch = (R: number, deg: number): [number, number] => [
  ARCH.cx + R * Math.cos((deg * Math.PI) / 180),
  ARCH.cy - R * Math.sin((deg * Math.PI) / 180),
];

/** The lower playfield mirrors about this line. */
export const MID = 252;
const mx = (x: number) => 2 * MID - x;

export const LANE_X = 510;
export const PLUNGER_Y = 1004;

// ---- shapes that are both drawn and collided with --------------------------------------------

/** Left structure: the top face holds the banner targets, the lower face the drop targets. */
export const LEFT_ISLAND = {
  guideTop: [198, 66],
  guideBottom: [198, 172],
  notch: [72, 308],
  tip: [150, 445],
  mouthPost: [110, 560],
  orbitKnee: [54, 430],
  orbitTop: [54, 270],
};

export const SAUCER = { x: 452, y: 374, R: 20, open: 249, half: 75 };
export const RAMP = {
  bottom: [318, 562],
  top: [340, 464],
  half: 23,
  /** The raised track: up the ramp, a left turn, then a wire down to the left inlane. */
  path: [
    [329, 512],
    [337, 478],
    [342, 444],
    [334, 414],
    [312, 398],
    [286, 404],
    [266, 432],
    [240, 492],
    [196, 566],
    [136, 650],
    [94, 714],
    [76, 770],
  ],
  /** How much of the track, from its start, climbs. */
  climb: 120,
};

export const BUMPERS = [
  { x: 212, y: 262, r: 24 },
  { x: 328, y: 262, r: 24 },
  { x: 270, y: 342, r: 24 },
];

export const TOP_LANES = [222, 270, 318].map((x) => ({ x, y: 142 }));
const GUIDES = [198, 246, 294, 342];

export const FLIPPER = { len: 74, rBase: 9.5, rTip: 6, rest: 28, up: -30 };
export const FLIPPERS = [
  { x: MID - 85, y: 925, side: 1 },
  { x: MID + 85, y: 925, side: -1 },
];

const SLING_L = { a: [96, 770], b: [96, 846], c: [150, 868] };
export const SLINGS = [SLING_L, { a: [mx(96), 770], b: [mx(96), 846], c: [mx(150), 868] }];

/** Targets sit on a face; each is a short wall that scores, and drop targets vanish when hit. */
function along(a: number[], b: number[], n: number, margin: number, gap: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const each = (len - 2 * margin - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => {
    const s0 = margin + i * (each + gap);
    return { ax: a[0] + ux * s0, ay: a[1] + uy * s0, bx: a[0] + ux * (s0 + each), by: a[1] + uy * (s0 + each) };
  });
}
/** Push a target off its wall, towards the side the ball comes from. */
function proud<T extends { ax: number; ay: number; bx: number; by: number }>(t: T, nx: number, ny: number, d: number): T {
  return { ...t, ax: t.ax + nx * d, ay: t.ay + ny * d, bx: t.bx + nx * d, by: t.by + ny * d };
}
const I = LEFT_ISLAND;
// Normals of the two faces, pointing into the playfield.
const bannerN = [0.74, 0.68];
const dropN = [0.945, 0.329];
export const BANNERS = along(I.guideBottom, I.notch, 3, 22, 14).map((t) => proud(t, bannerN[0], bannerN[1], 5));
export const DROPS = along(I.mouthPost, I.tip, 3, 12, 6).map((t) => proud(t, dropN[0], dropN[1], 6));

export const SPINNER = { x: 33, y: 352, half: 17 };

// ---- colliders ----------------------------------------------------------------------------------

function build(): Collider[] {
  const c: Collider[] = [];
  const A = ARCH;
  // Outer shell.
  c.push({ t: "arc", cx: A.cx, cy: A.cy, R: A.R, a0: 0, a1: 180, r: 2, e: 0.2 });
  c.push(...line([[12, 270], [12, 430], [75, 600], [58, 745], [12, 745], [12, 975], [150, 1036]]));
  c.push(...line([[528, 270], [528, H]]));
  c.push(...line([[492, 330], [492, H]]));
  c.push(...line([[492, 430], [mx(75), 600], [mx(58), 745], [492, 745]]));
  c.push(...line([[492, 975], [mx(150), 1036]]));
  c.push(post(492, 330, 4, METAL));
  // Inner guides under the arch, and the top lanes.
  const [lx, ly] = onArch(INNER_R, 109.5);
  const [rx, ry] = onArch(INNER_R, 70.5);
  c.push({ t: "arc", cx: A.cx, cy: A.cy, R: INNER_R, a0: 109.5, a1: 180, r: 3, e: METAL });
  c.push({ t: "arc", cx: A.cx, cy: A.cy, R: INNER_R, a0: 25, a1: 70.5, r: 3, e: METAL });
  c.push(post(...onArch(INNER_R, 25), 5));
  c.push(seg(lx, ly, 198, 172, 3), seg(rx, ry, 342, 172, 3));
  c.push(seg(246, 112, 246, 172, 4), seg(294, 112, 294, 172, 4));
  c.push(post(342, 172, 5));
  // Left structure.
  c.push(...line([I.orbitTop, I.orbitKnee, I.mouthPost]));
  c.push(...line([I.guideBottom, I.notch, I.tip, I.mouthPost]));
  c.push(post(I.mouthPost[0], I.mouthPost[1], 7), post(I.tip[0], I.tip[1], 6));
  // Ramp entrance: two walls and a roof behind them, so nothing rolls in from above.
  const [bx, by] = RAMP.bottom;
  const [tx, ty] = RAMP.top;
  const len = Math.hypot(tx - bx, ty - by);
  const px = (-(ty - by) / len) * RAMP.half;
  const py = ((tx - bx) / len) * RAMP.half;
  c.push(seg(bx - px, by - py, tx - px, ty - py), seg(bx + px, by + py, tx + px, ty + py));
  c.push(post(bx - px, by - py, 6), post(bx + px, by + py, 6));
  c.push(...line([[tx - px, ty - py], [tx + 4, ty - 30], [tx + px, ty + py]]));
  // The dungeon cup: a horseshoe that opens towards the left flipper.
  const S = SAUCER;
  const a0 = S.open + S.half - 360;
  const a1 = S.open - S.half;
  c.push({ t: "arc", cx: S.x, cy: S.y, R: S.R, a0, a1, r: 3, e: 0.12 });
  const end = (deg: number): [number, number] => [S.x + S.R * Math.cos((deg * Math.PI) / 180), S.y - S.R * Math.sin((deg * Math.PI) / 180)];
  c.push(post(...end(a0), 4, 0.2), post(...end(a1), 4, 0.2));
  c.push(seg(492, 330, 426, 362, 3), seg(...end(a0), 492, 412, 3));
  // Lower playfield: lane dividers, flipper feeds and slingshots, mirrored.
  for (const f of [(x: number) => x, mx]) {
    c.push(post(f(53), 790, 6));
    c.push(...line([[f(53), 790], [f(53), 872], [f(158), 917]]));
    const s = SLING_L;
    c.push(seg(f(s.a[0]), s.a[1], f(s.b[0]), s.b[1]), seg(f(s.b[0]), s.b[1], f(s.c[0]), s.c[1]));
    c.push(post(f(s.a[0]), s.a[1], 6), post(f(s.b[0]), s.b[1], 6), post(f(s.c[0]), s.c[1], 6));
  }
  SLINGS.forEach((s, i) => c.push(seg(s.a[0], s.a[1], s.c[0], s.c[1], 3, 0.5, "sling" + i)));
  BUMPERS.forEach((b, i) => c.push(post(b.x, b.y, b.r, 0.5, "bumper" + i)));
  BANNERS.forEach((t, i) => c.push(seg(t.ax, t.ay, t.bx, t.by, 3, 0.45, "banner" + i)));
  DROPS.forEach((t, i) => c.push(seg(t.ax, t.ay, t.bx, t.by, 3, 0.3, "drop" + i)));
  return c;
}
export const COLLIDERS = build();
export { GUIDES };

/** The gate at the top of the shooter lane: a ball going up passes, a ball coming back does not. */
export const GATE = { ax: 492, ay: 330, bx: 528, by: 296 };
/** A second gate where the arch meets the left orbit: a launched ball stops here and drops into the top lanes, an orbit shot coming the other way swings it open. */
export const ORBIT_GATE = { ax: onArch(ARCH.R, 108)[0], ay: onArch(ARCH.R, 108)[1], bx: onArch(INNER_R, 108)[0], by: onArch(INNER_R, 108)[1] };
export const GATES = [GATE, ORBIT_GATE];

// ---- switches the ball rolls over -----------------------------------------------------------------

export type Sensor = { id: string; x: number; y: number; r: number };
export const SENSORS: Sensor[] = [
  ...TOP_LANES.map((l, i) => ({ id: "lane" + i, x: l.x, y: l.y, r: 14 })),
  { id: "inL", x: 74, y: 822, r: 14 },
  { id: "inR", x: mx(74), y: 822, r: 14 },
  { id: "outL", x: 32, y: 850, r: 16 },
  { id: "outR", x: mx(32), y: 850, r: 16 },
  { id: "orbitTop", x: 33, y: 290, r: 17 },
  { id: "orbitLow", x: 52, y: 470, r: 17 },
  { id: "feed", x: 508, y: 250, r: 17 },
  { id: "star", x: 458, y: 520, r: 13 },
  { id: "ramp", x: 334, y: 492, r: 16 },
];

// ---- lamps ----------------------------------------------------------------------------------------

export type Lamp = { id: string; x: number; y: number; shape: "dot" | "big" | "arrow" | "tri" | "bar"; color: string; rot?: number; label?: string; size?: number };
export const RING = { x: MID, y: 742, r: 52, n: 12 };

const AMBER = "#ffb02e";
const RED = "#ff4b3e";
const GREEN = "#45e07a";
const BLUE = "#4db8ff";
const WHITE = "#fff3d6";
const VIOLET = "#c47bff";

function lamps(): Lamp[] {
  const l: Lamp[] = [];
  TOP_LANES.forEach((t, i) => l.push({ id: "lane" + i, x: t.x, y: t.y + 4, shape: "big", color: AMBER, label: "KEY"[i] }));
  for (let i = 0; i < RING.n; i++) {
    const a = (i / RING.n) * Math.PI * 2 - Math.PI / 2;
    l.push({ id: "seat" + i, x: RING.x + RING.r * Math.cos(a), y: RING.y + RING.r * Math.sin(a), shape: "dot", color: i % 3 === 0 ? RED : AMBER, size: 9 });
  }
  l.push({ id: "quest", x: RING.x, y: RING.y, shape: "big", color: VIOLET, size: 17, label: "QUEST" });
  // Shot arrows, each pointing along its shot.
  l.push({ id: "aOrbit", x: 122, y: 634, shape: "arrow", color: GREEN, rot: -32 });
  l.push({ id: "aOrbit2", x: 104, y: 606, shape: "tri", color: GREEN, rot: -32 });
  l.push({ id: "aDrop", x: 186, y: 560, shape: "arrow", color: RED, rot: -22 });
  l.push({ id: "aRamp", x: 306, y: 628, shape: "arrow", color: BLUE, rot: 12 });
  l.push({ id: "aRamp2", x: 312, y: 598, shape: "tri", color: BLUE, rot: 12 });
  l.push({ id: "aCup", x: 396, y: 520, shape: "arrow", color: VIOLET, rot: 20 });
  l.push({ id: "aBanner", x: 196, y: 420, shape: "arrow", color: AMBER, rot: -14 });
  l.push({ id: "extra", x: 414, y: 468, shape: "big", color: RED, size: 11, label: "EXTRA BALL" });
  l.push({ id: "multi", x: 428, y: 428, shape: "big", color: GREEN, size: 11, label: "SIEGE" });
  [2, 3, 4, 5].forEach((m, i) => l.push({ id: "x" + m, x: 204 + i * 32, y: 668, shape: "big", color: WHITE, size: 11, label: m + "X" }));
  DROPS.forEach((t, i) => l.push({ id: "drop" + i, x: (t.ax + t.bx) / 2 + 24, y: (t.ay + t.by) / 2 + 9, shape: "dot", color: RED, size: 8 }));
  BANNERS.forEach((t, i) => l.push({ id: "banner" + i, x: (t.ax + t.bx) / 2 + 17, y: (t.ay + t.by) / 2 + 16, shape: "dot", color: AMBER, size: 8 }));
  l.push({ id: "inL", x: 74, y: 824, shape: "bar", color: BLUE }, { id: "inR", x: mx(74), y: 824, shape: "bar", color: BLUE });
  l.push({ id: "outL", x: 32, y: 852, shape: "bar", color: RED }, { id: "outR", x: mx(32), y: 852, shape: "bar", color: RED });
  l.push({ id: "again", x: MID, y: 968, shape: "big", color: RED, size: 13, label: "SHOOT AGAIN" });
  l.push({ id: "spin", x: 33, y: 392, shape: "tri", color: GREEN, rot: 0 });
  [0, 1, 2].forEach((i) => l.push({ id: "orb" + i, x: 33, y: 318 - i * 30 + 0, shape: "dot", color: GREEN, size: 7 }));
  l.push({ id: "star", x: 458, y: 520, shape: "big", color: WHITE, size: 10 });
  l.push({ id: "feed", x: 508, y: 250, shape: "dot", color: WHITE, size: 7 });
  [0, 1, 2].forEach((i) => l.push({ id: "rampN" + i, x: 372 + i * 9, y: 548 - i * 26, shape: "dot", color: BLUE, size: 7 }));
  BUMPERS.forEach((b, i) => l.push({ id: "bumper" + i, x: b.x, y: b.y, shape: "dot", color: WHITE, size: 0 }));
  BUMPERS.forEach((b) => { for (let i = 0; i < 10; i++) l.push({ id: "gi", x: b.x + 36 * Math.cos((i / 10) * 6.283), y: b.y + 36 * Math.sin((i / 10) * 6.283), shape: "dot", color: i % 2 ? AMBER : RED, size: 3.6 }); });
  // Rows of small bulbs leading up each shot, and a second ring round the Round Table.
  const trail = (id: string, a: number[], b: number[], n: number, color: string) => {
    for (let i = 0; i < n; i++) l.push({ id, x: a[0] + ((b[0] - a[0]) * i) / (n - 1), y: a[1] + ((b[1] - a[1]) * i) / (n - 1), shape: "dot", color, size: 4.2 });
  };
  trail("tOrbit", [176, 704], [98, 588], 6, GREEN);
  trail("tDrop", [226, 640], [172, 500], 6, RED);
  trail("tRamp", [286, 700], [300, 600], 5, BLUE);
  trail("tRamp", [334, 706], [348, 606], 5, BLUE);
  trail("tCup", [352, 640], [424, 420], 8, VIOLET);
  trail("tBanner", [232, 470], [150, 330], 6, AMBER);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    l.push({ id: "gi", x: RING.x + (RING.r + 33) * Math.cos(a), y: RING.y + (RING.r + 33) * Math.sin(a), shape: "dot", color: BLUE, size: 4.4 });
  }
  for (const f of [(x: number) => x, mx]) {
    for (let i = 0; i < 3; i++) l.push({ id: "gi", x: f(74), y: 792 + i * 62 - (i === 1 ? 0 : 0), shape: "dot", color: i === 1 ? WHITE : AMBER, size: i === 1 ? 0 : 4 });
    for (let i = 0; i < 5; i++) l.push({ id: "gi", x: f(196 - i * 6), y: 900 - i * 15, shape: "dot", color: AMBER, size: 3.6 });
  }
  for (let i = 0; i < 6; i++) l.push({ id: "gi", x: 470 - i * 3, y: 440 + i * 26, shape: "dot", color: i % 2 ? RED : AMBER, size: 4 });
  for (let i = 0; i < 7; i++) l.push({ id: "gi", x: 508, y: 330 + i * 0 + 0, shape: "dot", color: WHITE, size: 0 });
  for (let d = 30; d <= 66; d += 12) l.push({ id: "gi", x: onArch(196, d)[0], y: onArch(196, d)[1], shape: "dot", color: RED, size: 4.2 });
  for (let d = 114; d <= 126; d += 12) l.push({ id: "gi", x: onArch(196, d)[0], y: onArch(196, d)[1], shape: "dot", color: RED, size: 0 });
  // General lighting: small bulbs along the arch and the lower walls, used by the light shows.
  for (let d = 196; d >= 110; d -= 14) l.push({ id: "gi", x: onArch(237, d)[0], y: onArch(237, d)[1], shape: "dot", color: WHITE, size: 5 });
  for (let d = 70; d >= 28; d -= 14) l.push({ id: "gi", x: onArch(237, d)[0], y: onArch(237, d)[1], shape: "dot", color: WHITE, size: 5 });
  for (const f of [(x: number) => x, mx]) {
    for (let i = 0; i < 4; i++) l.push({ id: "gi", x: f(110 + i * 9), y: 792 + i * 17, shape: "dot", color: WHITE, size: 5 });
    for (let i = 0; i < 4; i++) l.push({ id: "gi", x: f(84 - i * 3.6), y: 630 + i * 30, shape: "dot", color: AMBER, size: 5 });
  }
  return l;
}
export const LAMPS = lamps();

/** Solid areas no ball can be in: drawn as raised plastics, and skipped by the checking tools. */
export const SOLIDS = (() => {
  const leftIsland: number[][] = [];
  for (let d = 109.5; d <= 180; d += 5) leftIsland.push(onArch(INNER_R, d));
  leftIsland.push(I.orbitTop, I.orbitKnee, I.mouthPost, I.tip, I.notch, I.guideBottom);
  const sideBlockL = [[12, 430], [75, 600], [58, 745], [12, 745]];
  const sideBlockR = sideBlockL.map(([x, y]) => [x === 12 ? 492 : mx(x), y]);
  const cupFill = [[492, 330], [426, 362], [SAUCER.x - 20, SAUCER.y], [SAUCER.x + 16, SAUCER.y + 12], [492, 412]];
  return { leftIsland, sideBlockL, sideBlockR, cupFill, slingL: [SLINGS[0].a, SLINGS[0].b, SLINGS[0].c], slingR: [SLINGS[1].a, SLINGS[1].b, SLINGS[1].c] };
})();
