/**
 * The table, in one place. Physics and the 3D view are both built from this file, so what
 * you see is exactly what the ball hits. Units are roughly millimetres: the playfield is
 * 560 wide and 1000 long, y grows towards the player, and the ball is 24 across.
 */

export const W = 560;
export const H = 1000;
export const BALL_R = 12;

/** Centre and radii of the top arch. The channel between the two arcs carries the ball. */
export const ARCH = { cx: 280, cy: 270, outer: 260, inner: 216 };

export type WallKind = "rail" | "guide" | "stop" | "block";

/** A run of straight wall. `t` is half its thickness, `e` how bouncy it is. */
export type Wall = { pts: [number, number][]; t: number; e: number; kind: WallKind; h: number };
/** A curved wall: part of a circle from angle a0 to a1 (radians, a0 < a1, y down). */
export type Arc = { cx: number; cy: number; r: number; a0: number; a1: number; t: number; e: number; kind: WallKind; h: number };
export type Post = { x: number; y: number; r: number; e: number };
export type Bumper = { x: number; y: number; r: number; kick?: number };
/** A slingshot: the ball is kicked off the face a-b; the other two sides are plain walls. */
export type Sling = { a: [number, number]; b: [number, number]; c: [number, number]; nx: number; ny: number };
/** A target is a short plate; `n` points out of its face. */
export type Target = { ax: number; ay: number; bx: number; by: number; nx: number; ny: number; bank: "left" | "right" | "drop"; i: number };
export type Rollover = { x: number; y: number; r: number; id: string };
/** A one-way wire gate across the arch channel. A ball may only cross in direction (dx, dy). */
export type Gate = { ax: number; ay: number; bx: number; by: number; dx: number; dy: number };

const deg = (d: number) => (d * Math.PI) / 180;
const onArch = (r: number, d: number): [number, number] => [ARCH.cx + r * Math.cos(deg(d)), ARCH.cy + r * Math.sin(deg(d))];

/** The open stretch at the top of the inner arc, where the ball drops into the top lanes. */
const OPEN_L = 213;
const OPEN_R = 305;

const [rx, ry] = onArch(ARCH.inner, OPEN_R); // about (408, 87)

export const arcs: Arc[] = [
  // Outer arch, from the left wall over the top to the shooter lane.
  { cx: ARCH.cx, cy: ARCH.cy, r: ARCH.outer, a0: deg(180), a1: deg(360), t: 4, e: 0.35, kind: "rail", h: 30 },
  // Inner arcs: the left one is the inside of the orbit, the right one the inside of the launch channel.
  { cx: ARCH.cx, cy: ARCH.cy, r: ARCH.inner, a0: deg(180), a1: deg(OPEN_L), t: 3, e: 0.35, kind: "guide", h: 26 },
  { cx: ARCH.cx, cy: ARCH.cy, r: ARCH.inner, a0: deg(OPEN_R), a1: deg(360), t: 3, e: 0.35, kind: "guide", h: 26 },
];

/** The bumper pocket in the upper left. */
export const POCKET = { top: 135, door0: 300, door1: 362 };

/** Flipper pivots and the lower playfield mirror around this line. */
export const MID = 258;
const mx = (x: number) => 2 * MID - x;

