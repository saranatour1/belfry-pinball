/**
 * Physics and rules. No browser code in here, so the tools can play the table headless.
 * Time moves in small fixed steps; the ball never travels more than a fraction of its own
 * radius per step, so it cannot pass through a wall or a flipper.
 */
import * as T from "./table.ts";
import type { Lamp } from "./table.ts";

export type GameEvent = { kind: string; v?: number; n?: number };
export type Phase = "attract" | "play" | "bonus" | "over";

export const BALLS_PER_GAME = 3;
export const RANKS = ["Peasant", "Page", "Squire", "Knight", "Banneret", "Baron", "Earl", "Duke", "Sovereign"];

const G = 1200;
const SUB = 1 / 960;
const R = T.BALL_R;
const MAX_V = 3400;
const rad = (d: number) => (d * Math.PI) / 180;

type Shot = "bumper" | "orbit" | "ramp" | "cup" | "spin" | "banner" | "lane" | "drop";
type Step = { shot: Shot; n: number; hint: string };
type QuestDef = { name: string; seats: number; award: number; steps: Step[] };

/** Three quests per tier. Knocking down one, two or three drop targets offers the first, second or third. */
const QUESTS: QuestDef[][] = [
  [
    { name: "RING THE BELLS", seats: 3, award: 40_000, steps: [{ shot: "bumper", n: 8, hint: "HIT THE BUMPERS" }] },
    { name: "WALK THE WALL", seats: 4, award: 60_000, steps: [{ shot: "orbit", n: 2, hint: "SHOOT THE LEFT ORBIT" }] },
    { name: "RAISE THE BANNERS", seats: 6, award: 90_000, steps: [{ shot: "banner", n: 3, hint: "HIT THE BANNER TARGETS" }, { shot: "ramp", n: 1, hint: "SHOOT THE RAMP" }] },
  ],
  [
    { name: "TURN THE MILL", seats: 3, award: 80_000, steps: [{ shot: "spin", n: 24, hint: "SPIN THE ORBIT SPINNER" }] },
    { name: "STORM THE GATE", seats: 4, award: 120_000, steps: [{ shot: "ramp", n: 3, hint: "SHOOT THE RAMP" }] },
    { name: "FREE THE PRISONER", seats: 6, award: 180_000, steps: [{ shot: "lane", n: 3, hint: "ROLL THROUGH THE TOP LANES" }, { shot: "cup", n: 1, hint: "ENTER THE DUNGEON" }] },
  ],
  [
    { name: "THE JOUST", seats: 3, award: 160_000, steps: [{ shot: "ramp", n: 2, hint: "SHOOT THE RAMP" }, { shot: "orbit", n: 2, hint: "SHOOT THE LEFT ORBIT" }] },
    { name: "THE TREASURY", seats: 4, award: 240_000, steps: [{ shot: "drop", n: 3, hint: "KNOCK DOWN THE DROP TARGETS" }, { shot: "cup", n: 2, hint: "ENTER THE DUNGEON" }] },
    { name: "SLAY THE DRAGON", seats: 6, award: 360_000, steps: [{ shot: "bumper", n: 12, hint: "HIT THE BUMPERS" }, { shot: "ramp", n: 2, hint: "SHOOT THE RAMP" }, { shot: "cup", n: 1, hint: "FINISH IN THE DUNGEON" }] },
  ],
];

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  mode: "free" | "rail" | "held";
  /** Distance and speed along the ramp track. */
  s: number;
  sv: number;
  held: number;
  still: number;
  inside: Set<string>;
  rescued: boolean;
  /** Rolling angle, for drawing. */
  roll: number;
  lastY: number;
};

export type Flipper = { x: number; y: number; side: number; a: number; w: number; pressed: boolean };

