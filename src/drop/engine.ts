/**
 * The rules and physics for the drop game. No browser code here, so it can run headless.
 *
 * The playfield is a 600 x 600 square, y pointing down. The ball is dropped from a carriage
 * on the top rail at a chosen spot and speed, falls through the blocks, and two paddles at
 * the bottom keep it in play until it slips between them.
 */

export type Vec = { x: number; y: number };

export const FIELD = 600;
export const BALL_R = 9;
export const BALLS_PER_GAME = 3;
export const DRAIN_Y = FIELD + 30;
export const RAIL_Y = 26;
export const MIN_SPEED = 60;
export const MAX_SPEED = 1100;

const GRAVITY = 820;
const MAX_V = 1500;
const STEP = 1 / 120;
const SUBSTEPS = 4;
const CELL = 40;

export type BlockKind = "crack" | "steel" | "kick" | "wall";

export interface Block {
  kind: BlockKind;
  pts: Vec[];
  cx: number;
  cy: number;
  size: number;
  hp: number;
  maxHp: number;
  /** Seconds of hit flash left. */
  flash: number;
  /** Seconds before another hit counts. */
  cool: number;
  alive: boolean;
  /** A seed for drawing it. */
  seed: number;
  /** Crack blocks: the order their pieces break off in. */
  order: number[];
  /** Crack blocks come as squares, circles or triangles. */
  shape?: Shape;
}

/** A broken-off piece of a block, falling away. Only for show. */
export interface Shard {
  pts: Vec[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
}

/** A patch of slime: the ball drags through it. */
export interface Slime {
  x: number;
  y: number;
  r: number;
  seed: number;
}

const SLIME_DRAG = 3.2;

/** The onboarding, one step at a time. Each step ends when the player does what it asks. */
export const COACH = [
  { id: "slide", text: "Hold F to slide the ball. Let go where you want it." },
  { id: "speed", text: "Up and down arrows set the speed." },
  { id: "drop", text: "Space drops it. M swaps to the corner shooter." },
  { id: "paddles", text: "A flips the left paddle. D or L flips the right." },
  { id: "done", text: "Glue grabs the ball: mash Space to break free." },
] as const;
export type CoachId = (typeof COACH)[number]["id"];

/** A patch of glue: the ball sticks fast, and only mashing Space works it loose. */
export interface Glue {
  x: number;
  y: number;
  r: number;
  seed: number;
}
/** Presses it takes to break free, and how fast the struggle fades between presses. */
export const GLUE_NEED = 24;
const GLUE_DECAY = 4.5;
/** The ball stuck in glue: where it sits, and how far its struggle has got. */
export interface Stuck {
  glue: Glue;
  x: number;
  y: number;
  meter: number;
  /** Seconds since the last press, for the jiggle. */
  kick: number;
  time: number;
}

/**
 * The ramps: a curved lane in each top corner, between the rounded wall and an inner rail.
 * Given for the left one; the right one is its mirror image.
 */
export const RAMP = { cx: 100, cy: 100, outer: 100, inner: 72, from: 195, to: 255 };
export const RAMP_SIDES = [-1, 1] as const;
/** The windmill: a bar turning on a hub near the top. */
export const WINDMILL = { x: 420, y: 56, half: 22, r: 4, omega: 2.6 };
/** The corner shooter, on top of the right guide: fires the ball up and to the left. */
export const SHOOTER = { x: 584, y: 418, maxAngle: 50 };

/** A wind turbine: three spinning blades, and a stream of air blowing away from it. */
export interface Turbine {
  x: number;
  y: number;
  len: number;
  r: number;
  omega: number;
  angle: number;
  hit: number;
  /** Which way the wind blows: -1 left, 1 right. */
  dir: -1 | 1;
  wind: { x0: number; x1: number; y0: number; y1: number };
  force: number;
  /** A fan set into the side wall: it only blows, with no blades for the ball to hit. */
  wall?: boolean;
}

function turbine(x: number, y: number, len: number, dir: -1 | 1, reach: number): Turbine {
  const x0 = dir < 0 ? x - len - reach : x + len;
  const x1 = dir < 0 ? x - len : x + len + reach;
  return { x, y, len, r: 3.5, omega: 5 * -dir, angle: 0, hit: 9, dir, wind: { x0, x1, y0: y - 18, y1: y + 18 }, force: 520 };
}

/** A fan in the left (dir 1) or right (dir -1) wall, blowing across the field. */
function wallFan(y: number, dir: -1 | 1): Turbine {
  const x = dir > 0 ? 6 : FIELD - 6;
  return { ...turbine(x, y, 10, dir, 200), wall: true, omega: 11 * -dir, force: 560 };
}
/** Heights a wall fan may sit at: clear of the ramps, the gates, the wall targets and the guides. */
const WALL_FAN_YS: Record<"-1" | "1", [number, number]> = { "1": [292, 396], "-1": [124, 232] };

/** A magnet: pulls the ball toward its center, never hard enough to hold it against gravity. */
export interface Magnet { x: number; y: number; r: number; pull: number }
/** The vault: a square hole that grabs the ball, holds it, then fires it back out. */
export interface Vault { x: number; y: number; hold: number; cool: number; flash: number }
/** A spinner: a flat plate on a vertical axle. A ball passing through spins it. */
export interface Spinner { x: number; y: number; half: number; angle: number; spin: number; turned: number }
/** A letter of SPLIT lying on the field, to pick up. */
export interface Letter { i: number; x: number; y: number }
export const WORD = "SPLIT";
/** Wall targets on the left: knock all three down for an extra ball. */
export const TARGET_YS = [150, 182, 214];
export const TARGET = { w: 7, h: 22 };

/** Cells the fixed pieces sit on, kept clear of random extras. */
const RESERVED = ["9,1", "10,1", "11,1", "12,8", "13,8", "12,9", "13,9", "1,2", "2,2", "1,1", "2,1", "12,2", "13,2", "12,1", "13,1"];

/**
 * The pieces a crack block is cut into, one per hit, around its center.
 * 1: whole. 2: two triangles. 3: a half and two quarters. 4: four quarters.
 */
export type Shape = "square" | "circle" | "triangle";

/** A crack block's outline around its center, for each shape. */
export function shapeOutline(shape: Shape): Vec[] {
  if (shape === "circle") {
    return Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * Math.PI * 2;
      return { x: Math.cos(a) * 17, y: Math.sin(a) * 17 };
    });
  }
  if (shape === "triangle") {
    // Pointing up, its middle on the cell's center.
    return [{ x: 0, y: -19 }, { x: 19, y: 14 }, { x: -19, y: 14 }];
  }
  return [{ x: -16, y: -16 }, { x: 16, y: -16 }, { x: 16, y: 16 }, { x: -16, y: 16 }];
}

/** Pull a piece in toward its own middle, to open a gap between neighbors. */
function shrink(pts: Vec[], by: number): Vec[] {
  const cx = pts.reduce((t, p) => t + p.x, 0) / pts.length;
  const cy = pts.reduce((t, p) => t + p.y, 0) / pts.length;
  return pts.map((p) => {
    const d = Math.hypot(p.x - cx, p.y - cy) || 1;
    return { x: p.x - ((p.x - cx) / d) * by, y: p.y - ((p.y - cy) / d) * by };
  });
}

