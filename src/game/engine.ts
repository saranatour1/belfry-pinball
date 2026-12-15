import {
  ARCH, BALL_R, DOCK, DOCK_WIRE, FLIPPERS, H, KICKBACKS, PLUNGER, RAMP, RAMP_MOUTH, RING, SPINNER,
  arcs, bumpers, drops, gates, lamps, posts, rollovers, slings, targets, walls,
} from "./table.ts";

export const BALLS_PER_GAME = 3;
export const RANKS = ["Stargazer", "Scout", "Pathfinder", "Navigator", "Voyager", "Pioneer", "Trailblazer", "Star Chaser", "Legend"];

type Goal = "bumper" | "ramp" | "lanes" | "orbit" | "target" | "spin" | "dock" | "drop" | "tour";
export type MissionDef = { name: string; goal: Goal; need: number; todo: string; lights: number };
/** Three missions on offer at a time, one per mission target. They get harder every three ranks. */
export const MISSION_TIERS: MissionDef[][] = [
  [
    { name: "Pulsar Survey", goal: "bumper", need: 8, todo: "Hit the bumpers", lights: 4 },
    { name: "Comet Run", goal: "ramp", need: 2, todo: "Shoot the ramp", lights: 4 },
    { name: "Star Chart", goal: "lanes", need: 4, todo: "Roll through the top lanes", lights: 4 },
  ],
  [
    { name: "Orbit Insertion", goal: "orbit", need: 2, todo: "Shoot the left orbit", lights: 4 },
    { name: "Target Practice", goal: "target", need: 6, todo: "Hit the side targets", lights: 4 },
    { name: "Spin Up", goal: "spin", need: 24, todo: "Spin the orbit spinner", lights: 4 },
  ],
  [
    { name: "Deep Scan", goal: "dock", need: 2, todo: "Shoot the dock", lights: 6 },
    { name: "Meteor Storm", goal: "bumper", need: 20, todo: "Hit the bumpers", lights: 6 },
    { name: "Grand Tour", goal: "tour", need: 3, todo: "Ramp, orbit and dock", lights: 6 },
  ],
];
const MISSION_TIME = 75;

export type GameEvent =
  | { kind: "flip"; side: number }
  | { kind: "bumper"; i: number; x: number; y: number }
  | { kind: "sling"; i: number }
  | { kind: "thud"; strength: number }
  | { kind: "target" | "drop" | "lane"; i: number }
  | { kind: "launch"; power: number }
  | { kind: "ramp"; combo: number }
  | {
      kind:
        | "bankDone" | "dropsDone" | "lanesDone" | "inlane" | "outlane" | "spin" | "orbit" | "rampEnter" | "rampFail"
        | "dockIn" | "dockOut" | "kickback" | "serve" | "loaded" | "drain" | "save" | "bonusTick" | "bonusTotal"
        | "missionSelect" | "missionStart" | "missionStep" | "missionDone" | "missionFail" | "rankUp" | "extraBall"
        | "extraLit" | "multiball" | "jackpot" | "skill" | "nudge" | "tiltWarn" | "tilt" | "start" | "gameOver" | "gate";
    };

type BallMode = "free" | "serve" | "plunger" | "wire" | "dock" | "kick";
export type Ball = {
  x: number; y: number; z: number; vx: number; vy: number;
  mode: BallMode;
  /** Seconds left in a timed mode (serve, dock, kick). */
  t: number;
  /** Position and speed along a wire. */
  s: number; sv: number; wire: Wire | null; scored: boolean;
  /** Rollovers the ball is over right now, so each counts once per pass. */
  over: Set<string>;
  still: number;
  /** Seconds left in which a pass through the left gate counts as an orbit. */
  orbitT: number;
  /** Which side of each gate the ball was on. */
  gateSide: number[];
  launched: boolean;
  side: number;
};

/** A wire path measured out so a ball can ride it by distance. */
type Wire = { pts: [number, number, number][]; at: number[]; len: number; top: number };
function measure(pts: [number, number, number][]): Wire {
  const at = [0];
  let top = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay, az] = pts[i - 1];
    const [bx, by, bz] = pts[i];
    at.push(at[i - 1] + Math.hypot(bx - ax, by - ay, bz - az));
    if (bz > pts[top][2]) top = i;
  }
  return { pts, at, len: at[at.length - 1], top: at[top] };
}
const RAMP_WIRE = measure(RAMP);
const DOCK_RIDE = measure(DOCK_WIRE);

function wireAt(w: Wire, s: number): [number, number, number, number] {
  let i = 1;
  while (i < w.at.length - 1 && w.at[i] < s) i++;
  const span = w.at[i] - w.at[i - 1] || 1;
  const k = Math.min(1, Math.max(0, (s - w.at[i - 1]) / span));
  const a = w.pts[i - 1];
  const b = w.pts[i];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, (b[2] - a[2]) / span];
}

// ---------- tuning ----------
const G = 1750; // pull down the table, units/s²
const SUB = 4; // physics substeps per step; the loop steps 240 times a second
const MAX_V = 3100;
const FLIP_UP = 31; // rad/s
const FLIP_DOWN = 17;
/** The left gate is a dead stop, so a fast ball drops off it into the pocket. */
const GATE_BOUNCE = [1.02, 1.25];
const BUMPER_KICK = 880;
const SLING_KICK = 1150;
const WIRE_G = 5600;