export const walls: Wall[] = [
  // Outer rails.
  { pts: [[20, 1012], [20, 270]], t: 4, e: 0.4, kind: "rail", h: 30 },
  { pts: [[540, 270], [540, 1012]], t: 4, e: 0.4, kind: "rail", h: 30 },
  // Shooter lane: inner wall and the stop the ball rests on.
  { pts: [[496, 1012], [496, 270]], t: 3, e: 0.4, kind: "rail", h: 30 },
  { pts: [[496, 968], [540, 968]], t: 3, e: 0.1, kind: "stop", h: 10 },

  // The pocket: an upper-left room with its own bumpers. A ball coming over the top with
  // speed drops in through the gap above the wall stub, and leaves by the door in its
  // bottom-left corner, which opens onto the orbit lane.
  { pts: [[156, POCKET.top], [156, 190], [200, 300], [200, 420], [214, 455]], t: 3, e: 0.45, kind: "block", h: 26 },
  { pts: [[200, 336], [64, POCKET.door1]], t: 3, e: 0.3, kind: "block", h: 26 },
  { pts: [[64, 270], [64, POCKET.door0]], t: 3, e: 0.45, kind: "block", h: 26 },
  // Left block below the pocket: the left target face and both ramp rails.
  { pts: [[140, 348], [140, 420], [128, 450], [93, 506], [88, 503], [64, 440], [64, POCKET.door1]], t: 3, e: 0.45, kind: "block", h: 26 },

  // Right block: right target face, the dock lane and its cup.
  {
    pts: [[rx, ry], [404, 190], [386, 400], [420, 488], [425, 487], [448, 430], [448, 276], [455, 264], [489, 264], [496, 276]],
    t: 3, e: 0.45, kind: "block", h: 26,
  },

  // A small roof behind the drop targets, so nothing can sit on top of the bank.
  { pts: [[255, 428], [300, 410], [345, 428], [255, 428]], t: 3, e: 0.5, kind: "guide", h: 22 },

  // Top lane guides.
  { pts: [[216, 118], [216, 188]], t: 7, e: 0.5, kind: "guide", h: 24 },
  { pts: [[280, 118], [280, 188]], t: 7, e: 0.5, kind: "guide", h: 24 },
  { pts: [[344, 118], [344, 188]], t: 7, e: 0.5, kind: "guide", h: 24 },

  // Left bottom: the divider between outlane and inlane runs on into the flipper guide.
  { pts: [[61, 772], [61, 858], [160, 893]], t: 3, e: 0.3, kind: "guide", h: 24 },
  // Right bottom, mirrored.
  { pts: [[mx(61), 772], [mx(61), 858], [mx(160), 893]], t: 3, e: 0.3, kind: "guide", h: 24 },
  // A bump on each side wall. Balls sliding down the wall are turned in towards the
  // slingshot, and a ball fired up the outlane by the kicker is thrown back across the table.
  { pts: [[20, 650], [44, 700], [20, 738]], t: 3, e: 0.45, kind: "guide", h: 24 },
  { pts: [[496, 650], [mx(44), 700], [496, 738]], t: 3, e: 0.45, kind: "guide", h: 24 },
  // Under the flippers: both sides slope to the drain.
  { pts: [[20, 935], [218, 1012]], t: 3, e: 0.2, kind: "rail", h: 20 },
  { pts: [[496, 935], [mx(218), 1012]], t: 3, e: 0.2, kind: "rail", h: 20 },
];