/**
 * Split tiles: a crack block is cut into one piece per hit it takes, given around its center.
 * Squares cut into triangles and rectangles, circles into pie slices, triangles into smaller
 * triangles.
 */
export function tilePieces(maxHp: number, shape: Shape = "square"): Vec[][] {
  if (shape === "circle") {
    const out = shapeOutline("circle");
    if (maxHp <= 1) return [out];
    const per = out.length / maxHp;
    return Array.from({ length: maxHp }, (_, k) => {
      const arc: Vec[] = [];
      for (let i = Math.round(k * per); i <= Math.round((k + 1) * per); i++) arc.push(out[i % out.length]);
      return shrink([{ x: 0, y: 0 }, ...arc], 1.6);
    });
  }
  if (shape === "triangle") {
    const [a, b, c] = shapeOutline("triangle");
    const mid = (p: Vec, q: Vec) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const o = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
    if (maxHp <= 1) return [[a, b, c]];
    if (maxHp === 2) return [shrink([a, mid(b, c), c], 1.4), shrink([a, b, mid(b, c)], 1.4)];
    if (maxHp === 3) return [shrink([a, b, o], 1.4), shrink([b, c, o], 1.4), shrink([c, a, o], 1.4)];
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    return [shrink([a, ab, ca], 1.4), shrink([ab, b, bc], 1.4), shrink([ca, bc, c], 1.4), shrink([ab, bc, ca], 1.4)];
  }
  return squarePieces(maxHp);
}

function squarePieces(maxHp: number, half = 16, gap = 1.5): Vec[][] {
  const h = half;
  const g = gap;
  const rect = (x0: number, y0: number, x1: number, y1: number) => [
    { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 },
  ];
  if (maxHp <= 1) return [rect(-h, -h, h, h)];
  if (maxHp === 2)
    return [
      [{ x: -h, y: -h }, { x: h - 2 * g, y: -h }, { x: -h, y: h - 2 * g }],
      [{ x: h, y: -h + 2 * g }, { x: h, y: h }, { x: -h + 2 * g, y: h }],
    ];
  if (maxHp === 3) return [rect(-h, -h, -g, h), rect(g, -h, h, -g), rect(g, g, h, h)];
  return [rect(-h, -h, -g, -g), rect(g, -h, h, -g), rect(g, g, h, h), rect(-h, g, -g, h)];
}

export interface Gate {
  label: "A" | "B";
  x: number;
  y: number;
  size: number;
  flash: number;
}

/** A round bumper: kicks the ball away from its center. */
export interface Bumper {
  x: number;
  y: number;
  r: number;
  flash: number;
  cool: number;
}

/** A rope strung between two posts. It gives under the ball and springs it back. */
export interface Rope {
  a: Vec;
  b: Vec;
  /** Where along the rope it was last hit, 0 to 1. */
  t: number;
  /** Which way it bends, and how far right now. */
  nx: number;
  ny: number;
  bend: number;
  /** Seconds since the last hit, for the wobble. */
  since: number;
}

/** A rule change rolled for each ball. */
export interface Twist {
  name: string;
  /** Score multiplier. */
  mult: number;
  gravity: number;
  slider: number;
}

export const TWISTS: Twist[] = [
  { name: "No twist", mult: 1, gravity: 1, slider: 1 },
  { name: "Double score", mult: 2, gravity: 1, slider: 1 },
  { name: "Light ball", mult: 1, gravity: 0.68, slider: 1 },
  { name: "Heavy ball", mult: 1.5, gravity: 1.3, slider: 1 },
  { name: "Fast slider", mult: 1.5, gravity: 1, slider: 2.4 },
  { name: "Still slider", mult: 1, gravity: 1, slider: 0 },
];

export interface Paddle {
  side: -1 | 1;
  px: number;
  py: number;
  len: number;
  r: number;
  angle: number;
  rest: number;
  up: number;
  omega: number;
  pressed: boolean;
}

export interface Slider {
  x: number;
  y: number;
  w: number;
  h: number;
  min: number;
  max: number;
  vx: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Vec[];
}

export type Phase = "aim" | "play" | "drain" | "over";

export type GameEvent =
  | { type: "drop" }
  | { type: "hit"; kind: BlockKind; speed: number }
  | { type: "crack" }
  | { type: "gate" }
  | { type: "bumper" }
  | { type: "rope"; speed: number }
  | { type: "paddle"; speed: number }
  | { type: "drain" }
  | { type: "wave" }
  | { type: "over" }
  /** Smaller moments, for sound. */
  | { type: "fx"; name: "glue" | "mash" | "free" | "ramp" | "vault" | "vaultOut" | "letter" | "split" | "target" | "extra" | "spin" | "shoot" };

/**
 * Block maps, 15 cells of 40 across, starting at row 2 (y = 80).
 * . empty   1 2 3 crack block with that many hits   S steel   K kick diamond   A B transfer gates   L slime
 */
const WAVES: string[][] = [
  [
    "...............",
    "..2..1...1..2..",
    ".K.....3.....K.",
    "...1..2.2..1...",
    "A.....S.S....LB",
    "..2.........2..",
    "......K.K......",
  ],
  [
    "..1.1.1.1.1.1..",
    "...............",
    ".2.K..2.2..K.2.",
    "...............",
    "AL.S..3.3..S..B",
    "...............",
    "..2..K...K.2...",
  ],
  [
    ".3...2...2...3.",
    "...K.......K...",
    ".2...S.3.S...2.",
    ".......L.......",
    "A.2...K.K...2.B",
    "......2.2......",
    "...S.......S...",
  ],
];

function square(cx: number, cy: number, half: number): Vec[] {
  return [
    { x: cx - half, y: cy - half },
    { x: cx + half, y: cy - half },
    { x: cx + half, y: cy + half },
    { x: cx - half, y: cy + half },
  ];
}

function diamond(cx: number, cy: number, half: number): Vec[] {
  return [
    { x: cx, y: cy - half },
    { x: cx + half, y: cy },
    { x: cx, y: cy + half },
    { x: cx - half, y: cy },
  ];
}

function wall(pts: Vec[]): Block {
  return { kind: "wall", pts, cx: 0, cy: 0, size: 0, hp: 0, maxHp: 0, flash: 0, cool: 0, alive: true, seed: 0, order: [] };
}

/** The fixed frame: side walls, top, and the two guides that lead down to the paddles. */
export const GUIDE_L: Vec[] = [
  { x: 0, y: 430 },
  { x: 206, y: 516 },
  { x: 206, y: 660 },
  { x: 0, y: 660 },
];
export const GUIDE_R: Vec[] = GUIDE_L.map((p) => ({ x: FIELD - p.x, y: p.y })).reverse();

function frame(): Block[] {
  return [
    wall([{ x: -60, y: -60 }, { x: 0, y: -60 }, { x: 0, y: 700 }, { x: -60, y: 700 }]),
    wall([{ x: FIELD, y: -60 }, { x: FIELD + 60, y: -60 }, { x: FIELD + 60, y: 700 }, { x: FIELD, y: 700 }]),
    wall([{ x: -60, y: -60 }, { x: FIELD + 60, y: -60 }, { x: FIELD + 60, y: 0 }, { x: -60, y: 0 }]),
    wall(GUIDE_L),
    wall(GUIDE_R),
  ];
}