// The ramp track, measured once.
const PATH = T.RAMP.path;
const PATH_LEN: number[] = [0];
for (let i = 1; i < PATH.length; i++) PATH_LEN.push(PATH_LEN[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]));
export const RAIL_TOTAL = PATH_LEN[PATH_LEN.length - 1];
export function railPoint(s: number): [number, number, number, number] {
  let i = 1;
  while (i < PATH.length - 1 && PATH_LEN[i] < s) i++;
  const a = PATH[i - 1];
  const b = PATH[i];
  const l = PATH_LEN[i] - PATH_LEN[i - 1];
  const t = Math.max(0, Math.min(1, (s - PATH_LEN[i - 1]) / l));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
const RAMP_U = (() => {
  const dx = T.RAMP.top[0] - T.RAMP.bottom[0];
  const dy = T.RAMP.top[1] - T.RAMP.bottom[1];
  const l = Math.hypot(dx, dy);
  return [dx / l, dy / l];
})();

export class Engine {
  phase: Phase = "attract";
  balls: Ball[] = [];
  flippers: Flipper[] = T.FLIPPERS.map((f) => ({ ...f, a: rad(T.FLIPPER.rest), w: 0, pressed: false }));
  events: GameEvent[] = [];
  time = 0;

  score = 0;
  ballNo = 1;
  extraBalls = 0;
  rank = 0;
  seats = 0;
  mult = 1;
  questsDone = 0;
  bumperHits = 0;
  tilted = false;

  // Table state.
  lanes = [false, false, false];
  drops = [true, true, true]; // true while standing
  banners = [false, false, false];
  rescue = [false, false];
  offered: number | null = null;
  quest: { def: QuestDef; step: number; left: number } | null = null;
  extraLit = false;
  extraGiven = false;
  multiLit = false;
  multiball = false;
  skillLane = -1;
  ballSave = 0;
  private saveArmed = false;
  spinnerLit = 0;
  rampDouble = 0;
  superBumpers = 0;
  spinAngle = 0;
  private spinV = 0;
  private spinTurns = 0;
  plunger = 0; // how far back, 0 to 1
  private plunging = false;
  private autoPlunge = 0;
  private cupCool = 0;
  private dropReset = 0;
  private orbitLow = -9;
  private orbitTop = -9;
  private lastShot = -9;
  combo = 1;
  // Per-ball tallies for the bonus.
  switches = 0;
  ramps = 0;
  orbits = 0;
  rampsGame = 0;
  private tiltMeter = 0;
  private warnings = 0;
  shake = 0;
  shakeDir = 0;
  /** Timers the view reads for flashes. */
  flash = 0;
  show = 0;
  bumperFlash = [0, 0, 0];
  slingFlash = [0, 0];
  cupFlash = 0;
  // Bonus count.
  private bonusQueue: { text: string; add: number }[] = [];
  private bonusT = 0;
  // What the display shows.
  message = "";
  private messageT = 0;
  private idle = "";
  stuckFixes = 0;
  stuckAt: number[][] = [];
  private rand: () => number;

  constructor(seed = Date.now()) {
    let s = seed >>> 0 || 1;
    this.rand = () => {
      s ^= s << 13;
      s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5;
      s >>>= 0;
      return s / 4294967296;
    };
  }

  // ---- input ------------------------------------------------------------------------------------

  setFlipper(i: number, down: boolean) {
    const f = this.flippers[i];
    if (f.pressed === down) return;
    f.pressed = down;
    if (this.phase !== "play" || this.tilted) return;
    this.emit(down ? "flipUp" : "flipDown");
    if (down) {
      // Lane change: the lit top lanes move with the flippers.
      if (i === 0) this.lanes.push(this.lanes.shift()!);
      else this.lanes.unshift(this.lanes.pop()!);
    }
  }
  setPlunger(down: boolean) {
    if (this.phase !== "play") return;
    if (down) this.plunging = true;
    else if (this.plunging) {
      this.plunging = false;
      this.launch(1380 + 950 * this.plunger);
    }
  }
  nudge(dir: number) {
    if (this.phase !== "play" || this.tilted) return;
    for (const b of this.balls) {
      if (b.mode !== "free" || b.x > 492) continue;
      b.vx += dir * 170;
      b.vy -= dir === 0 ? 230 : 110;
    }
    this.shake = 0.18;
    this.shakeDir = dir;
    this.emit("nudge");
    this.tiltMeter += 1;
    if (this.tiltMeter > 2.6) {
      this.tiltMeter = 1.4;
      this.warnings++;
      if (this.warnings >= 3) {
        this.tilted = true;
        this.say("TILT", 60);
        this.emit("tilt");
        for (const f of this.flippers) f.pressed = false;
      } else {
        this.say("DANGER", 1.6);
        this.emit("tiltWarn");
      }
    }
  }
  get onPlunger() {
    return this.phase === "play" && this.balls.some((b) => b.mode === "free" && b.x > 492 && b.y > 900 && Math.abs(b.vy) < 60);
  }

  start() {
    Object.assign(this, {
      phase: "play", score: 0, ballNo: 1, extraBalls: 0, rank: 0, seats: 0, questsDone: 0, bumperHits: 0, rampsGame: 0,
      quest: null, offered: null, extraLit: false, extraGiven: false, multiLit: false, multiball: false, rescue: [false, false],
      banners: [false, false, false], drops: [true, true, true], balls: [], bonusQueue: [], flash: 0, show: 1.2,
    });
    this.newBall();
    this.emit("start");
  }

  // ---- stepping ---------------------------------------------------------------------------------

  /** Advance by dt seconds (the host passes a fixed 1/120). */
  step(dt: number) {
    const n = Math.round(dt / SUB);
    for (let i = 0; i < n; i++) this.sub(SUB);
    this.time += dt;
    this.timers(dt);
  }

  private timers(dt: number) {
    const down = (k: "ballSave" | "spinnerLit" | "rampDouble" | "superBumpers" | "cupCool" | "flash" | "show" | "shake" | "cupFlash") => {
      if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    };
    for (let i = 0; i < 3; i++) this.bumperFlash[i] = Math.max(0, this.bumperFlash[i] - dt);
    for (let i = 0; i < 2; i++) this.slingFlash[i] = Math.max(0, this.slingFlash[i] - dt);
    down("flash"); down("show"); down("shake"); down("cupFlash");
    if (this.messageT > 0) {
      this.messageT -= dt;
      if (this.messageT <= 0) this.message = "";
    }
    if (this.phase === "bonus") return this.bonusStep(dt);
    if (this.phase !== "play") return;
    if (this.saveArmed) down("ballSave");
    down("spinnerLit"); down("rampDouble"); down("superBumpers"); down("cupCool");
    this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.45);
    if (this.plunging) this.plunger = Math.min(1, this.plunger + dt / 1.1);
    else this.plunger = Math.max(0, this.plunger - dt * 12);
    if (this.autoPlunge > 0) {
      this.autoPlunge -= dt;
      if (this.autoPlunge <= 0) this.launch(2100 + this.rand() * 120);
    }
    if (this.dropReset > 0) {
      this.dropReset -= dt;
      if (this.dropReset <= 0) {
        this.drops = [true, true, true];
        this.emit("dropReset");
      }
    }
    if (this.time - this.lastShot > 6) this.combo = 1;
    // The spinner coasts down and counts half turns.
    if (this.spinV !== 0) {
      this.spinAngle += this.spinV * dt;
      this.spinV *= Math.exp(-1.5 * dt);
      const turns = Math.floor(Math.abs(this.spinAngle) / Math.PI);
      while (this.spinTurns < turns) {
        this.spinTurns++;
        this.add(this.spinnerLit > 0 ? 1000 : 200);
        this.emit("spin");
        this.advance("spin");
      }
      if (Math.abs(this.spinV) < 3) {
        this.spinV = 0;
        this.spinAngle = 0;
        this.spinTurns = 0;
      }
    }
    // A ball that sits still where it should not gets a kick, like a real table's ball search.
    for (const b of this.balls) {
      if (b.mode !== "free") continue;
      const slow = Math.hypot(b.vx, b.vy) < 25;
      const cradled = this.flippers.some((f) => f.pressed && Math.hypot(b.x - f.x, b.y - f.y) < 120);
      const waiting = b.x > 492 && b.y > 900;
      b.still = slow && !cradled && !waiting ? b.still + dt : 0;
      if (b.still > 2.5) {
        b.still = 0;
        b.vx = (this.rand() - 0.5) * 500;
        b.vy = -450;
        this.stuckFixes++;
        this.stuckAt.push([Math.round(b.x), Math.round(b.y)]);
      }
    }
  }

  private sub(dt: number) {
    const live = this.phase === "play" && !this.tilted;
    for (const f of this.flippers) {
      const up = rad(T.FLIPPER.up);
      const rest = rad(T.FLIPPER.rest);
      const want = f.pressed && live ? -36 : 17;
      f.w += Math.sign(want - f.w) * Math.min(Math.abs(want - f.w), 4200 * dt);
      f.a += f.w * dt;
      if (f.a < up) { f.a = up; f.w = 0; }
      if (f.a > rest) { f.a = rest; f.w = 0; }
    }
    if (this.phase === "attract" || this.phase === "over") return;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.mode === "held") this.heldStep(b, dt);
      else if (b.mode === "rail") this.railStep(b, dt);
      else this.freeStep(b, dt);
      if (b.y > T.DRAIN_Y) {
        this.balls.splice(i, 1);
        this.drained(b);
      }
    }
    for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) this.ballBall(this.balls[i], this.balls[j]);
  }

  private freeStep(b: Ball, dt: number) {
    b.lastY = b.y;
    b.vy += G * dt;
    const drag = 1 - 0.035 * dt;
    b.vx *= drag;
    b.vy *= drag;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_V) { b.vx *= MAX_V / sp; b.vy *= MAX_V / sp; }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.roll += (b.vx * dt) / R;

    for (const c of T.COLLIDERS) {
      if (c.t === "seg") {
        if (c.tag && c.tag.startsWith("drop") && !this.drops[+c.tag[4]]) continue;
        this.hitSeg(b, c.ax, c.ay, c.bx, c.by, c.r, c.e, c.tag);
      } else if (c.t === "circ") {
        const dx = b.x - c.x;
        const dy = b.y - c.y;
        const lim = R + c.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < lim * lim && d2 > 0) {
          const d = Math.sqrt(d2);
          this.respond(b, dx / d, dy / d, lim - d, c.e, c.tag, 0.5);
        }
      } else {
        const dx = b.x - c.cx;
        const dy = b.y - c.cy;
        const d = Math.hypot(dx, dy);
        const gap = Math.abs(d - c.R);
        if (gap < R + c.r && d > 0) {
          let ang = (Math.atan2(-dy, dx) * 180) / Math.PI;
          while (ang < c.a0) ang += 360;
          if (ang <= c.a1) {
            const s = d < c.R ? -1 : 1;
            this.respond(b, (s * dx) / d, (s * dy) / d, R + c.r - gap, c.e, undefined, 0.5);
          }
        }
      }
    }
    // The one-way gate at the top of the shooter lane only stops balls that are above it.
    for (const g of T.GATES) {
      const side = (g.bx - g.ax) * (b.y - g.ay) - (g.by - g.ay) * (b.x - g.ax);
      if (side < 0) this.hitSeg(b, g.ax, g.ay, g.bx, g.by, 2, 0.15);
    }
    // The plunger is the floor of the shooter lane.
    if (b.x > 492) {
      const py = T.PLUNGER_Y + this.plunger * 34;
      if (b.y + R > py) {
        b.y = py - R;
        if (b.vy > 0) {
          if (b.vy > 120) this.emit("wall", b.vy);
          b.vy = b.vy > 90 ? -b.vy * 0.25 : 0;
        }
      }
    }
    for (const f of this.flippers) this.hitFlipper(b, f);
    this.switches_(b);
  }

  private hitSeg(b: Ball, ax: number, ay: number, bx: number, by: number, r: number, e: number, tag?: string) {
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    let t = ((b.x - ax) * ex + (b.y - ay) * ey) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = b.x - (ax + ex * t);
    const dy = b.y - (ay + ey * t);
    const lim = R + r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= lim * lim || d2 === 0) return;
    const d = Math.sqrt(d2);
    this.respond(b, dx / d, dy / d, lim - d, e, tag, t);
  }

  /** Push the ball out along the normal and bounce it. */
  private respond(b: Ball, nx: number, ny: number, depth: number, e: number, tag: string | undefined, t: number) {
    b.x += nx * depth;
    b.y += ny * depth;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return;
    const hard = -vn;
    // Soft touches do not bounce, so a rolling ball settles instead of buzzing.
    const bounce = hard < 40 ? 0 : e * Math.min(1, hard / 160);
    b.vx -= (1 + bounce) * vn * nx;
    b.vy -= (1 + bounce) * vn * ny;
    // A little grip along the wall.
    const tx = -ny;
    const ty = nx;
    const vt = b.vx * tx + b.vy * ty;
    const grip = Math.min(0.06, hard / 9000);
    b.vx -= vt * grip * tx;
    b.vy -= vt * grip * ty;
    if (hard > 150 && !tag) this.emit("wall", hard);
    if (!tag || this.phase !== "play") return;
    const live = !this.tilted;
    if (tag.startsWith("bumper")) {
      if (!live) return;
      const i = +tag[6];
      const out = 780 + this.rand() * 120;
      const now = b.vx * nx + b.vy * ny;
      if (now < out) { b.vx += (out - now) * nx; b.vy += (out - now) * ny; }
      this.bumperFlash[i] = 0.16;
      this.bumperHits++;
      this.add(this.superBumpers > 0 ? 1500 : 500);
      this.emit("bumper", i);
      this.advance("bumper");
      this.touched();
    } else if (tag.startsWith("sling")) {
      if (!live || hard < 110 || t < 0.1 || t > 0.9) return;
      const i = +tag[5];
      const out = 900;
      const now = b.vx * nx + b.vy * ny;
      if (now < out) { b.vx += (out - now) * nx; b.vy += (out - now) * ny; }
      b.vy -= 120;
      this.slingFlash[i] = 0.14;
      this.add(110);
      this.emit("sling", i);
      this.touched();
    } else if (hard > 70) {
      if (tag.startsWith("banner")) this.hitBanner(+tag[6]);
      else if (tag.startsWith("drop")) this.hitDrop(+tag[4]);
    }
  }

  private hitFlipper(b: Ball, f: Flipper) {
    const ux = f.side * Math.cos(f.a);
    const uy = Math.sin(f.a);
    const rx = b.x - f.x;
    const ry = b.y - f.y;
    let t = (rx * ux + ry * uy) / T.FLIPPER.len;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ux * T.FLIPPER.len * t;
    const cy = uy * T.FLIPPER.len * t;
    const dx = rx - cx;
    const dy = ry - cy;
    const fr = T.FLIPPER.rBase + (T.FLIPPER.rTip - T.FLIPPER.rBase) * t;
    const lim = R + fr;
    const d2 = dx * dx + dy * dy;
    if (d2 >= lim * lim || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    b.x += nx * (lim - d);
    b.y += ny * (lim - d);
    // Velocity of the flipper's surface where the ball touches it.
    const qx = cx + nx * fr;
    const qy = cy + ny * fr;
    const sx = f.w * (-f.side * qy);
    const sy = f.w * (f.side * qx);
    const rvx = b.vx - sx;
    const rvy = b.vy - sy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;
    const hard = -vn;
    const e = hard < 50 ? 0 : 0.5 * Math.min(1, hard / 200) * (hard > 1500 ? 0.85 : 1);
    const j = (1 + e) * vn;
    const tx = -ny;
    const ty = nx;
    const vt = rvx * tx + rvy * ty;
    const grip = Math.min(0.12, hard / 4000);
    b.vx -= j * nx + vt * grip * tx;
    b.vy -= j * ny + vt * grip * ty;
    if (hard > 200) this.emit("wall", hard * 0.6);
  }

  private ballBall(a: Ball, b: Ball) {
    if (a.mode !== "free" || b.mode !== "free") return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= 4 * R * R || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const push = (2 * R - d) / 2;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel >= 0) return;
    const j = -0.95 * rel;
    a.vx -= j * nx; a.vy -= j * ny;
    b.vx += j * nx; b.vy += j * ny;
    if (-rel > 150) this.emit("wall", -rel);
  }

  private railStep(b: Ball, dt: number) {
    b.sv += (b.s < T.RAMP.climb ? -760 : 230) * dt;
    b.sv *= 1 - 0.25 * dt;
    const before = b.s;
    b.s += b.sv * dt;
    // The ramp counts when the ball tops the climb, not when it enters.
    if (before < T.RAMP.climb && b.s >= T.RAMP.climb) this.rampMade();
    if (b.s <= 0) {
      // Not enough speed: the ball rolls back out of the ramp.
      const [x, y] = railPoint(0);
      Object.assign(b, { mode: "free", x, y, vx: -RAMP_U[0] * Math.abs(b.sv), vy: -RAMP_U[1] * Math.abs(b.sv) });
      this.emit("rampFail");
      return;
    }
    if (b.s >= RAIL_TOTAL) {
      const [x, y] = railPoint(RAIL_TOTAL);
      Object.assign(b, { mode: "free", x, y: y + 4, vx: 0, vy: Math.min(340, Math.abs(b.sv) * 0.5) });
      this.emit("railDrop");
      return;
    }
    const [x, y, ux] = railPoint(b.s);
    b.roll += (ux * b.sv * dt) / R;
    b.x = x;
    b.y = y;
  }

  private heldStep(b: Ball, dt: number) {
    b.held -= dt;
    if (b.held > 0) return;
    // Out of the dungeon, towards the right flipper.
    const sp = 520 + this.rand() * 30;
    Object.assign(b, { mode: "free", vx: -0.3 * sp, vy: 0.954 * sp });
    this.cupCool = 0.7;
    this.cupFlash = 0.25;
    this.emit("cupOut");
  }

  // ---- switches ---------------------------------------------------------------------------------

  private switches_(b: Ball) {
    if (this.phase !== "play") return;
    for (const z of T.SENSORS) {
      const dx = b.x - z.x;
      const dy = b.y - z.y;
      const inside = dx * dx + dy * dy < z.r * z.r;
      if (inside === b.inside.has(z.id)) continue;
      if (!inside) { b.inside.delete(z.id); continue; }
      b.inside.add(z.id);
      this.rollover(z.id, b);
      if (b.mode !== "free") return;
    }
    // Spinner: a gate across the orbit lane that the ball pushes through.
    const sp = T.SPINNER;
    if (Math.abs(b.x - sp.x) < sp.half + 4 && (b.lastY - sp.y) * (b.y - sp.y) < 0) {
      this.spinV = (b.vy < 0 ? -1 : 1) * Math.min(60, Math.abs(b.vy) / 22);
      b.vy *= 0.94;
      this.touched();
    }
    // The dungeon.
    const S = T.SAUCER;
    if (this.cupCool <= 0 && Math.hypot(b.x - S.x, b.y - S.y) < 9 && Math.hypot(b.vx, b.vy) < 1500) {
      Object.assign(b, { mode: "held", x: S.x, y: S.y, vx: 0, vy: 0, held: 1.1 });
      this.cup(b);
    }
  }

  private rollover(id: string, b: Ball) {
    if (this.tilted) return;
    if (id.startsWith("lane")) return this.topLane(+id[4]);
    if (id === "ramp") {
      const along = b.vx * RAMP_U[0] + b.vy * RAMP_U[1];
      if (along > 260) {
        Object.assign(b, { mode: "rail", s: 4, sv: along * 0.92 });
        b.inside.clear();
        this.emit("rampUp", along);
      }
      return;
    }
    if (id === "feed" || id === "star") {
      if (id === "star") { this.add(1000); this.emit("roll"); this.touched(); }
      return;
    }
    if (id === "orbitLow") {
      if (this.time - this.orbitTop < 2.5) this.orbitTop = -9; // came down the lane, not up it
      else this.orbitLow = this.time;
      return;
    }
    if (id === "orbitTop") {
      if (this.time - this.orbitLow < 2.5 && b.vy < 0) {
        this.orbitLow = -9;
        this.orbits++;
        this.shot("orbit", 7500, "ORBIT");
        this.advance("orbit");
      } else this.orbitTop = this.time;
      return;
    }
    this.touched();
    this.switches++;
    if (id === "inL") { this.spinnerLit = 12; this.add(1500); this.emit("roll"); }
    else if (id === "inR") { this.rampDouble = 10; this.add(1500); this.emit("roll"); }
    else if (id === "outL" || id === "outR") {
      const i = id === "outL" ? 0 : 1;
      this.add(5000);
      if (this.rescue[i] && !this.multiball) {
        this.rescue[i] = false;
        b.rescued = true;
        this.say("MOAT RESCUE", 2);
      }
      this.emit("outlane");
    }
  }

  /** The first switch after a launch starts the ball saver and ends the skill shot. */
  private touched() {
    if (!this.saveArmed) this.saveArmed = true;
    this.skillLane = -1;
  }

  private topLane(i: number) {
    this.switches++;
    const skill = this.skillLane === i;
    this.touched();
    if (skill) {
      this.add(25_000);
      this.say("SKILL SHOT 25,000", 2.2);
      this.flash = 0.6;
      this.emit("skill");
    }
    this.advance("lane");
    this.emit("lane");
    this.add(1000);
    this.lanes[i] = true;
    if (this.lanes.every(Boolean)) {
      this.lanes = [false, false, false];
      this.superBumpers = 20;
      if (this.mult < 5) {
        this.mult++;
        this.say(`BONUS ${this.mult}X`, 2);
      } else {
        this.add(25_000);
        this.say("LANES 25,000", 2);
      }
      this.show = 1;
      this.emit("laneDone");
    }
  }

  private hitBanner(i: number) {
    this.switches++;
    this.touched();
    this.emit("target");
    this.add(2000);
    this.advance("banner");
    if (this.banners[i]) return;
    this.banners[i] = true;
    if (this.banners.every(Boolean)) {
      this.banners = [false, false, false];
      this.add(20_000);
      if (!this.multiball && !this.multiLit) {
        this.multiLit = true;
        this.say("SIEGE IS LIT", 2.2);
      } else this.say("BANNERS 20,000", 2);
      this.show = 1;
      this.emit("bank");
    }
  }

  private hitDrop(i: number) {
    if (!this.drops[i]) return;
    this.switches++;
    this.touched();
    this.drops[i] = false;
    this.add(2500);
    this.emit("drop");
    this.advance("drop");
    const down = this.drops.filter((d) => !d).length;
    if (!this.quest) {
      this.offered = down - 1;
      const q = this.tier()[this.offered];
      this.say(q.name, 2.4);
      this.emit("offer");
    }
    if (down === 3) {
      this.dropReset = 1.2;
      if (this.quest) {
        this.add(15_000);
        this.rescue = [true, true];
        this.say("MOAT RESCUE LIT", 2);
        this.emit("bank");
      }
    }
  }

  private cup(_b: Ball) {
    this.touched();
    this.switches++;
    this.cupFlash = 0.3;
    this.emit("cupIn");
    this.shot("cup", 5000, "DUNGEON");
    if (this.accept()) return;
    this.advance("cup");
    if (this.extraLit) {
      this.extraLit = false;
      this.extraBalls++;
      this.say("EXTRA BALL", 2.5);
      this.flash = 1;
      this.emit("extraBall");
    } else if (this.multiLit && !this.multiball) {
      this.multiLit = false;
      this.multiball = true;
      this.ballSave = Math.max(this.ballSave, 12);
      this.say("SIEGE MULTIBALL", 3);
      this.flash = 1.2;
      _b.held = 2.2;
      this.serve(true);
      this.emit("multiball");
    }
  }

  private tier() {
    return QUESTS[Math.min(2, Math.floor(this.rank / 3))];
  }

  /** An offered quest starts when the ramp or the dungeon is shot. */
  private accept() {
    if (this.offered === null || this.quest) return false;
    const def = this.tier()[this.offered];
    this.quest = { def, step: 0, left: def.steps[0].n };
    this.offered = null;
    this.dropReset = 0.4;
    this.say("QUEST ACCEPTED", 2.2);
    this.show = 1;
    this.emit("questStart");
    return true;
  }

  private advance(shot: Shot) {
    const q = this.quest;
    if (!q || q.def.steps[q.step].shot !== shot || this.tilted) return;
    q.left--;
    if (q.left > 0) return;
    q.step++;
    if (q.step < q.def.steps.length) {
      q.left = q.def.steps[q.step].n;
      this.add(10_000);
      this.emit("questStep");
      return;
    }
    this.quest = null;
    this.questsDone++;
    const award = q.def.award;
    this.add(award);
    this.say(`QUEST DONE ${award.toLocaleString("en-US")}`, 3);
    this.flash = 1;
    this.show = 2;
    this.emit("questDone");
    this.seats += q.def.seats;
    if (this.seats >= T.RING.n && this.rank < RANKS.length - 1) {
      this.seats -= T.RING.n;
      this.rank++;
      this.add(100_000 * this.rank);
      this.say(`RANK: ${RANKS[this.rank].toUpperCase()}`, 3.5);
      this.show = 3;
      this.emit("rankUp");
    }
    this.seats = Math.min(this.seats, T.RING.n);
  }

  /** A big shot: scores with the combo multiplier, and chains if made soon after another. */
  private shot(kind: "orbit" | "ramp" | "cup", value: number, label: string) {
    this.touched();
    if (this.time - this.lastShot < 6 && this.combo < 5) this.combo++;
    this.lastShot = this.time;
    const total = value * this.combo;
    this.add(total);
    if (this.combo > 1) {
      this.say(`${label} COMBO ${this.combo}X`, 1.8);
      this.emit("combo", this.combo);
    } else if (kind !== "cup") this.say(`${label} ${total.toLocaleString("en-US")}`, 1.5);
    this.emit(kind === "cup" ? "roll" : kind);
  }

  /** The ball has topped the ramp. */
  private rampMade() {
    this.ramps++;
    this.rampsGame++;
    this.switches++;
    let v = 10_000;
    if (this.rampDouble > 0) v *= 2;
    if (this.multiball) {
      v = 30_000 + 10_000 * this.rank;
      this.flash = 0.7;
      this.emit("jackpot");
    }
    this.shot("ramp", v, this.multiball ? "JACKPOT" : "RAMP");
    if (this.accept()) return;
    this.advance("ramp");
    if (this.ramps === 3 && !this.extraGiven) {
      this.extraGiven = true;
      this.extraLit = true;
      this.say("EXTRA BALL IS LIT", 2.2);
    }
  }

  // ---- ball in, ball out ------------------------------------------------------------------------

  private makeBall(): Ball {
    return { x: T.LANE_X, y: T.PLUNGER_Y - R - 46, vx: 0, vy: 0, mode: "free", s: 0, sv: 0, held: 0, still: 0, inside: new Set(), rescued: false, roll: 0, lastY: 0 };
  }
  private serve(auto: boolean) {
    this.balls.push(this.makeBall());
    this.emit("serve");
    if (auto) this.autoPlunge = 0.9;
  }
  private newBall() {
    this.tilted = false;
    this.warnings = 0;
    this.tiltMeter = 0;
    this.switches = 0;
    this.ramps = 0;
    this.orbits = 0;
    this.mult = 1;
    this.combo = 1;
    this.lanes = [false, false, false];
    this.saveArmed = false;
    this.ballSave = 14;
    this.skillLane = Math.floor(this.rand() * 3);
    this.multiball = false;
    this.phase = "play";
    this.idle = "";
    this.serve(false);
    this.say(`BALL ${this.ballNo}`, 2);
  }
  private launch(speed: number) {
    for (const b of this.balls) {
      if (b.mode === "free" && b.x > 492 && b.y > 900 && Math.abs(b.vy) < 60) {
        b.vy = -speed * (0.985 + this.rand() * 0.03);
        this.emit("launch", speed);
      }
    }
    this.plunger = 0;
  }

  private drained(b: Ball) {
    if (this.phase !== "play") return;
    this.emit("drain");
    if (this.balls.length > 0) {
      if (this.multiball && this.ballSave > 0) return this.serve(true);
      if (this.balls.length === 1 && this.multiball) {
        this.multiball = false;
        this.say("SIEGE OVER", 2);
      }
      return;
    }
    if (!this.tilted && (b.rescued || (this.saveArmed && this.ballSave > 0) || !this.saveArmed)) {
      if (!b.rescued) this.say("BALL SAVED", 2);
      this.emit("saved");
      if (!b.rescued) this.ballSave = Math.min(this.ballSave, 4);
      return this.serve(true);
    }
    // End of ball: count the bonus on the display.
    this.multiball = false;
    this.phase = "bonus";
    for (const f of this.flippers) f.pressed = false;
    this.bonusQueue = [];
    if (this.tilted) this.bonusQueue.push({ text: "TILT - NO BONUS", add: 0 });
    else {
      const parts: [string, number][] = [
        [`SWITCHES ${this.switches}`, this.switches * 150],
        [`RAMPS ${this.ramps}`, this.ramps * 2500],
        [`ORBITS ${this.orbits}`, this.orbits * 2500],
        [`QUESTS ${this.questsDone}`, this.questsDone * 10_000],
      ];
      const sum = parts.reduce((s, p) => s + p[1], 0);
      for (const [text, v] of parts) if (v > 0) this.bonusQueue.push({ text, add: 0 });
      this.bonusQueue.push({ text: this.mult > 1 ? `BONUS ${this.mult}X ${(sum * this.mult).toLocaleString("en-US")}` : `BONUS ${sum.toLocaleString("en-US")}`, add: sum * this.mult });
    }
    this.bonusT = 0.9;
    this.say("END OF BALL", 5);
  }

  private bonusStep(dt: number) {
    this.bonusT -= dt;
    if (this.bonusT > 0) return;
    const next = this.bonusQueue.shift();
    if (next) {
      this.score += next.add;
      this.say(next.text, 5);
      this.emit("bonusTick");
      this.bonusT = 0.85;
      return;
    }
    if (this.extraBalls > 0) {
      this.extraBalls--;
      this.newBall();
      this.say("SHOOT AGAIN", 2);
    } else if (this.ballNo < BALLS_PER_GAME) {
      this.ballNo++;
      this.newBall();
    } else {
      this.phase = "over";
      this.say("GAME OVER", 1e9);
      this.emit("gameOver");
    }
  }

  // ---- display and lamps ------------------------------------------------------------------------

  private add(n: number) {
    if (!this.tilted) this.score += n;
  }
  private say(text: string, seconds: number) {
    this.message = text;
    this.messageT = seconds;
    // The display keeps showing the last thing that happened, as these tables do.
    if (seconds < 10 && !text.startsWith("BALL ")) this.idle = text;
  }
  private emit(kind: string, v?: number) {
    this.events.push({ kind, v });
  }

  /** Lines for the quest box of the display. */
  get questText(): { title: string; lines: string[] } {
    if (this.phase === "attract" || this.phase === "over") return { title: "", lines: [] };
    if (this.quest) {
      const st = this.quest.def.steps[this.quest.step];
      return { title: this.quest.def.name, lines: [st.hint, `${st.n - this.quest.left} OF ${st.n}`] };
    }
    if (this.offered !== null) return { title: this.tier()[this.offered].name, lines: ["SHOOT THE RAMP OR", "DUNGEON TO ACCEPT"] };
    return { title: "NO QUEST", lines: ["HIT THE DROP TARGETS", "TO CHOOSE A QUEST"] };
  }
  get idleText() {
    if (this.onPlunger) return "HOLD SPACE TO LAUNCH";
    if (this.multiball) return "SIEGE: RAMP = JACKPOT";
    return this.idle;
  }

  /** How bright a lamp is right now, 0 to 1. */
  lamp(l: Lamp, index: number): number {
    const t = this.time;
    const fast = Math.floor(t * 8) % 2;
    const slow = Math.floor(t * 3) % 2;
    /** A row of bulbs running towards its shot. */
    const chase = (i: number) => ((i + Math.floor(t * 10)) % 3 === 0 ? 1 : 0.15);
    if (this.phase === "attract" || this.phase === "over") {
      const scene = Math.floor(t / 5) % 4;
      if (scene === 0) return Math.sin(l.y / 60 - t * 5) > 0.3 ? 1 : 0.05;
      if (scene === 1) return Math.sin(Math.hypot(l.x - T.RING.x, l.y - T.RING.y) / 45 - t * 6) > 0.2 ? 1 : 0.05;
      if (scene === 2) return (index * 7 + Math.floor(t * 4)) % 3 === 0 ? 1 : 0.05;
      return Math.sin(l.x / 50 + t * 5) > 0.3 ? 1 : 0.05;
    }
    if (this.tilted) return 0;
    if (this.flash > 0) return fast;
    if (this.show > 0 && (l.id === "gi" || l.id[0] === "t" || l.id.startsWith("seat"))) return Math.sin(l.y / 50 - t * 14) > 0 ? 1 : 0.1;
    const id = l.id;
    const step = this.quest ? this.quest.def.steps[this.quest.step].shot : null;
    const offered = this.offered !== null;
    switch (id) {
      case "gi": return 0.8;
      case "tOrbit": return step === "orbit" || step === "spin" ? chase(index) : this.spinnerLit > 0 ? 0.8 : 0.12;
      case "tDrop": return step === "drop" || (!this.quest && !offered) ? chase(index) : 0.12;
      case "tRamp": return offered || step === "ramp" || this.multiball ? chase(index) : this.rampDouble > 0 ? 0.8 : 0.12;
      case "tCup": return offered || step === "cup" || this.extraLit || this.multiLit ? chase(index) : 0.12;
      case "tBanner": return step === "banner" || step === "bumper" || step === "lane" ? chase(index) : 0.12;
      case "quest": return this.quest ? 1 : offered ? slow : 0;
      case "aOrbit": case "aOrbit2": return step === "orbit" || step === "spin" ? fast : this.spinnerLit > 0 ? 1 : 0;
      case "aDrop": return step === "drop" ? fast : !this.quest && !offered ? slow : 0;
      case "aRamp": case "aRamp2": return offered || step === "ramp" || this.multiball ? fast : this.rampDouble > 0 ? 1 : 0;
      case "aCup": return offered || step === "cup" || this.extraLit || this.multiLit ? fast : 0;
      case "aBanner": return step === "banner" || step === "bumper" || step === "lane" ? fast : 0;
      case "extra": return this.extraLit ? fast : 0;
      case "multi": return this.multiball ? 1 : this.multiLit ? fast : 0;
      case "inL": return this.spinnerLit > 0 ? 1 : 0;
      case "inR": return this.rampDouble > 0 ? 1 : 0;
      case "outL": return this.rescue[0] ? 1 : 0;
      case "outR": return this.rescue[1] ? 1 : 0;
      case "again": return this.ballSave > 0 && (this.saveArmed || this.balls.length > 0) && this.ballSave < 14 ? fast : this.ballSave > 0 || this.extraBalls > 0 ? 1 : 0;
      case "spin": return this.spinnerLit > 0 ? fast : 0;
      case "star": return slow;
      case "feed": return 1;
    }
    const n = +id[id.length - 1];
    if (id.startsWith("lane")) return this.skillLane === n ? fast : this.lanes[n] ? 1 : 0;
    if (id.startsWith("seat")) return +id.slice(4) < this.seats ? 1 : 0;
    if (id.startsWith("drop")) return this.drops[n] ? 1 : 0;
    if (id.startsWith("banner")) return this.banners[n] ? 1 : step === "banner" ? fast * 0.6 : 0;
    if (id.startsWith("orb")) return this.orbits > n ? 1 : 0;
    if (id.startsWith("rampN")) return this.ramps > n ? 1 : 0;
    if (id.startsWith("bumper")) return this.bumperFlash[n] > 0 ? 1 : this.superBumpers > 0 ? 0.7 : 0.25;
    if (id[0] === "x") return this.mult >= n ? 1 : 0;
    return 0;
  }
}