export const slings: Sling[] = [
  { a: [101, 745], b: [148, 852], c: [101, 832], nx: 0, ny: 0 },
  { a: [mx(101), 745], b: [mx(148), 852], c: [mx(101), 832], nx: 0, ny: 0 },
];
for (const s of slings) {
  // The face normal points away from the third corner.
  const dx = s.b[0] - s.a[0];
  const dy = s.b[1] - s.a[1];
  const len = Math.hypot(dx, dy);
  let nx = dy / len;
  let ny = -dx / len;
  if ((s.c[0] - s.a[0]) * nx + (s.c[1] - s.a[1]) * ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  s.nx = nx;
  s.ny = ny;
}

export const posts: Post[] = [
  // Lane dividers and slingshot corners.
  { x: 61, y: 772, r: 6, e: 0.6 },
  { x: mx(61), y: 772, r: 6, e: 0.6 },
  ...slings.flatMap((s) => [s.a, s.b, s.c].map(([x, y]) => ({ x, y, r: 5, e: 0.6 }))),
  // Tips of the two blocks and the ramp mouth.
  { x: 91, y: 507, r: 6, e: 0.6 },
  { x: 423, y: 490, r: 6, e: 0.6 },
  { x: 214, y: 455, r: 5, e: 0.6 },
  { x: 128, y: 450, r: 5, e: 0.6 },
  { x: 386, y: 400, r: 5, e: 0.6 },
  // Pocket: the top of the wall stub and both sides of the door.
  { x: 156, y: POCKET.top, r: 5, e: 0.6 },
  { x: 64, y: POCKET.door0, r: 5, e: 0.6 },
];

export const bumpers: Bumper[] = [
  { x: 256, y: 272, r: 24 },
  { x: 344, y: 272, r: 24 },
  { x: 300, y: 348, r: 24 },
  // The pocket's own group.
  { x: 146, y: 222, r: 16, kick: 0.55 },
  { x: 120, y: 292, r: 16, kick: 0.55 },
];

function plate(ax: number, ay: number, bx: number, by: number, towards: [number, number], bank: Target["bank"], i: number): Target {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  let nx = dy / len;
  let ny = -dx / len;
  if ((towards[0] - ax) * nx + (towards[1] - ay) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { ax, ay, bx, by, nx, ny, bank, i };
}

/** Three plates along a wall face, standing a little proud of it. */
function bank(a: [number, number], b: [number, number], towards: [number, number], name: "left" | "right"): Target[] {
  const out: Target[] = [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  for (let i = 0; i < 3; i++) {
    const c = 0.19 + i * 0.31;
    const half = Math.min(11, len * 0.13) / len;
    const p = plate(a[0] + dx * (c - half), a[1] + dy * (c - half), a[0] + dx * (c + half), a[1] + dy * (c + half), towards, name, i);
    // Stand 5 off the wall.
    p.ax += p.nx * 5; p.ay += p.ny * 5; p.bx += p.nx * 5; p.by += p.ny * 5;
    out.push(p);
  }
  return out;
}

export const targets: Target[] = [
  ...bank([128, 450], [93, 506], [300, 900], "left"),
  ...bank([386, 400], [420, 488], [220, 900], "right"),
];

/** Drop targets across the middle, facing the player. */
export const drops: Target[] = [0, 1, 2].map((i) => plate(259 + i * 28, 436, 285 + i * 28, 436, [300, 900], "drop", i));

export const TOP_LANES = [184, 248, 312, 376];
export const rollovers: Rollover[] = [
  ...TOP_LANES.map((x, i) => ({ x, y: 156, r: 13, id: `top${i}` })),
  { x: 41, y: 830, r: 13, id: "outL" },
  { x: 81, y: 800, r: 13, id: "inL" },
  { x: mx(81), y: 800, r: 13, id: "inR" },
  { x: mx(41), y: 830, r: 13, id: "outR" },
];

const [glax, glay] = onArch(ARCH.inner, OPEN_L);
const [glbx, glby] = onArch(ARCH.outer, OPEN_L);
const [grax, gray] = onArch(ARCH.inner, OPEN_R);
const [grbx, grby] = onArch(ARCH.outer, OPEN_R);
export const gates: Gate[] = [
  // Left gate: the orbit may come up through it, nothing goes back down.
  { ax: glax, ay: glay, bx: glbx, by: glby, dx: Math.cos(deg(OPEN_L + 90)), dy: Math.sin(deg(OPEN_L + 90)) },
  // Right gate: a launched ball passes, nothing falls into the shooter lane.
  { ax: grax, ay: gray, bx: grbx, by: grby, dx: Math.cos(deg(OPEN_R - 90)), dy: Math.sin(deg(OPEN_R - 90)) },
];

/** Orbit spinner: a ball crossing this height inside the left lane spins it. */
export const SPINNER = { x: 42.5, y: 400, half: 17 };
/** The dock: a saucer at the top of the right lane. */
export const DOCK = { x: 472, y: 292, r: 13 };
/** Outlane kickers. When lit they fire the ball straight back up the wall. */
export const KICKBACKS = [
  { x: 41, y: 905, lane: 58 },
  { x: mx(41), y: 905, lane: mx(58) },
];
export const PLUNGER = { x: 517.5, y: 953 };

export const FLIPPERS = [
  { x: 170, y: 905, len: 72, r0: 10, r1: 6, rest: deg(30), up: deg(-27), dir: -1 },
  { x: mx(170), y: 905, len: 72, r0: 10, r1: 6, rest: deg(150), up: deg(207), dir: 1 },
];

/**
 * The wire ramp. A ball that gets up the mouth rides this path above the table and is set
 * down in the right inlane. Points are [x, y, height].
 */
export const RAMP_MOUTH = { x0: 152, x1: 188, y: 372 };
const WIRE_X = 435;
function buildRamp(): [number, number, number][] {
  const p: [number, number, number][] = [];
  const top = 54;
  p.push([170, 372, 21.6], [170, 330, 37.8], [170, 288, top]);
  for (let a = 190; a <= 270; a += 10) p.push([230 + 60 * Math.cos(deg(a)), 288 + 60 * Math.sin(deg(a)), top]);
  p.push([WIRE_X - 60, 228, top - 4]);
  for (let a = 280; a <= 360; a += 10) p.push([WIRE_X - 60 + 60 * Math.cos(deg(a)), 288 + 60 * Math.sin(deg(a)), top - 5]);
  p.push([WIRE_X, 520, top - 12], [WIRE_X, 690, top - 20], [WIRE_X, 722, 14], [WIRE_X, 742, 0]);
  return p;
}
export const RAMP = buildRamp();
/** The dock pops the ball straight up onto the same wire, which carries it to the right inlane. */
export const DOCK_WIRE: [number, number, number][] = [
  [472, 292, 0], [472, 292, 46], [458, 320, 47], [WIRE_X, 356, 47],
  ...RAMP.filter((p) => p[0] === WIRE_X && p[1] > 356),
];

/** Lamps set into the playfield. The rules switch them by id; the view draws them. */
export type Lamp = { id: string; x: number; y: number; shape: "dot" | "arrow" | "bar"; color: string; rot?: number; size?: number; label?: string };
const ring = (n: number, cx: number, cy: number, r: number, id: string, color: string): Lamp[] =>
  Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { id: `${id}${i}`, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), shape: "dot" as const, color, size: 8 };
  });