/** A small seeded generator, so a test run can be repeated exactly. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export class Engine {
  phase: "attract" | "play" | "bonus" | "over" = "attract";
  balls: Ball[] = [];
  events: GameEvent[] = [];
  time = 0;
  random: () => number;

  score = 0;
  ballNo = 1;
  extraBalls = 0;
  flippers = FLIPPERS.map((f) => ({ angle: f.rest, w: 0, on: false }));
  bumperFlash: number[] = bumpers.map(() => 0);
  bumperHits = 0;
  bumperLevel = 0;
  slingFlash = [0, 0];
  dropDown = [false, false, false];
  dropReset = 0;
  bankLit = { left: [false, false, false], right: [false, false, false] };
  targetFlash: number[] = targets.map(() => 0);
  lanesLit = [false, false, false, false];
  multiplier = 1;
  kickLit = [true, true];
  kickFlash = [0, 0];
  spinner = { angle: 0, w: 0, count: 0 };
  gateSwing = [0, 0];
  pull = 0;
  pulling = false;
  skillLane = -1;
  saveT = 0;
  tiltMeter = 0;
  tilted = false;
  shake = { x: 0, y: 0 };

  rank = 0;
  progress = 0;
  selected: number | null = null;
  mission: { def: MissionDef; slot: number; got: number; left: number; tour: number } | null = null;
  missionsDone = 0;
  extraLit = false;
  multiLit = false;
  multiball = false;
  comboT = 0;
  combo = 0;

  // Counted up at the end of each ball.
  private bonus = { ramps: 0, orbits: 0, lanes: 0, bumpers: 0 };
  bonusLines: string[] = [];
  private bonusT = 0;
  private bonusStep = 0;
  private bonusTotal = 0;
  private serveT = 0;
  private autoLaunch = 0;
  /** Each ball gets one ball save, started by its first launch. */
  private saveGiven = false;

  message = "Press Start";
  private messageT = 0;
  lamp: Record<string, number> = {};

  constructor(seed = Date.now()) {
    this.random = rng(seed);
    for (const l of lamps) this.lamp[l.id] = 0;
  }

  get tier() {
    return Math.min(2, Math.floor(this.rank / 3));
  }
  get onPlunger() {
    return this.balls.some((b) => b.mode === "plunger");
  }

  // ---------- controls ----------

  start() {
    this.phase = "play";
    this.score = 0;
    this.ballNo = 1;
    this.extraBalls = 0;
    this.rank = 0;
    this.progress = 0;
    this.selected = null;
    this.mission = null;
    this.missionsDone = 0;
    this.extraLit = false;
    this.multiLit = false;
    this.multiball = false;
    this.bumperHits = 0;
    this.bumperLevel = 0;
    this.multiplier = 1;
    this.kickLit = [true, true];
    this.bankLit = { left: [false, false, false], right: [false, false, false] };
    this.dropDown = [false, false, false];
    this.balls = [];
    this.tilted = false;
    this.tiltMeter = 0;
    this.emit({ kind: "start" });
    this.newBall(1.6);
  }

  setFlipper(side: number, on: boolean) {
    const f = this.flippers[side];
    if (f.on === on) return;
    f.on = on;
    if (this.phase !== "play" || this.tilted) return;
    if (on) {
      this.emit({ kind: "flip", side });
      // The flipper buttons also move the lit top lanes along, as on a real table.
      const l = this.lanesLit;
      if (side === 0) l.push(l.shift()!);
      else l.unshift(l.pop()!);
    }
  }

  setPlunger(on: boolean) {
    if (this.phase !== "play") return;
    if (on) {
      if (this.onPlunger) this.pulling = true;
    } else if (this.pulling) {
      this.pulling = false;
      this.launch(this.pull);
      this.pull = 0;
    }
  }

  nudge(dir: -1 | 0 | 1) {
    if (this.phase !== "play" || this.tilted) return;
    this.tiltMeter += 1;
    this.shake = { x: dir * 6, y: -5 };
    for (const b of this.balls) {
      if (b.mode !== "free") continue;
      b.vx += dir * 170;
      b.vy -= 190;
    }
    if (this.tiltMeter > 2.6) {
      this.tilted = true;
      this.say("TILT", 4);
      this.emit({ kind: "tilt" });
      for (const f of this.flippers) f.on = false;
    } else if (this.tiltMeter > 1.6) {
      this.say("Careful! Tilt warning", 2);
      this.emit({ kind: "tiltWarn" });
    } else this.emit({ kind: "nudge" });
  }

  // ---------- the loop ----------

  step(dt: number) {
    this.time += dt;
    const h = dt / SUB;
    for (let i = 0; i < SUB; i++) this.substep(h);
    this.timers(dt);
    this.lights();
  }

  private emit(e: GameEvent) {
    this.events.push(e);
  }

  say(text: string, seconds = 3) {
    this.message = text;
    this.messageT = seconds;
  }

  private add(points: number) {
    if (!this.tilted) this.score += points;
  }

  private makeBall(): Ball {
    return {
      x: PLUNGER.x, y: H + 30, z: 0, vx: 0, vy: 0, mode: "serve", t: 0.7, s: 0, sv: 0, wire: null, scored: false,
      over: new Set(), still: 0, orbitT: 0, gateSide: [0, 0], launched: false, side: 0,
    };
  }

  /** Roll a ball out of the trough into the shooter lane. */
  private newBall(delay: number) {
    this.serveT = delay;
    this.saveGiven = false;
    this.saveT = 0;
    this.tilted = false;
    this.tiltMeter = 0;
    this.bonus = { ramps: 0, orbits: 0, lanes: 0, bumpers: 0 };
    this.skillLane = Math.floor(this.random() * 4);
    this.lanesLit = [false, false, false, false];
  }

  private serve(auto: boolean) {
    this.balls.push(this.makeBall());
    this.emit({ kind: "serve" });
    if (auto) this.autoLaunch = 1.1;
  }

  private launch(power: number) {
    const b = this.balls.find((x) => x.mode === "plunger");
    if (!b) return;
    b.mode = "free";
    b.vx = 0;
    b.vy = -(1620 + 1250 * Math.min(1, power));
    this.emit({ kind: "launch", power });
  }

  private timers(dt: number) {
    for (let i = 0; i < bumpers.length; i++) this.bumperFlash[i] = Math.max(0, this.bumperFlash[i] - dt);
    for (let i = 0; i < 2; i++) {
      this.slingFlash[i] = Math.max(0, this.slingFlash[i] - dt);
      this.kickFlash[i] = Math.max(0, this.kickFlash[i] - dt);
      this.gateSwing[i] *= Math.exp(-6 * dt);
    }
    for (let i = 0; i < this.targetFlash.length; i++) this.targetFlash[i] = Math.max(0, this.targetFlash[i] - dt);
    this.shake.x *= Math.exp(-14 * dt);
    this.shake.y *= Math.exp(-14 * dt);
    this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.45);
    if (this.messageT > 0) this.messageT -= dt;

    // Spinner: turns freely and scores every half turn.
    const sp = this.spinner;
    if (Math.abs(sp.w) > 0.4) {
      const before = Math.floor(sp.angle / Math.PI);
      sp.angle += sp.w * dt;
      sp.w *= Math.exp(-1.5 * dt);
      const n = Math.abs(Math.floor(sp.angle / Math.PI) - before);
      for (let i = 0; i < n; i++) {
        this.add(200);
        this.emit({ kind: "spin" });
        this.advance("spin");
      }
    } else if (sp.w !== 0) {
      // Settle flat.
      sp.w = 0;
      sp.angle = Math.round(sp.angle / Math.PI) * Math.PI;
    }

    if (this.phase === "bonus") return this.countBonus(dt);
    if (this.phase !== "play") return;

    if (this.pulling) this.pull = Math.min(1, this.pull + dt / 0.9);
    if (this.serveT > 0) {
      this.serveT -= dt;
      if (this.serveT <= 0) this.serve(false);
    }
    if (this.autoLaunch > 0) {
      this.autoLaunch -= dt;
      if (this.autoLaunch <= 0) this.launch(0.92);
    }
    const live = this.balls.some((b) => b.launched && b.mode !== "plunger");
    if (live && this.saveT > 0) this.saveT -= dt;
    if (this.comboT > 0) this.comboT -= dt;
    if (this.dropReset > 0) {
      this.dropReset -= dt;
      if (this.dropReset <= 0) this.dropDown = [false, false, false];
    }
    if (this.mission && live) {
      this.mission.left -= dt;
      if (this.mission.left <= 0) {
        this.say(`${this.mission.def.name} failed. Pick another mission`, 4);
        this.emit({ kind: "missionFail" });
        this.mission = null;
        this.selected = null;
        this.dropDown = [false, false, false];
      }
    }
  }

  // ---------- physics ----------

  private substep(h: number) {
    // Flippers first, so the ball meets them where they are now.
    for (let i = 0; i < 2; i++) {
      const f = this.flippers[i];
      const def = FLIPPERS[i];
      const on = f.on && this.phase === "play" && !this.tilted;
      const target = on ? def.up : def.rest;
      const speed = on ? FLIP_UP : FLIP_DOWN;
      const diff = target - f.angle;
      const stepA = Math.sign(diff) * Math.min(Math.abs(diff), speed * h);
      f.angle += stepA;
      f.w = stepA / h;
    }

    for (let bi = this.balls.length - 1; bi >= 0; bi--) {
      const b = this.balls[bi];
      if (b.mode === "serve") {
        // Rolls up out of the trough into the shooter lane.
        b.t -= h;
        const k = Math.max(0, b.t / 0.7);
        b.y = PLUNGER.y + 78 * k * k;
        if (b.t <= 0) {
          b.mode = "plunger";
          b.y = PLUNGER.y;
          this.emit({ kind: "loaded" });
          if (!this.autoLaunch) this.say(`Ball ${this.ballNo}. Hold Space, let go to launch`, 6);
        }
        continue;
      }
      if (b.mode === "plunger") {
        b.x = PLUNGER.x;
        b.y = PLUNGER.y + this.pull * 26;
        b.vx = b.vy = 0;
        continue;
      }
      if (b.mode === "wire") {
        this.rideWire(b, h);
        continue;
      }
      if (b.mode === "dock") {
        b.t -= h;
        if (b.t <= 0 && !this.dockHolds()) {
          b.mode = "wire";
          b.wire = DOCK_RIDE;
          b.s = 0;
          b.sv = 930;
          b.scored = true;
          this.emit({ kind: "dockOut" });
        }
        continue;
      }
      if (b.mode === "kick") {
        b.t -= h;
        if (b.t <= 0) {
          b.mode = "free";
          b.vx = 0;
          b.vy = -1650;
          this.kickFlash[b.side] = 0.3;
          this.emit({ kind: "kickback" });
        }
        continue;
      }

      b.vy += G * h;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > MAX_V) {
        b.vx *= MAX_V / sp;
        b.vy *= MAX_V / sp;
      }
      const px = b.x;
      const py = b.y;
      b.x += b.vx * h;
      b.y += b.vy * h;
      if (b.orbitT > 0) b.orbitT -= h;

      this.collide(b);
      this.switches(b, px, py);

      // A ball that has stopped somewhere it should not be gets a small shake loose.
      if (Math.abs(b.vx) + Math.abs(b.vy) < 12) {
        b.still += h;
        const cradled = b.y > 850 && this.flippers.some((f) => f.on);
        if (b.x > 499 && b.y > 925 && b.still > 0.25) {
          b.mode = "plunger";
          b.still = 0;
        } else if (b.still > 1.2 && !cradled) {
          b.vx = (this.random() - 0.5) * 300;
          b.vy = -260;
          b.still = 0;
        }
      } else b.still = 0;

      if (b.y > H + 20) {
        this.balls.splice(bi, 1);
        this.drained();
      }
    }

    // Balls against each other.
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const c = this.balls[j];
        if (a.mode !== "free" || c.mode !== "free") continue;
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= BALL_R * 2 || d === 0) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = (BALL_R * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        c.x += nx * push; c.y += ny * push;
        const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (rel < 0) {
          const j2 = -(1 + 0.85) * rel / 2;
          a.vx -= j2 * nx; a.vy -= j2 * ny;
          c.vx += j2 * nx; c.vy += j2 * ny;
        }
      }
    }
  }

  /**
   * Push the ball out of a surface whose nearest point is (cx, cy) and bounce it. `r` is the
   * distance at which they touch. Returns how hard it hit, or -1 when there was no contact.
   */
  private nx = 0;
  private ny = 0;
  private bounce(b: Ball, cx: number, cy: number, r: number, e: number, ux = 0, uy = 0, mu = 0.06): number {
    let dx = b.x - cx;
    let dy = b.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return -1;
    let d = Math.sqrt(d2);
    if (d < 1e-6) {
      dx = 0; dy = -1; d = 1;
    }
    const nx = dx / d;
    const ny = dy / d;
    this.nx = nx;
    this.ny = ny;
    b.x = cx + nx * r;
    b.y = cy + ny * r;
    const vn = (b.vx - ux) * nx + (b.vy - uy) * ny;
    if (vn >= 0) return 0;
    // Slow contacts do not bounce, so the ball can roll along walls and rest on a flipper.
    const rest = vn < -70 ? e : 0;
    const jn = -(1 + rest) * vn;
    b.vx += jn * nx;
    b.vy += jn * ny;
    // Friction along the surface, in proportion to how hard the ball pressed on it.
    const tx = -ny;
    const ty = nx;
    const vt = (b.vx - ux) * tx + (b.vy - uy) * ty;
    const drag = Math.min(Math.abs(vt), mu * jn);
    b.vx -= Math.sign(vt) * drag * tx;
    b.vy -= Math.sign(vt) * drag * ty;
    return -vn;
  }

  private seg(b: Ball, ax: number, ay: number, bx: number, by: number, t: number, e: number, mu?: number) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let k = len2 > 0 ? ((b.x - ax) * dx + (b.y - ay) * dy) / len2 : 0;
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const hit = this.bounce(b, ax + dx * k, ay + dy * k, BALL_R + t, e, 0, 0, mu);
    this.k = k;
    return hit;
  }
  private k = 0;

  private thud(hit: number) {
    if (hit > 260) this.emit({ kind: "thud", strength: Math.min(1, hit / 1800) });
  }

  private collide(b: Ball) {
    // Curved walls.
    for (const a of arcs) {
      const dx = b.x - a.cx;
      const dy = b.y - a.cy;
      const d = Math.hypot(dx, dy);
      const gap = d - a.r;
      if (Math.abs(gap) >= BALL_R + a.t || d < 1) continue;
      let ang = Math.atan2(dy, dx);
      if (ang < 0) ang += Math.PI * 2;
      if (ang < a.a0 || ang > a.a1) continue;
      // Nearest point on the arc line.
      this.thud(this.bounce(b, a.cx + (dx / d) * a.r, a.cy + (dy / d) * a.r, BALL_R + a.t, a.e, 0, 0, 0.03));
    }
    for (const w of walls) {
      for (let i = 1; i < w.pts.length; i++) {
        const p = w.pts[i - 1];
        const q = w.pts[i];
        this.thud(this.seg(b, p[0], p[1], q[0], q[1], w.t, w.e));
      }
    }
    for (const p of posts) this.thud(this.bounce(b, p.x, p.y, BALL_R + p.r, p.e));

    // Bumpers throw the ball away, however gently it touched.
    for (let i = 0; i < bumpers.length; i++) {
      const bp = bumpers[i];
      const hit = this.bounce(b, bp.x, bp.y, BALL_R + bp.r, 0.6);
      if (hit < 0) continue;
      const out = b.vx * this.nx + b.vy * this.ny;
      const kick = BUMPER_KICK * (bp.kick ?? 1);
      if (out < kick) {
        b.vx += (kick - out) * this.nx;
        b.vy += (kick - out) * this.ny;
      }
      if (this.bumperFlash[i] < 0.12) {
        this.bumperFlash[i] = 0.2;
        this.bumperHits++;
        this.bonus.bumpers++;
        this.add(500 * (this.bumperLevel + 1));
        this.emit({ kind: "bumper", i, x: bp.x, y: bp.y });
        this.advance("bumper");
      }
    }

    // Slingshots: two plain sides and a face that kicks.
    for (let i = 0; i < slings.length; i++) {
      const s = slings[i];
      this.seg(b, s.a[0], s.a[1], s.c[0], s.c[1], 3, 0.4);
      this.seg(b, s.c[0], s.c[1], s.b[0], s.b[1], 3, 0.4);
      const hit = this.seg(b, s.a[0], s.a[1], s.b[0], s.b[1], 3, 0.5);
      if (hit > 90 && this.k > 0.12 && this.k < 0.88 && this.nx * s.nx + this.ny * s.ny > 0.7) {
        const out = b.vx * s.nx + b.vy * s.ny;
        if (out < SLING_KICK) {
          b.vx += (SLING_KICK - out) * s.nx;
          b.vy += (SLING_KICK - out) * s.ny;
        }
        this.slingFlash[i] = 0.16;
        this.add(110);
        this.emit({ kind: "sling", i });
      }
    }

    // Standing targets.
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const hit = this.seg(b, t.ax, t.ay, t.bx, t.by, 3, 0.55);
      if (hit > 110 && this.nx * t.nx + this.ny * t.ny > 0.5 && this.targetFlash[i] <= 0) {
        this.targetFlash[i] = 0.25;
        this.hitTarget(t.bank as "left" | "right", t.i);
      }
    }
    // Drop targets, while they stand.
    for (let i = 0; i < drops.length; i++) {
      if (this.dropDown[i]) continue;
      const t = drops[i];
      const hit = this.seg(b, t.ax, t.ay, t.bx, t.by, 4, 0.4);
      if (hit > 110 && this.ny > 0.3) this.hitDrop(i);
    }

    // Flippers. A rising flipper carries the ball rather than bouncing it, which is what
    // lets you aim: the further out the ball sits, the earlier it leaves and the more it crosses.
    for (let i = 0; i < 2; i++) {
      const f = this.flippers[i];
      const def = FLIPPERS[i];
      const tx = def.x + Math.cos(f.angle) * def.len;
      const ty = def.y + Math.sin(f.angle) * def.len;
      const dx = tx - def.x;
      const dy = ty - def.y;
      let k = ((b.x - def.x) * dx + (b.y - def.y) * dy) / (def.len * def.len);
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const cx = def.x + dx * k;
      const cy = def.y + dy * k;
      const r = def.r0 + (def.r1 - def.r0) * k;
      // Speed of the flipper surface at the point of contact.
      const ux = -f.w * (cy - def.y);
      const uy = f.w * (cx - def.x);
      const rising = f.on && f.w !== 0;
      const hit = this.bounce(b, cx, cy, BALL_R + r, rising ? 0.08 : 0.32, ux, uy, 0.1);
      if (hit > 0 && !rising) this.thud(hit);
    }

    // One-way gates across the arch: free in the direction (dx, dy), a wall the other way.
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      const mxp = (g.ax + g.bx) / 2;
      const myp = (g.ay + g.by) / 2;
      const d = (b.x - mxp) * g.dx + (b.y - myp) * g.dy;
      const lat = Math.abs(-(b.x - mxp) * g.dy + (b.y - myp) * g.dx);
      const was = b.gateSide[i];
      b.gateSide[i] = d;
      if (lat > 22 || was === 0) continue;
      if (was > 0 && d < BALL_R) {
        const vn = b.vx * g.dx + b.vy * g.dy;
        b.x += (BALL_R - d) * g.dx;
        b.y += (BALL_R - d) * g.dy;
        b.gateSide[i] = BALL_R;
        if (vn < 0) {
          b.vx -= GATE_BOUNCE[i] * vn * g.dx;
          b.vy -= GATE_BOUNCE[i] * vn * g.dy;
          if (vn < -200) {
            this.gateSwing[i] = 1;
            this.emit({ kind: "gate" });
          }
        }
      } else if (was < 0 && d >= 0) {
        this.gateSwing[i] = 1;
        this.emit({ kind: "gate" });
        this.throughGate(b, i);
      }
    }
  }

  private rideWire(b: Ball, h: number) {
    const w = b.wire!;
    const [, , , slope] = wireAt(w, b.s);
    b.sv += (-WIRE_G * slope - 0.55 * b.sv) * h;
    if (b.s > w.top && b.sv < 140) b.sv = 140; // the wire runs downhill from the top
    b.s += b.sv * h;
    if (!b.scored && b.s > w.top) {
      b.scored = true;
      this.rampMade();
    }
    if (b.s <= 0) {
      // Not enough speed: rolls back out of the mouth.
      b.mode = "free";
      b.wire = null;
      b.x = w.pts[0][0];
      b.y = w.pts[0][1] + 2;
      b.z = 0;
      b.vx = 0;
      b.vy = Math.max(120, -b.sv);
      this.emit({ kind: "rampFail" });
      return;
    }
    if (b.s >= w.len) {
      const end = w.pts[w.pts.length - 1];
      b.mode = "free";
      b.wire = null;
      b.x = end[0];
      b.y = end[1];
      b.z = 0;
      b.vx = 0;
      b.vy = Math.min(380, Math.max(200, b.sv));
      return;
    }
    const [x, y, z] = wireAt(w, b.s);
    b.x = x;
    b.y = y;
    b.z = z;
  }

  // ---------- switches ----------

  private switches(b: Ball, px: number, py: number) {
    for (const r of rollovers) {
      const inside = (b.x - r.x) ** 2 + (b.y - r.y) ** 2 < r.r * r.r;
      if (inside && !b.over.has(r.id)) {
        b.over.add(r.id);
        this.rollover(r.id);
      } else if (!inside) b.over.delete(r.id);
    }

    // Orbit spinner.
    if (b.x < 62 && (py - SPINNER.y) * (b.y - SPINNER.y) <= 0 && py !== b.y) {
      this.spinner.w = Math.max(-60, Math.min(60, -b.vy / 26));
      if (b.vy < 0) b.orbitT = 2.5;
    }

    // Ramp mouth.
    if (b.vy < 0 && b.y < RAMP_MOUTH.y && py >= RAMP_MOUTH.y && b.x > RAMP_MOUTH.x0 && b.x < RAMP_MOUTH.x1) {
      b.mode = "wire";
      b.wire = RAMP_WIRE;
      b.s = 0;
      b.sv = Math.hypot(b.vx, b.vy);
      b.scored = false;
      this.emit({ kind: "rampEnter" });
      return;
    }

    // Dock.
    if ((b.x - DOCK.x) ** 2 + (b.y - DOCK.y) ** 2 < 12 * 12 && b.mode === "free") {
      b.mode = "dock";
      b.x = DOCK.x;
      b.y = DOCK.y;
      b.vx = b.vy = 0;
      b.t = 1.1;
      this.docked(b);
      return;
    }

    // Outlane kickers.
    for (let i = 0; i < 2; i++) {
      const k = KICKBACKS[i];
      const inLane = i === 0 ? b.x < k.lane : b.x > k.lane && b.x < 495;
      if (inLane && b.y > k.y && py <= k.y && b.y < k.y + 30) {
        if (this.kickLit[i] && !this.tilted) {
          this.kickLit[i] = false;
          b.mode = "kick";
          b.side = i;
          b.t = 0.22;
          b.x = k.x;
          b.y = k.y;
          b.vx = b.vy = 0;
          this.say("Kickback!", 2);
          return;
        }
      }
    }
  }

  private throughGate(b: Ball, i: number) {
    if (i === 1) {
      // Out of the shooter lane: the ball is in play.
      if (!b.launched) {
        b.launched = true;
        if (!this.saveGiven && !this.multiball) {
          this.saveGiven = true;
          this.saveT = 12;
        }
        // In multiball the docked ball is let go as soon as the new one is away.
      }
    } else if (b.orbitT > 0) {
      b.orbitT = 0;
      this.bonus.orbits++;
      this.add(4000);
      this.say("Orbit! 4,000");
      this.emit({ kind: "orbit" });
      this.advance("orbit");
    }
  }

  private rollover(id: string) {
    if (id.startsWith("top")) {
      const i = Number(id[3]);
      this.add(1000);
      this.bonus.lanes++;
      this.emit({ kind: "lane", i });
      if (this.skillLane >= 0) {
        if (i === this.skillLane) {
          this.add(20000);
          this.say("Skill shot! 20,000");
          this.emit({ kind: "skill" });
        }
        this.skillLane = -1;
      }
      this.advance("lanes");
      if (!this.lanesLit[i]) {
        this.lanesLit[i] = true;
        if (this.lanesLit.every(Boolean)) {
          this.lanesLit = [false, false, false, false];
          this.multiplier = Math.min(5, this.multiplier + 1);
          this.bumperLevel = Math.min(2, this.bumperLevel + 1);
          this.add(5000);
          this.say(`STAR lanes complete. Bonus ${this.multiplier}X, bumpers upgraded`);
          this.emit({ kind: "lanesDone" });
        }
      }
      return;
    }
    this.skillLane = -1;
    if (id === "inL" || id === "inR") {
      this.add(500);
      this.emit({ kind: "inlane" });
    } else {
      this.add(2000);
      this.emit({ kind: "outlane" });
    }
  }

  private hitTarget(bank: "left" | "right", i: number) {
    this.add(750);
    this.emit({ kind: "target", i });
    this.advance("target");
    const lit = this.bankLit[bank];
    lit[i] = true;
    if (lit.every(Boolean)) {
      this.bankLit[bank] = [false, false, false];
      const side = bank === "left" ? 0 : 1;
      this.kickLit[side] = true;
      this.add(5000);
      this.say(`${bank === "left" ? "Left" : "Right"} targets complete. Kickback relit`);
      this.emit({ kind: "bankDone" });
    }
  }

  private hitDrop(i: number) {
    this.dropDown[i] = true;
    this.add(1000);
    this.emit({ kind: "drop", i });
    this.advance("drop");
    if (!this.mission) {
      this.selected = i;
      const def = MISSION_TIERS[this.tier][i];
      this.say(`${def.name} selected. Shoot the ramp or the dock to accept`, 5);
      this.emit({ kind: "missionSelect" });
    }
    if (this.dropDown.every(Boolean)) {
      this.add(7500);
      this.dropReset = 1.2;
      this.emit({ kind: "dropsDone" });
      if (!this.multiball && !this.multiLit) {
        this.multiLit = true;
        if (this.mission) this.say("Multiball is lit at the dock", 4);
      }
    }
  }

  private accept() {
    if (this.mission || this.selected === null) return false;
    const def = MISSION_TIERS[this.tier][this.selected];
    this.mission = { def, slot: this.selected, got: 0, left: MISSION_TIME, tour: 0 };
    this.dropDown = [false, false, false];
    this.dropReset = 0;
    this.say(`Mission accepted: ${def.name}`, 4);
    this.emit({ kind: "missionStart" });
    return true;
  }

  /** Count a shot towards the running mission. */
  private advance(what: Goal) {
    const m = this.mission;
    if (!m) return;
    if (m.def.goal === "tour") {
      const bit = what === "ramp" ? 1 : what === "orbit" ? 2 : what === "dock" ? 4 : 0;
      if (!bit || m.tour & bit) return;
      m.tour |= bit;
      m.got++;
    } else if (m.def.goal === what) m.got++;
    else return;
    if (m.got < m.def.need) {
      if (what !== "spin" && what !== "bumper") this.emit({ kind: "missionStep" });
      return;
    }
    // Done.
    const award = 50000 * (this.tier + 1);
    this.add(award);
    this.missionsDone++;
    this.progress += m.def.lights;
    this.mission = null;
    this.selected = null;
    this.emit({ kind: "missionDone" });
    if (this.progress >= RING.n && this.rank < RANKS.length - 1) {
      this.progress -= RING.n;
      this.rank++;
      this.add(100000);
      this.kickLit = [true, true];
      if (this.rank % 2 === 0) {
        this.extraLit = true;
        this.emit({ kind: "extraLit" });
      }
      this.say(`Promoted to ${RANKS[this.rank]}! 100,000`, 5);
      this.emit({ kind: "rankUp" });
    } else {
      this.progress = Math.min(this.progress, RING.n);
      this.say(`${m.def.name} complete! ${award.toLocaleString("en-US")}`, 5);
    }
  }

  private rampMade() {
    this.bonus.ramps++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 0;
    this.comboT = 9;
    const points = 5000 + 2500 * Math.min(this.combo, 6);
    this.add(points);
    this.emit({ kind: "ramp", combo: this.combo });
    if (this.multiball) {
      this.add(25000);
      this.say("Jackpot! 25,000");
      this.emit({ kind: "jackpot" });
      this.advance("ramp");
      return;
    }
    this.advance("ramp");
    if (!this.accept() && this.messageT <= 0.5) {
      this.say(this.combo > 0 ? `Ramp combo ${this.combo + 1}X! ${points.toLocaleString("en-US")}` : "Ramp! 5,000");
    }
  }

  private docked(b: Ball) {
    this.add(3000);
    this.emit({ kind: "dockIn" });
    this.advance("dock");
    const accepted = this.accept();
    if (this.extraLit) {
      this.extraLit = false;
      this.extraBalls++;
      this.say("Extra ball!", 4);
      this.emit({ kind: "extraBall" });
      b.t = 1.8;
    }
    if (this.multiLit && !this.multiball) {
      this.multiLit = false;
      this.multiball = true;
      this.saveT = Math.max(this.saveT, 10);
      this.say("Multiball! Ramps score jackpots", 5);
      this.emit({ kind: "multiball" });
      this.serve(true);
    } else if (!accepted && this.messageT <= 0.5) this.say("Docked. 3,000");
  }

  /** In multiball the dock keeps its ball until the new one is on the table. */
  private dockHolds() {
    return this.balls.some((b) => b.mode === "serve" || b.mode === "plunger" || (b.mode === "free" && !b.launched));
  }

  private drained() {
    const left = this.balls.length;
    if (left > 0) {
      if (left === 1 && this.multiball) {
        this.multiball = false;
        this.say("Multiball over");
      }
      return;
    }
    this.multiball = false;
    if (this.saveT > 0 && !this.tilted) {
      this.saveT = 0;
      this.say("Ball saved", 3);
      this.emit({ kind: "save" });
      this.serve(true);
      return;
    }
    this.emit({ kind: "drain" });
    for (const f of this.flippers) f.w = 0;
    this.pulling = false;
    this.pull = 0;
    // Count up the bonus, then serve the next ball.
    const bo = this.bonus;
    const base = bo.bumpers * 100 + bo.ramps * 1500 + bo.orbits * 1500 + bo.lanes * 250 + this.missionsDone * 5000 + this.rank * 5000;
    this.bonusTotal = this.tilted ? 0 : base * this.multiplier;
    this.bonusLines = this.tilted
      ? ["Tilt: no bonus"]
      : [`Bonus ${base.toLocaleString("en-US")}`, `Bonus ${base.toLocaleString("en-US")} x ${this.multiplier}`, `Bonus total ${this.bonusTotal.toLocaleString("en-US")}`];
    this.phase = "bonus";
    this.bonusStep = 0;
    this.bonusT = 0.9;
  }

  private countBonus(dt: number) {
    this.bonusT -= dt;
    if (this.bonusT > 0) return;
    if (this.bonusStep < this.bonusLines.length) {
      this.say(this.bonusLines[this.bonusStep], 3);
      this.bonusStep++;
      this.bonusT = 0.85;
      if (this.bonusStep === this.bonusLines.length) {
        this.score += this.bonusTotal;
        this.emit({ kind: "bonusTotal" });
      } else this.emit({ kind: "bonusTick" });
      return;
    }
    this.multiplier = 1;
    if (this.extraBalls > 0) {
      this.extraBalls--;
      this.say("Shoot again", 3);
    } else this.ballNo++;
    if (this.ballNo > BALLS_PER_GAME) {
      this.phase = "over";
      this.say("Game over", 60);
      this.emit({ kind: "gameOver" });
      return;
    }
    this.phase = "play";
    this.saveT = 0;
    this.newBall(0.5);
  }

  // ---------- what the panel shows ----------

  /** The line for the message box: the latest news, or what to do next. */
  get messageText() {
    if (this.messageT > 0 || this.phase !== "play") return this.message;
    if (this.onPlunger) return `Ball ${this.ballNo}. Hold Space, let go to launch`;
    if (this.multiball) return "Multiball! Ramps score jackpots";
    if (this.extraLit) return "Extra ball is lit at the dock";
    if (this.multiLit) return "Multiball is lit at the dock";
    return `Rank: ${RANKS[this.rank]}`;
  }

  /** The lines for the mission box. */
  get missionText(): { title: string; detail: string; time: number | null } {
    if (this.phase === "attract") return { title: "Missions", detail: "Complete missions to climb nine ranks", time: null };
    if (this.phase === "over") return { title: "Final rank", detail: RANKS[this.rank], time: null };
    const m = this.mission;
    if (m) {
      const count = m.def.goal === "tour" ? `${m.got} of 3` : `${m.got} of ${m.def.need}`;
      return { title: m.def.name, detail: `${m.def.todo}: ${count}`, time: Math.max(0, Math.ceil(m.left)) };
    }
    if (this.selected !== null) {
      return { title: MISSION_TIERS[this.tier][this.selected].name, detail: "Shoot the ramp or the dock to accept", time: null };
    }
    return { title: "No mission", detail: "Hit a mission target to choose a mission", time: null };
  }

  // ---------- lamps ----------

  private lights() {
    const L = this.lamp;
    const t = this.time;
    const blink = (hz: number, phase = 0) => (Math.sin((t * hz + phase) * Math.PI * 2) > 0 ? 1 : 0.12);
    if (this.phase === "attract" || this.phase === "over") {
      // Attract mode: a slow wave rolls up the table.
      for (const l of lamps) L[l.id] = Math.sin(t * 3 - l.y / 90 + l.x / 300) > 0.3 ? 1 : 0.1;
      return;
    }
    for (let i = 0; i < 4; i++) {
      L[`top${i}`] = this.skillLane === i ? blink(5) : this.lanesLit[i] ? 1 : 0.1;
    }
    for (let i = 0; i < RING.n; i++) L[`prog${i}`] = i < this.progress ? 1 : 0.1;
    const m = this.mission;
    for (let i = 0; i < 3; i++) {
      L[`mis${i}`] = m ? (m.slot === i ? 1 : 0.1) : this.selected === i ? blink(3) : 0.1;
      L[`drop${i}`] = m ? 0.1 : this.dropDown[i] ? 0.1 : this.selected === null ? blink(2, i / 3) : 0.5;
      L[`left${i}`] = this.bankLit.left[i] ? 1 : 0.1;
      L[`right${i}`] = this.bankLit.right[i] ? 1 : 0.1;
    }
    const waiting = !m && this.selected !== null;
    const wants = (g: Goal, bit: number) => !!m && (m.def.goal === g || (m.def.goal === "tour" && !(m.tour & bit)));
    L.ramp = waiting || wants("ramp", 1) || this.multiball ? blink(4) : this.comboT > 0 ? 1 : 0.1;
    L.orbit = wants("orbit", 2) || wants("spin", 0) ? blink(4) : 0.1;
    L.dock = waiting || wants("dock", 4) || this.extraLit || this.multiLit ? blink(4, 0.5) : 0.1;
    for (let i = 0; i < 3; i++) {
      const chase = Math.floor(t * 8) % 3 === i ? 1 : 0.25;
      L[`orb${i}`] = L.orbit > 0.1 || Math.abs(this.spinner.w) > 1 ? chase : 0.1;
      L[`dk${i}`] = L.dock > 0.1 || this.balls.some((b) => b.mode === "dock") ? chase : 0.1;
      L[`rc${i}`] = this.comboT > 0 && this.combo >= i ? 1 : L.ramp > 0.1 && L.ramp < 1 ? chase : 0.1;
    }
    L.extra = this.extraLit ? blink(3) : this.extraBalls > 0 ? 1 : 0.1;
    L.multi = this.multiLit ? blink(3, 0.5) : this.multiball ? 1 : 0.1;
    L.kickL = this.kickLit[0] ? 1 : 0.1;
    L.kickR = this.kickLit[1] ? 1 : 0.1;
    L.inL = L.inR = 0.1;
    for (let k = 2; k <= 5; k++) L[`x${k}`] = this.multiplier >= k ? 1 : 0.1;
    L.save = this.saveT > 0 ? (this.saveT < 3 ? blink(6) : blink(2)) : this.extraBalls > 0 ? 1 : 0.1;
  }
}

/** Geometry the test tools want without reaching into the table file again. */
export const _debug = { ARCH };