function closestOnSegment(p: Vec, a: Vec, b: Vec): Vec {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

function inside(p: Vec, pts: Vec[]) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Push a circle out of a polygon. Returns the outward normal and depth, or null if apart. */
function circlePolygon(c: Vec, r: number, pts: Vec[]) {
  let best: Vec | null = null;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const q = closestOnSegment(c, pts[i], pts[(i + 1) % pts.length]);
    const d = Math.hypot(c.x - q.x, c.y - q.y);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  if (!best) return null;
  const isIn = inside(c, pts);
  if (!isIn && bestD >= r) return null;
  let nx = c.x - best.x;
  let ny = c.y - best.y;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  if (isIn) {
    nx = -nx;
    ny = -ny;
    return { nx, ny, depth: r + bestD };
  }
  return { nx, ny, depth: r - bestD };
}

/** A small deterministic random source, so a sim can replay a game. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export class Game {
  phase: Phase = "aim";
  /** Drop point along the rail, 0 (left) to 1 (right). */
  aim = 0.5;
  /** Launch speed, 0 to 1. */
  power = 0.45;
  ball: Ball = { x: 0, y: 0, vx: 0, vy: 0, trail: [] };
  blocks: Block[] = [];
  gates: Gate[] = [];
  bumpers: Bumper[] = [];
  slimes: Slime[] = [];
  /** The wave's own slime; roll() adds random patches to these. */
  private mapSlimes: Slime[] = [];
  shards: Shard[] = [];
  /** The windmill bar's angle, in radians, and seconds since it was last hit. */
  windmill = 0;
  windmillHit = 9;
  /** The fixed turbine on the right, then this round's random ones. */
  turbines: Turbine[] = [turbine(548, 344, 22, -1, 214)];
  /** Per ramp (left, right): seconds since its last run, for its lights. */
  rampLit = [9, 9];
  /** Per ramp: where the ball came into the lane, the side wall or the top, or null when not in it. */
  private rampFrom: ("side" | "top" | null)[] = [null, null];
  /** Drop from the top rail, or shoot from the bottom-right corner. */
  mode: "drop" | "shoot" = "drop";
  /** Whether the ball is in the wind right now. */
  windy = false;
  /** Whether the ball is in slime right now. */
  slimed = false;
  glues: Glue[] = [];
  /** Held F: the drop point (or the shot angle) slides back and forth. */
  sliding = false;
  private slideDir: -1 | 1 = 1;
  /** The onboarding step on show, or null once it is done or skipped. */
  coach: number | null = null;
  /** Seconds the current onboarding step has been on show. */
  coachT = 0;
  /** Which paddles the player has tried during the paddle step. */
  private tried = [false, false];
  /** Set while the ball is stuck in glue. */
  stuck: Stuck | null = null;
  /** Seconds before glue can grab the ball again, after it breaks free. */
  private glueCool = 0;
  /** Floating score numbers, for show. */
  pops: { x: number; y: number; points: number; life: number }[] = [];
  /** Expanding hit marks, for show. Bigger points make bigger rings. */
  rings: { x: number; y: number; size: number; life: number }[] = [];
  /** Seconds of screen shake left, after a big hit. */
  shake = 0;
  /** Set when the player prefers reduced motion: no shake. */
  calm = false;
  magnets: Magnet[] = [];
  vault: Vault | null = null;
  spinners: Spinner[] = [];
  letters: Letter[] = [];
  /** Which SPLIT letters are collected. All five doubles scoring for the rest of the ball. */
  got = [false, false, false, false, false];
  /** Score multiplier from a finished SPLIT, for this ball. */
  splitMult = 1;
  /** Which wall targets are standing. */
  targets = [true, true, true];
  targetFlash = [0, 0, 0];
  /** Balls earned on top of the three, from the wall targets. */
  extraBalls = 0;
  get ballsTotal() {
    return BALLS_PER_GAME + this.extraBalls;
  }
  ropes: Rope[] = [];
  twist: Twist = TWISTS[0];
  /** Grid cells the wave's map leaves empty, as "col,row". */
  private freeCells = new Set<string>();
  paddles: [Paddle, Paddle];
  slider: Slider = { x: 260, y: 388, w: 80, h: 10, min: 90, max: 430, vx: 90 };
  score = 0;
  best = 0;
  ballNo = 1;
  wave = 1;
  cracked = 0;
  message = "Set the drop, then press Space";
  messageT = 0;
  events: GameEvent[] = [];
  time = 0;
  private stillT = 0;
  /** Where the ball was when stillT started counting. */
  private anchor: Vec = { x: 0, y: 0 };
  /** Seconds the ball has ridden on top of the slider. */
  private rideT = 0;
  private drainT = 0;
  private gateCool = 0;
  private acc = 0;
  private rand: () => number;

  constructor(seed = Date.now()) {
    this.rand = rng(seed);
    this.paddles = [this.paddle(-1), this.paddle(1)];
    this.build();
    this.roll();
  }

  private paddle(side: -1 | 1): Paddle {
    const rest = (30 * Math.PI) / 180;
    const up = (-28 * Math.PI) / 180;
    const base = side < 0 ? 0 : Math.PI;
    // Mirror the right paddle: its angles run the other way around.
    const a = (deg: number) => (side < 0 ? base + deg : base - deg);
    return {
      side,
      px: side < 0 ? 206 : FIELD - 206,
      py: 528,
      len: 72,
      r: 8,
      angle: a(rest),
      rest: a(rest),
      up: a(up),
      omega: 0,
      pressed: false,
    };
  }

  /** In shoot mode: the shot's direction, from straight up (aim 0) to up and to the left. */
  get shotDir() {
    const a = (this.aim * SHOOTER.maxAngle * Math.PI) / 180;
    return { x: -Math.sin(a), y: -Math.cos(a) };
  }

  setMode(mode: "drop" | "shoot") {
    if (this.phase !== "aim" || this.mode === mode) return;
    this.mode = mode;
    // Start a shot straight-ish up, and a drop in the middle.
    this.aim = mode === "shoot" ? 0.15 : 0.5;
    this.say(mode === "shoot" ? "Set the shot, then press Space" : "Set the drop, then press Space");
  }

  get dropX() {
    const lo = BALL_R + 6;
    return lo + (FIELD - 2 * lo) * this.aim;
  }

  get dropSpeed() {
    return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * this.power;
  }

  /** Lay out the blocks for the current wave. */
  build() {
    const map = WAVES[(this.wave - 1) % WAVES.length];
    const extra = Math.floor((this.wave - 1) / WAVES.length);
    this.blocks = frame();
    this.gates = [];
    this.mapSlimes = [];
    this.shards = [];
    this.freeCells.clear();
    map.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === "." && c > 0 && c < row.length - 1 && !RESERVED.includes(`${c},${r + 2}`)) this.freeCells.add(`${c},${r + 2}`);
        const cx = c * CELL + CELL / 2;
        const cy = (r + 2) * CELL + CELL / 2;
        const seed = Math.floor(this.rand() * 1e9);
        if (ch >= "1" && ch <= "3") {
          const hp = Math.min(4, Number(ch) + extra);
          // Half the crack blocks are squares; the rest are circles or triangles.
          const roll = this.rand();
          const shape: Shape = roll < 0.5 ? "square" : roll < 0.75 ? "circle" : "triangle";
          const pts = shapeOutline(shape).map((p) => ({ x: cx + p.x, y: cy + p.y }));
          this.blocks.push({ kind: "crack", shape, pts, cx, cy, size: 34, hp, maxHp: hp, flash: 0, cool: 0, alive: true, seed, order: this.shuffle(hp) });
        } else if (ch === "S") {
          this.blocks.push({ kind: "steel", pts: square(cx, cy, 15), cx, cy, size: 30, hp: 0, maxHp: 0, flash: 0, cool: 0, alive: true, seed, order: [] });
        } else if (ch === "K") {
          this.blocks.push({ kind: "kick", pts: diamond(cx, cy, 17), cx, cy, size: 34, hp: 0, maxHp: 0, flash: 0, cool: 0, alive: true, seed, order: [] });
        } else if (ch === "L") {
          this.mapSlimes.push({ x: cx, y: cy, r: 32, seed });
        } else if (ch === "A" || ch === "B") {
          this.gates.push({ label: ch, x: ch === "A" ? 24 : FIELD - 24, y: cy, size: 30, flash: 0 });
        }
      }
    });
  }

  /**
   * Scatter this round's extras over empty cells: two or three round bumpers and one or two
   * ropes, never on a block, a gate, or the ball. Called for every ball and every wave.
   */
  roll(avoid?: Vec) {
    const r = this.rand;
    const free = new Set(this.freeCells);
    const cellFree = (c: number, row: number) => free.has(`${c},${row}`);
    const center = (c: number, row: number) => ({ x: c * CELL + CELL / 2, y: row * CELL + CELL / 2 });
    const clearOfBall = (p: Vec) => !avoid || Math.hypot(p.x - avoid.x, p.y - avoid.y) > 60;
    const take = (c: number, row: number) => {
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) free.delete(`${c + dc},${row + dr}`);
    };
    const shuffled = [...free].map((k) => k.split(",").map(Number) as [number, number]).sort(() => r() - 0.5);

    // The vault, a magnet, spinners and letters go first, before slime and turbines claim the room.
    const pick = (ok: (c: number, row: number) => boolean) => {
      for (const [c, row] of shuffled) if (ok(c, row)) return [c, row] as const;
      return null;
    };

    this.vault = null;
    const v = pick((c, row) => cellFree(c, row) && clearOfBall(center(c, row)) && row <= 8);
    if (v) {
      this.vault = { ...center(v[0], v[1]), hold: 0, cool: 0, flash: 0 };
      take(v[0], v[1]);
    }

    this.magnets = [];
    const mg = pick((c, row) => cellFree(c, row) && clearOfBall(center(c, row)) && row >= 3 && row <= 8);
    if (mg) {
      this.magnets.push({ ...center(mg[0], mg[1]), r: 58, pull: 720 });
      take(mg[0], mg[1]);
    }

    this.spinners = [];
    for (let k = 0; k < 2; k++) {
      const sp = pick((c, row) => cellFree(c, row) && cellFree(c, row - 1) && cellFree(c, row + 1) && clearOfBall(center(c, row)));
      if (!sp) break;
      this.spinners.push({ ...center(sp[0], sp[1]), half: 17, angle: 0, spin: 0, turned: 0 });
      take(sp[0], sp[1]);
    }

    // The letters of SPLIT still to collect, each on its own free cell.
    this.letters = [];
    for (let i = 0; i < WORD.length; i++) {
      if (this.got[i]) continue;
      const lt = pick((c, row) => cellFree(c, row) && clearOfBall(center(c, row)));
      if (!lt) break;
      this.letters.push({ i, ...center(lt[0], lt[1]) });
      free.delete(`${lt[0]},${lt[1]}`);
    }

    this.ropes = [];
    const wantR = 1 + Math.floor(r() * 2);
    for (const [c, row] of shuffled) {
      if (this.ropes.length >= wantR) break;
      // Two or three cells long, flat or tipped one cell up or down.
      const span = 2 + Math.floor(r() * 2);
      const tip = Math.floor(r() * 3) - 1;
      const cells: [number, number][] = [];
      for (let i = 0; i <= span; i++) cells.push([c + i, row + Math.round((tip * i) / span)]);
      if (!cells.every(([cc, rr]) => cellFree(cc, rr))) continue;
      const a = center(c, row);
      const b = center(c + span, row + tip);
      // Walk the rope itself, with a ball's width of room either side, so it never runs tight past a block.
      let roomy = true;
      for (let k = 0; k <= 1 && roomy; k += 0.05) {
        const px = a.x + (b.x - a.x) * k;
        const py = a.y + (b.y - a.y) * k;
        for (const [ox, oy] of [[0, 0], [0, 18], [0, -18], [18, 0], [-18, 0]]) {
          if (!cellFree(Math.floor((px + ox) / CELL), Math.floor((py + oy) / CELL))) roomy = false;
        }
      }
      if (!roomy) continue;
      if (!clearOfBall(a) || !clearOfBall(b) || !clearOfBall({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) continue;
      this.ropes.push({ a, b, t: 0.5, nx: 0, ny: 1, bend: 0, since: 9 });
      for (const [cc, rr] of cells) take(cc, rr);
    }

    // Fans: one in each side wall, then two or three more turbines on empty patches, blowing toward the middle.
    this.turbines = [this.turbines[0]];
    // A fan in each side wall, at a new height every ball.
    for (const dir of [1, -1] as const) {
      const [lo, hi] = WALL_FAN_YS[String(dir) as "1" | "-1"];
      this.turbines.push(wallFan(lo + r() * (hi - lo), dir));
    }
    const fixedCount = this.turbines.length;
    const wantT = fixedCount + 2 + Math.floor(r() * 2);
    for (const [c, row] of shuffled) {
      if (this.turbines.length >= wantT) break;
      // It needs its own cell and one clear neighbor on each side, across or up and down, so the blades have room to turn.
      const open = cellFree(c, row) && ((cellFree(c - 1, row) && cellFree(c + 1, row)) || (cellFree(c, row - 1) && cellFree(c, row + 1)));
      if (!open || row > 8) continue;
      const p = center(c, row);
      if (!clearOfBall(p) || this.turbines.some((t) => !t.wall && Math.abs(t.y - p.y) < 36)) continue;
      const dir = p.x < FIELD / 2 ? 1 : -1;
      this.turbines.push(turbine(p.x, p.y, 17, dir, 150));
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) take(c + dc, row + dr);
    }

    this.slimes = [...this.mapSlimes];
    // Keep random extras off the wave's own slime.
    for (const sl of this.mapSlimes) take(Math.floor(sl.x / CELL), Math.floor(sl.y / CELL));
    if (r() < 0.6) {
      for (const [c, row] of shuffled) {
        if (!cellFree(c, row) || !cellFree(c - 1, row) || !cellFree(c + 1, row) || !cellFree(c, row - 1) || !cellFree(c, row + 1)) continue;
        const p = center(c, row);
        if (!clearOfBall(p)) continue;
        this.slimes.push({ ...p, r: 30, seed: Math.floor(r() * 1e9) });
        take(c, row);
        break;
      }
    }

    // One or two glue patches, each on a cell of its own, away from the ball.
    this.glues = [];
    const wantG = 1 + (r() < 0.5 ? 1 : 0);
    for (const [c, row] of shuffled) {
      if (this.glues.length >= wantG) break;
      if (!cellFree(c, row) || row < 3 || row > 8) continue;
      const p = center(c, row);
      if (!clearOfBall(p) || this.glues.some((gl) => Math.hypot(gl.x - p.x, gl.y - p.y) < 120)) continue;
      this.glues.push({ ...p, r: 20, seed: Math.floor(r() * 1e9) });
      take(c, row);
    }

    this.bumpers = [];
    const wantB = 2 + Math.floor(r() * 2);
    for (const [c, row] of shuffled) {
      if (this.bumpers.length >= wantB) break;
      // A bumper needs its four neighbors empty, so the ball can't wedge beside it.
      if (!cellFree(c, row) || !cellFree(c - 1, row) || !cellFree(c + 1, row) || !cellFree(c, row - 1) || !cellFree(c, row + 1)) continue;
      const p = center(c, row);
      if (!clearOfBall(p)) continue;
      this.bumpers.push({ ...p, r: 15, flash: 0, cool: 0 });
      take(c, row);
    }

  }

  private shuffle(n: number) {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** A new twist for the next ball. Never the same one twice running. */
  private rollTwist() {
    let next = this.twist;
    while (next === this.twist) next = TWISTS[Math.floor(this.rand() * TWISTS.length)];
    this.twist = next;
  }

  get cracksLeft() {
    return this.blocks.filter((b) => b.kind === "crack" && b.alive).length;
  }

  private say(text: string) {
    this.message = text;
    this.messageT = 2.4;
  }

  setAim(v: number) {
    if (this.phase !== "aim") return;
    this.aim = Math.max(0, Math.min(1, v));
    if (!this.sliding) this.coached("slide");
  }

  setPower(v: number) {
    if (this.phase !== "aim") return;
    this.power = Math.max(0, Math.min(1, v));
    this.coached("speed");
  }

  /** Hold or let go of the slide key. Letting go after a slide counts for the onboarding. */
  slide(down: boolean) {
    if (down === this.sliding) return;
    this.sliding = down;
    if (!down && this.phase === "aim") this.coached("slide");
  }

  /** The player did something: move the onboarding on if it was what the current step asked. */
  coached(id: CoachId) {
    if (this.coach === null || COACH[this.coach].id !== id) return;
    // Let each step be read before it can be passed.
    if (this.coachT < 0.6) return;
    this.coach++;
    this.coachT = 0;
  }

  skipCoach() {
    this.coach = null;
  }

  /** Play the onboarding from the top, on a fresh game. */
  startCoach() {
    this.reset();
    this.sliding = false;
    this.tried = [false, false];
    this.coach = 0;
    this.coachT = 0;
  }

  /** Space, the drop button, or a tap: drop the ball, or start over once the game ends. */
  act() {
    if (this.phase === "aim") {
      if (this.mode === "shoot") {
        const d = this.shotDir;
        this.ball = { x: SHOOTER.x, y: SHOOTER.y, vx: d.x * this.dropSpeed, vy: d.y * this.dropSpeed, trail: [] };
      } else {
        this.ball = { x: this.dropX, y: RAIL_Y, vx: 0, vy: this.dropSpeed, trail: [] };
      }
      this.phase = "play";
      this.stillT = 0;
      this.stuck = null;
      this.glueCool = 0;
      this.events.push({ type: "drop" });
      // Dropping straight away still counts as having seen the slide and speed steps.
      if (this.coach !== null && this.coach < 2) this.coach = 2;
      this.coachT = 9;
      this.coached("drop");
      if (this.mode === "shoot") this.events.push({ type: "fx", name: "shoot" });
      this.say(`Ball ${this.ballNo} ${this.mode === "shoot" ? "shot" : "dropped"}`);
    } else if (this.phase === "play" && this.stuck) {
      this.struggle();
    } else if (this.phase === "over") {
      this.reset();
    }
  }

  /** One press against the glue. Enough of them, fast enough, and the ball tears loose. */
  struggle() {
    const st = this.stuck;
    if (!st) return;
    st.meter += 1;
    st.kick = 0;
    this.events.push({ type: "fx", name: "mash" });
    if (st.meter < GLUE_NEED) return;
    const b = this.ball;
    const a = ((-90 + (this.rand() * 2 - 1) * 40) * Math.PI) / 180;
    b.vx = Math.cos(a) * 480;
    b.vy = Math.sin(a) * 480;
    this.stuck = null;
    this.glueCool = 1;
    this.stillT = 0;
    this.add(400);
    this.events.push({ type: "fx", name: "free" });
    this.say("Broke free");
  }

  reset() {
    this.phase = "aim";
    this.score = 0;
    this.ballNo = 1;
    this.wave = 1;
    this.cracked = 0;
    this.extraBalls = 0;
    this.got = [false, false, false, false, false];
    this.splitMult = 1;
    this.targets = [true, true, true];
    this.twist = TWISTS[0];
    this.build();
    this.roll();
    this.say("Set the drop, then press Space");
  }

  press(side: -1 | 1, down: boolean) {
    this.paddles[side < 0 ? 0 : 1].pressed = down;
    if (down && this.coach !== null && COACH[this.coach].id === "paddles") {
      this.tried[side < 0 ? 0 : 1] = true;
      if (this.tried[0] && this.tried[1]) this.coached("paddles");
    }
  }

  /** Advance by real elapsed seconds, in fixed steps. */
  update(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
  }

  private tick(dt: number) {
    this.time += dt;
    if (this.messageT > 0) this.messageT -= dt;
    if (this.coach !== null) {
      this.coachT += dt;
      if (COACH[this.coach].id === "done" && this.coachT > 5) this.coach = null;
    }
    // F held: sweep the drop point (or the shot angle) and turn back at each end.
    if (this.sliding && this.phase === "aim") {
      this.aim += this.slideDir * 0.6 * dt;
      if (this.aim >= 1) { this.aim = 1; this.slideDir = -1; }
      if (this.aim <= 0) { this.aim = 0; this.slideDir = 1; }
    }
    for (const b of this.blocks) {
      if (b.flash > 0) b.flash -= dt;
      if (b.cool > 0) b.cool -= dt;
    }
    for (const g of this.gates) if (g.flash > 0) g.flash -= dt;
    for (const bp of this.bumpers) {
      if (bp.flash > 0) bp.flash -= dt;
      if (bp.cool > 0) bp.cool -= dt;
    }
    this.windmill += WINDMILL.omega * dt;
    this.windmillHit += dt;
    for (const t of this.turbines) {
      t.angle += t.omega * dt;
      t.hit += dt;
    }
    this.rampLit[0] += dt;
    this.rampLit[1] += dt;
    if (this.shake > 0) this.shake -= dt;
    for (const p of this.pops) {
      p.life -= dt;
      p.y -= 34 * dt;
    }
    for (const r of this.rings) r.life -= dt;
    for (const sp of this.spinners) {
      sp.angle += sp.spin * dt;
      sp.spin *= Math.exp(-0.9 * dt);
    }
    if (this.vault) {
      if (this.vault.cool > 0) this.vault.cool -= dt;
      if (this.vault.flash > 0) this.vault.flash -= dt;
    }
    for (let i = 0; i < 3; i++) if (this.targetFlash[i] > 0) this.targetFlash[i] -= dt;
    if (this.pops.length) this.pops = this.pops.filter((p) => p.life > 0);
    if (this.rings.length) this.rings = this.rings.filter((r) => r.life > 0);
    for (const sh of this.shards) {
      sh.vy += GRAVITY * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vr * dt;
      sh.life -= dt;
    }
    if (this.shards.length) this.shards = this.shards.filter((sh) => sh.life > 0);
    for (const rp of this.ropes) {
      rp.since += dt;
      rp.bend *= Math.exp(-5 * dt);
    }
    if (this.gateCool > 0) this.gateCool -= dt;
    if (this.glueCool > 0) this.glueCool -= dt;
    if (this.stuck) {
      const st = this.stuck;
      st.time += dt;
      st.kick += dt;
      st.meter = Math.max(0, st.meter - GLUE_DECAY * dt);
    }

    // The slider sweeps back and forth across the lower field.
    const s = this.slider;
    s.x += s.vx * this.twist.slider * dt;
    if (s.x < s.min) { s.x = s.min; s.vx = Math.abs(s.vx); }
    if (s.x > s.max) { s.x = s.max; s.vx = -Math.abs(s.vx); }

    const h = dt / SUBSTEPS;
    for (let i = 0; i < SUBSTEPS; i++) {
      for (const p of this.paddles) {
        const target = p.pressed ? p.up : p.rest;
        const speed = p.pressed ? 22 : 13;
        const diff = target - p.angle;
        const stepA = Math.sign(diff) * Math.min(Math.abs(diff), speed * h);
        p.omega = stepA / h;
        p.angle += stepA;
      }
      if (this.phase === "play") this.moveBall(h);
    }

    if (this.phase === "play") {
      const b = this.ball;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 10) b.trail.shift();
      // Nudge a ball that stays in one small spot: resting somewhere it can't leave, or bouncing
      // straight up and down on the same point. Not while it is glued, in the vault, or cradled on a
      // raised paddle on purpose.
      const held = this.stuck || (this.vault && this.vault.hold > 0) || this.paddles.some((p) => p.pressed);
      if (held || Math.hypot(b.x - this.anchor.x, b.y - this.anchor.y) > 30) {
        this.anchor = { x: b.x, y: b.y };
        this.stillT = 0;
      } else {
        this.stillT += dt;
      }
      if (this.stillT > 2.5) {
        b.vx += (this.rand() < 0.5 ? -1 : 1) * 220;
        b.vy -= 200;
        this.stillT = 0;
        this.anchor = { x: b.x, y: b.y };
      }
      if (b.y > DRAIN_Y) {
        this.phase = "drain";
        this.drainT = 1.1;
        this.events.push({ type: "drain" });
        this.say(this.ballNo >= this.ballsTotal ? "Last ball gone" : "Ball lost");
      }
    } else if (this.phase === "drain") {
      this.drainT -= dt;
      if (this.drainT <= 0) {
        if (this.ballNo >= this.ballsTotal) {
          this.phase = "over";
          this.best = Math.max(this.best, this.score);
          this.events.push({ type: "over" });
          this.say("Game over. Space for a new game");
        } else {
          this.ballNo++;
          this.phase = "aim";
          this.splitMult = 1;
          this.roll();
          this.rollTwist();
          this.say(`Ball ${this.ballNo}: ${this.twist.name.toLowerCase()}`);
        }
      }
    }
  }

  /** Bounce off a capsule turning about a pivot. Returns whether it touched. */
  private spinHit(c: Vec, a: Vec, b2: Vec, r: number, pivot: Vec, omega: number, e: number) {
    const q = closestOnSegment(c, a, b2);
    const dx = c.x - q.x;
    const dy = c.y - q.y;
    const d = Math.hypot(dx, dy);
    if (d >= BALL_R + r || d === 0) return false;
    const vel = { x: -omega * (q.y - pivot.y), y: omega * (q.x - pivot.x) };
    this.bounce(dx / d, dy / d, BALL_R + r - d, e, vel);
    c.x = this.ball.x;
    c.y = this.ball.y;
    return true;
  }

  /**
   * A rounded top corner and its ramp's inner rail (i: 0 left, 1 right). The right ramp is worked
   * out as the left one in a mirrored frame. A full run along the lane scores.
   */
  private rampWall(c: Vec, i: 0 | 1) {
    const R = RAMP;
    const m = i === 0 ? 1 : -1;
    const lx = i === 0 ? c.x : FIELD - c.x;
    if (lx > R.cx || c.y > R.cy) {
      this.rampFrom[i] = null;
      return;
    }
    const dx = lx - R.cx;
    const dy = c.y - R.cy;
    const d = Math.hypot(dx, dy);
    if (d === 0) return;
    const nx = dx / d;
    const ny = dy / d;
    // Outer wall: keep the ball inside the curve.
    if (d > R.outer - BALL_R) this.bounce(-nx * m, -ny, d - (R.outer - BALL_R), 0.55);
    // Inner rail: an arc, so test against its nearest point.
    const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const clamped = Math.max(R.from, Math.min(R.to, deg)) * (Math.PI / 180);
    const q = { x: R.cx + Math.cos(clamped) * R.inner, y: R.cy + Math.sin(clamped) * R.inner };
    const b = this.ball;
    const qx = (i === 0 ? b.x : FIELD - b.x) - q.x;
    const qy = b.y - q.y;
    const qd = Math.hypot(qx, qy);
    if (qd < BALL_R + 3 && qd > 0) this.bounce((qx / qd) * m, qy / qd, BALL_R + 3 - qd, 0.45);
    // Lane sensor: entered at one end, left by the other.
    if (d <= R.inner + 3) {
      this.rampFrom[i] = null;
      return;
    }
    // A ball that drops or flies straight into the lane counts from the end it is nearer.
    if (this.rampFrom[i] === null) this.rampFrom[i] = deg < (R.from + R.to) / 2 ? "side" : "top";
    if (deg < R.from + 4 && this.rampFrom[i] === "top") this.rampRun(i);
    else if (deg > R.to - 4 && this.rampFrom[i] === "side") this.rampRun(i);
  }

  private rampRun(i: 0 | 1) {
    this.rampFrom[i] = null;
    this.rampLit[i] = 0;
    this.add(500);
    this.events.push({ type: "fx", name: "ramp" });
    this.say(i === 0 ? "Left ramp" : "Right ramp");
  }

  private bounce(nx: number, ny: number, depth: number, e: number, vel: Vec = { x: 0, y: 0 }) {
    const b = this.ball;
    b.x += nx * depth;
    b.y += ny * depth;
    const rvx = b.vx - vel.x;
    const rvy = b.vy - vel.y;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    // Bounce along the normal, keep most of the slide along the surface.
    const tx = rvx - vn * nx;
    const ty = rvy - vn * ny;
    b.vx = vel.x + tx * 0.99 - e * vn * nx;
    b.vy = vel.y + ty * 0.99 - e * vn * ny;
    return -vn;
  }

  private moveBall(h: number) {
    const b = this.ball;
    // Held in the vault: sit still, then fire back out, up and to one side.
    const vt = this.vault;
    if (vt && vt.hold > 0) {
      vt.hold -= h;
      b.x = vt.x;
      b.y = vt.y;
      b.vx = 0;
      b.vy = 0;
      if (vt.hold <= 0) {
        const a = ((-150 + this.rand() * 120) * Math.PI) / 180;
        b.vx = Math.cos(a) * 560;
        b.vy = Math.sin(a) * 560;
        vt.cool = 1.2;
        vt.flash = 0.3;
        this.events.push({ type: "fx", name: "vaultOut" });
        this.add(750, vt);
        this.say("Vault");
      }
      return;
    }
    if (vt && vt.cool <= 0 && Math.hypot(b.x - vt.x, b.y - vt.y) < 11) {
      vt.hold = 0.9;
      this.events.push({ type: "fx", name: "vault" });
      return;
    }
    // Stuck in glue: sink slowly toward the middle of the patch and stay there.
    const st = this.stuck;
    if (st) {
      const k = 1 - Math.exp(-1.5 * h);
      st.x += (st.glue.x - st.x) * k;
      st.y += (st.glue.y - st.y) * k;
      b.x = st.x;
      b.y = st.y;
      b.vx = 0;
      b.vy = 0;
      return;
    }
    if (this.glueCool <= 0) {
      const gl = this.glues.find((p) => Math.hypot(b.x - p.x, b.y - p.y) < p.r - 4);
      if (gl) {
        this.stuck = { glue: gl, x: b.x, y: b.y, meter: 0, kick: 9, time: 0 };
        b.vx = 0;
        b.vy = 0;
        this.events.push({ type: "fx", name: "glue" });
        this.say("Glued. Mash Space");
        return;
      }
    }
    const px = b.x;
    b.vy += GRAVITY * this.twist.gravity * h;
    this.slimed = this.slimes.some((sl) => Math.hypot(b.x - sl.x, b.y - sl.y) < sl.r);
    if (this.slimed) {
      const k = Math.exp(-SLIME_DRAG * h);
      b.vx *= k;
      b.vy *= k;
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_V) {
      b.vx *= MAX_V / sp;
      b.vy *= MAX_V / sp;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
    const c = { x: b.x, y: b.y };

    for (const blk of this.blocks) {
      if (!blk.alive) continue;
      if (blk.kind !== "wall" && Math.abs(c.x - blk.cx) > blk.size && Math.abs(c.y - blk.cy) > blk.size) continue;
      const hit = circlePolygon(c, BALL_R, blk.pts);
      if (!hit) continue;
      const e = blk.kind === "kick" ? 0.9 : blk.kind === "crack" ? 0.62 : 0.5;
      const impact = this.bounce(hit.nx, hit.ny, hit.depth, e);
      c.x = b.x;
      c.y = b.y;
      if (blk.kind === "kick" && blk.cool <= 0) {
        b.vx += hit.nx * 260;
        b.vy += hit.ny * 260;
        // A little sideways jitter, so a ball can't bounce on a diamond's tip forever.
        b.vx += (this.rand() * 2 - 1) * 40;
        blk.flash = 0.18;
        blk.cool = 0.12;
        this.add(25);
        this.events.push({ type: "hit", kind: "kick", speed: impact });
      } else if (blk.kind === "crack" && blk.cool <= 0 && impact > 70) {
        blk.cool = 0.1;
        blk.flash = 0.16;
        blk.hp--;
        this.breakPiece(blk);
        this.add(50 * this.wave);
        if (blk.hp <= 0) {
          blk.alive = false;
          this.cracked++;
          this.add(300 * this.wave);
          this.events.push({ type: "crack" });
          this.say("Cracked");
          if (this.cracksLeft === 0) this.nextWave();
        } else {
          this.events.push({ type: "hit", kind: "crack", speed: impact });
        }
      } else if (blk.kind !== "wall" && impact > 90) {
        this.events.push({ type: "hit", kind: blk.kind, speed: impact });
      }
    }

    for (const m of this.magnets) {
      const dx = m.x - b.x;
      const dy = m.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < m.r && d > 2) {
        const a = m.pull * (1 - d / m.r);
        b.vx += (dx / d) * a * h;
        b.vy += (dy / d) * a * h;
      }
    }

    // Spinners: a ball crossing the plate's axle line spins it, by how fast it went across.
    for (const sp of this.spinners) {
      if (Math.abs(b.y - sp.y) < sp.half && Math.sign(px - sp.x) !== Math.sign(b.x - sp.x)) {
        sp.spin = Math.min(60, sp.spin + Math.abs(b.vx) * 0.06);
        this.events.push({ type: "fx", name: "spin" });
      }
      // Score each half turn as it happens.
      const halves = Math.floor(sp.angle / Math.PI);
      if (halves > sp.turned) {
        this.add(15 * (halves - sp.turned), sp);
        sp.turned = halves;
      }
    }

    for (let k = this.letters.length - 1; k >= 0; k--) {
      const lt = this.letters[k];
      if (Math.hypot(b.x - lt.x, b.y - lt.y) > BALL_R + 9) continue;
      this.letters.splice(k, 1);
      this.got[lt.i] = true;
      this.add(200, lt);
      if (this.got.every(Boolean)) {
        this.got = [false, false, false, false, false];
        this.splitMult = 2;
        this.add(3000, lt);
        this.say("SPLIT: double score this ball");
        this.events.push({ type: "fx", name: "split" });
      } else {
        this.say(`Letter ${WORD[lt.i]}`);
        this.events.push({ type: "fx", name: "letter" });
      }
    }

    // Wall targets: thin solid blocks on the left wall while standing.
    for (let i = 0; i < 3; i++) {
      if (!this.targets[i]) continue;
      const ty = TARGET_YS[i];
      const hit = circlePolygon({ x: b.x, y: b.y }, BALL_R, [
        { x: 0, y: ty - TARGET.h / 2 }, { x: TARGET.w, y: ty - TARGET.h / 2 },
        { x: TARGET.w, y: ty + TARGET.h / 2 }, { x: 0, y: ty + TARGET.h / 2 },
      ]);
      if (!hit) continue;
      this.bounce(hit.nx, hit.ny, hit.depth, 0.6);
      this.targets[i] = false;
      this.targetFlash[i] = 0.3;
      this.add(250, { x: TARGET.w + 10, y: ty });
      if (this.targets.every((t) => !t)) {
        this.extraBalls++;
        this.targets = [true, true, true];
        this.add(1000, { x: 40, y: TARGET_YS[1] });
        this.say("Extra ball");
        this.events.push({ type: "fx", name: "extra" });
      } else {
        this.say("Target down");
        this.events.push({ type: "fx", name: "target" });
      }
    }
    c.x = b.x;
    c.y = b.y;

    this.windy = false;
    for (const t of this.turbines) {
      const w = t.wind;
      if (b.x > w.x0 && b.x < w.x1 && b.y > w.y0 && b.y < w.y1) {
        this.windy = true;
        b.vx += t.dir * t.force * h;
      }
    }

    this.rampWall(c, 0);
    c.x = b.x;
    c.y = b.y;
    this.rampWall(c, 1);
    c.x = b.x;
    c.y = b.y;

    // The windmill bar and the turbine blades are spinning capsules.
    const w = WINDMILL;
    const wd = { x: Math.cos(this.windmill) * w.half, y: Math.sin(this.windmill) * w.half };
    if (this.spinHit(c, { x: w.x - wd.x, y: w.y - wd.y }, { x: w.x + wd.x, y: w.y + wd.y }, w.r, w, w.omega, 0.5)) {
      if (this.windmillHit > 0.15) {
        this.add(40);
        this.events.push({ type: "hit", kind: "kick", speed: 200 });
      }
      this.windmillHit = 0;
    }
    for (const t of this.turbines) {
      if (t.wall) continue;
      for (let i = 0; i < 3; i++) {
        const a = t.angle + (i * Math.PI * 2) / 3;
        const tip = { x: t.x + Math.cos(a) * t.len, y: t.y + Math.sin(a) * t.len };
        if (this.spinHit(c, t, tip, t.r, t, t.omega, 0.6)) {
          if (t.hit > 0.15) {
            this.add(40);
            this.events.push({ type: "hit", kind: "kick", speed: 200 });
          }
          t.hit = 0;
        }
      }
      // The hub itself.
      const hd = Math.hypot(c.x - t.x, c.y - t.y);
      if (hd < BALL_R + 6 && hd > 0) {
        this.bounce((c.x - t.x) / hd, (c.y - t.y) / hd, BALL_R + 6 - hd, 0.5);
        c.x = b.x;
        c.y = b.y;
      }
    }

    for (const bp of this.bumpers) {
      const dx = c.x - bp.x;
      const dy = c.y - bp.y;
      const d = Math.hypot(dx, dy);
      if (d >= BALL_R + bp.r || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      this.bounce(nx, ny, BALL_R + bp.r - d, 0.8);
      c.x = b.x;
      c.y = b.y;
      if (bp.cool <= 0) {
        // A little sideways jitter, so a ball can never bounce straight up and down on it forever.
        b.vx += nx * 320 + (this.rand() - 0.5) * 80;
        b.vy += ny * 320;
        bp.flash = 0.15;
        bp.cool = 0.1;
        this.add(30);
        this.events.push({ type: "bumper" });
      }
    }

    for (const rp of this.ropes) {
      const q = closestOnSegment(c, rp.a, rp.b);
      const dx = c.x - q.x;
      const dy = c.y - q.y;
      const d = Math.hypot(dx, dy);
      if (d >= BALL_R + 2 || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      // Springy, but it still keeps a little of the energy, so a ball can never bounce on it forever.
      const impact = this.bounce(nx, ny, BALL_R + 2 - d, 0.9);
      c.x = b.x;
      c.y = b.y;
      if (impact > 60) {
        const len = Math.hypot(rp.b.x - rp.a.x, rp.b.y - rp.a.y);
        rp.t = Math.hypot(q.x - rp.a.x, q.y - rp.a.y) / len;
        rp.nx = -nx;
        rp.ny = -ny;
        rp.bend = Math.min(16, impact * 0.025);
        rp.since = 0;
        this.add(20);
        this.events.push({ type: "rope", speed: impact });
      }
    }

    // The slider: a moving blocker, so its own speed carries into the bounce.
    const s = this.slider;
    const sh = circlePolygon(c, BALL_R, [
      { x: s.x, y: s.y },
      { x: s.x + s.w, y: s.y },
      { x: s.x + s.w, y: s.y + s.h },
      { x: s.x, y: s.y + s.h },
    ]);
    if (sh) {
      this.bounce(sh.nx, sh.ny, sh.depth, 0.55, { x: s.vx * this.twist.slider, y: 0 });
      c.x = b.x;
      c.y = b.y;
      // A ball riding on top would go round forever: after a moment, tip it off the nearer end.
      if (sh.ny < -0.7) this.rideT += h;
      if (this.rideT > 0.8) {
        b.vx = (b.x < s.x + s.w / 2 ? -1 : 1) * 220;
        b.vy = -120;
        this.rideT = 0;
      }
    } else if (b.y < s.y - 30 || b.y > s.y + 30) {
      this.rideT = 0;
    }

    for (const p of this.paddles) {
      const tip = { x: p.px + Math.cos(p.angle) * p.len, y: p.py + Math.sin(p.angle) * p.len };
      const q = closestOnSegment(c, { x: p.px, y: p.py }, tip);
      const dx = c.x - q.x;
      const dy = c.y - q.y;
      const d = Math.hypot(dx, dy);
      if (d >= BALL_R + p.r || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      // The paddle's surface speed at the contact point.
      const vel = { x: -p.omega * (q.y - p.py), y: p.omega * (q.x - p.px) };
      const impact = this.bounce(nx, ny, BALL_R + p.r - d, 0.32, vel);
      c.x = b.x;
      c.y = b.y;
      if (impact > 120) this.events.push({ type: "paddle", speed: impact });
    }

    if (this.gateCool <= 0) {
      for (const g of this.gates) {
        if (Math.abs(c.x - g.x) < 12 && Math.abs(c.y - g.y) < 12) {
          const to = this.gates.find((o) => o !== g);
          if (!to) break;
          b.x = to.x;
          b.y = to.y;
          // Leave the far gate heading into the field, never into the wall behind it.
          if ((to.x < FIELD / 2 && b.vx < 0) || (to.x > FIELD / 2 && b.vx > 0)) b.vx = -b.vx;
          if (Math.abs(b.vx) < 160) b.vx = Math.sign(FIELD / 2 - to.x) * 160;
          g.flash = to.flash = 0.35;
          this.gateCool = 0.5;
          this.add(150);
          this.events.push({ type: "gate" });
          this.say(`Gate ${g.label} to ${to.label}`);
          break;
        }
      }
    }
  }

  /** Knock the next piece off a crack block and send it falling. */
  private breakPiece(blk: Block) {
    const pieces = tilePieces(blk.maxHp, blk.shape);
    const idx = blk.order[blk.maxHp - blk.hp - 1];
    const piece = pieces[idx];
    if (!piece) return;
    const px = piece.reduce((t, p) => t + p.x, 0) / piece.length;
    const py = piece.reduce((t, p) => t + p.y, 0) / piece.length;
    this.shards.push({
      pts: piece.map((p) => ({ x: p.x - px, y: p.y - py })),
      x: blk.cx + px,
      y: blk.cy + py,
      vx: this.ball.vx * 0.25 + px * 6,
      vy: this.ball.vy * 0.25 + py * 6 - 80,
      rot: 0,
      vr: (this.rand() - 0.5) * 12,
      life: 0.9,
    });
  }

  private add(points: number, at: Vec = this.ball) {
    const got = Math.round(points * this.twist.mult * this.splitMult);
    this.score += got;
    // Hits in quick succession at one spot add up into one number.
    const near = this.pops.find((p) => p.life > 0.75 && Math.hypot(p.x - at.x, p.y - at.y) < 26);
    if (near) {
      near.points += got;
      near.life = 0.9;
    } else {
      this.pops.push({ x: at.x, y: at.y - 14, points: got, life: 0.9 });
    }
    this.rings.push({ x: at.x, y: at.y, size: got >= 300 ? 34 : got >= 100 ? 24 : 16, life: 0.35 });
    if (got >= 300) this.shake = Math.max(this.shake, got >= 1000 ? 0.3 : 0.16);
  }

  private nextWave() {
    this.add(2000 * this.wave, { x: FIELD / 2, y: FIELD / 2 });
    this.wave++;
    this.events.push({ type: "wave" });
    this.say(`Wave ${this.wave}`);
    // Keep the ball where it is; only the blocks change.
    const ball = this.ball;
    this.build();
    this.roll(ball);
    // Don't rebuild a block on top of the ball.
    for (const blk of this.blocks) {
      if (blk.kind !== "wall" && Math.hypot(blk.cx - ball.x, blk.cy - ball.y) < blk.size) blk.alive = false;
    }
  }
}