export const RING = { x: MID, y: 700, r: 78, n: 12 };
export const lamps: Lamp[] = [
  ...TOP_LANES.map((x, i) => ({ id: `top${i}`, x, y: 208, shape: "dot" as const, color: "#ffd24a", size: 9, label: "STAR"[i] })),
  ...ring(RING.n, RING.x, RING.y, RING.r, "prog", "#4ff0c8"),
  ...ring(3, RING.x, RING.y, 34, "mis", "#ff5fa8").map((l, i) => ({ ...l, size: 10, x: RING.x - 36 + i * 36, y: RING.y })),
  ...drops.map((d, i) => ({ id: `drop${i}`, x: (d.ax + d.bx) / 2, y: 462, shape: "arrow" as const, color: "#ff5fa8", rot: 0, size: 9 })),
  { id: "ramp", x: 184, y: 500, shape: "arrow", color: "#58c8ff", rot: -16, size: 15 },
  { id: "orbit", x: 60, y: 548, shape: "arrow", color: "#b68cff", rot: -6, size: 15 },
  { id: "dock", x: 452, y: 536, shape: "arrow", color: "#ffb43a", rot: 10, size: 15 },
  ...[0, 1, 2].map((i) => ({ id: `orb${i}`, x: SPINNER.x, y: 360 - i * 34, shape: "dot" as const, color: "#b68cff", size: 6 })),
  ...[0, 1, 2].map((i) => ({ id: `dk${i}`, x: DOCK.x, y: 440 - i * 34, shape: "dot" as const, color: "#ffb43a", size: 6 })),
  ...[0, 1, 2].map((i) => ({ id: `rc${i}`, x: 180 - i * 4, y: 478 - i * 13, shape: "dot" as const, color: "#58c8ff", size: 5 })),
  { id: "extra", x: 432, y: 600, shape: "dot", color: "#ff5a4a", size: 8 },
  { id: "multi", x: 444, y: 630, shape: "dot", color: "#58ff7a", size: 8 },
  ...targets.map((t) => ({
    id: `${t.bank}${t.i}`,
    x: (t.ax + t.bx) / 2 + t.nx * 20,
    y: (t.ay + t.by) / 2 + t.ny * 20,
    shape: "dot" as const,
    color: t.bank === "left" ? "#58c8ff" : "#ffb43a",
    size: 7,
  })),
  { id: "kickL", x: 41, y: 872, shape: "arrow", color: "#ffe14a", rot: 0, size: 11 },
  { id: "kickR", x: mx(41), y: 872, shape: "arrow", color: "#ffe14a", rot: 0, size: 11 },
  { id: "inL", x: 81, y: 826, shape: "dot", color: "#58c8ff", size: 7 },
  { id: "inR", x: mx(81), y: 826, shape: "dot", color: "#58c8ff", size: 7 },
  ...[2, 3, 4, 5].map((m, i) => ({ id: `x${m}`, x: MID - 63 + i * 42, y: 585, shape: "dot" as const, color: "#ff8a3a", size: 10, label: `${m}X` })),
  { id: "save", x: MID, y: 968, shape: "dot", color: "#58ff7a", size: 11 },
];

function arcPts(r: number, d0: number, d1: number, n = 14): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => onArch(r, d0 + ((d1 - d0) * i) / n));
}
/** The two solid blocks as closed outlines, for the view to cap with plastics. */
export const blocks: [number, number][][] = [
  [[200, 336], [200, 345], [140, 345], [140, 420], [128, 450], [93, 506], [88, 503], [64, 440], [64, POCKET.door1]],
  [...arcPts(ARCH.inner, OPEN_R, 360), [496, 276], [489, 264], [455, 264], [448, 276], [448, 430], [425, 487], [420, 488], [386, 400], [404, 190]],
];
/** The ramp's floor: a ball in the mouth climbs from the table up to the wire. */
export const RAMP_FLOOR = { x0: 140, x1: 200, y0: 428, y1: 288, top: 54 };
export function rampLift(x: number, y: number) {
  const f = RAMP_FLOOR;
  if (x < f.x0 || x > f.x1 || y > f.y0 || y < RAMP_MOUTH.y - 2) return 0;
  return ((f.y0 - y) / (f.y0 - f.y1)) * f.top;
}
