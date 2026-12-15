import {
  BALL_R, BELLS, DROPS, DROP_ANGLE, dropSeg, FLIPPERS, FLIPPER_LEN, GATE, LANES, LANE_REST_Y, LANE_X, POSTS, RAMP, RAMP_WALLS, SAUCER, SLINGS, WALLS,
  type Seg, type Vec,
} from "./table";

/** Things that happened this step, for sound and effects. */
export type GameEvent =
  | { kind: "flip"; side: number }
  | { kind: "bell"; i: number; x: number; y: number }
  | { kind: "sling"; i: number }
  | { kind: "thud"; strength: number }
  | { kind: "lane"; i: number }
  | { kind: "lanesDone" }
  | { kind: "drop"; i: number }
  | { kind: "bank" }
  | { kind: "saucer"; jackpot: boolean }
  | { kind: "launch" }
  | { kind: "save" }
  | { kind: "drain" }
  | { kind: "hour" }
  | { kind: "multiball" }
  | { kind: "gameOver" }
  | { kind: "mission"; started: boolean }
  | { kind: "extraBall" }
  | { kind: "orbit" }
  | { kind: "ramp"; made: boolean }
  | { kind: "rampEnter" }
  | { kind: "start" }
  | { kind: "serve" }
  | { kind: "loaded" }
  | { kind: "pull" }
  | { kind: "tick" }
  | { kind: "bonusTotal" }
  | { kind: "skill" }
  | { kind: "select"; i: number }
  | { kind: "missionFail" }
  | { kind: "chapelLevel"; level: number }
  | { kind: "nudge"; dir: number }
  | { kind: "tiltWarn" }
  | { kind: "tilt" };

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Waiting on the plunger. */
  onPlunger: boolean;
  /** Seconds left in the chapel saucer, or 0. */
  held: number;
  /** Ignores the saucer until this many seconds pass, so it can leave. */
  saucerCooldown: number;
  /** Seconds since launch, so the plunger shot doesn't count as an orbit. */
  age: number;
  /** Height above the playfield: only above zero on the ramp. */
  z: number;
  /** Seconds left rolling out of the trough into the plunger lane, or 0. */
  loading: number;
  /** On the ramp: distance along its track and speed along it (negative rolls back). */
  ramp: { s: number; v: number } | null;
};

/** The ramp track with the running length at each point. */
const TRACK = (() => {
  const pts = RAMP.path.map(([x, y, h]) => ({ x, y, h, s: 0 }));
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    b.s = a.s + Math.hypot(b.x - a.x, b.y - a.y, b.h - a.h);
  }
  return pts;
})();
const TRACK_LEN = TRACK[TRACK.length - 1].s;

/** Where along the ramp a distance falls: position, height and the direction of travel. */
export function trackAt(s: number) {
  let i = 1;
  while (i < TRACK.length - 1 && TRACK[i].s < s) i++;
  const a = TRACK[i - 1];
  const b = TRACK[i];
  const len = b.s - a.s;
  const t = Math.max(0, Math.min(1, (s - a.s) / len));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    h: a.h + (b.h - a.h) * t,
    dx: (b.x - a.x) / len,
    dy: (b.y - a.y) / len,
    dh: (b.h - a.h) / len,
  };
}

export type Flipper = { x: number; y: number; side: 1 | -1; angle: number; omega: number; up: boolean };

export const FLIP_REST = 0.52;
export const FLIP_UP = -0.48;
const FLIP_SPEED_UP = 34;
const FLIP_SPEED_DOWN = 18;
/** Gravity along a playfield tilted about 6.5 degrees, in table units (about a millimetre each). */
const GRAVITY = 1100;
const MAX_SPEED = 2600;
const SUBSTEPS = 4;
/** Climbing the ramp works against real gravity, not just the table's slope. */
const RAMP_GRAVITY = 5200;
/** Rolling and wire friction on the ramp, per second. */
const RAMP_DRAG = 0.35;
export const BALLS_PER_GAME = 3;
const BALL_SAVE = 7;
/** Seconds for a served ball to roll from the trough onto the plunger. */
const SERVE_TIME = 0.9;
/** How fast a slingshot fires the ball off its face, near the top speed. */
const SLING_KICK = 1500;

export type Phase = "ready" | "play" | "over";

export type MissionKind = "bells" | "lanes" | "gargoyles" | "ramps" | "orbits" | "chapel";
export type Mission = { name: string; kind: MissionKind; goal: number; reward: number; time: number; hint: string };

/**
 * Tasks of the belfry, three to a tier. A gargoyle target picks one of the three, the chapel
 * accepts it, and a candle burns down while you work on it. Each task done raises your rank,
 * and every third rank opens the next tier.
 */
export const MISSION_TIERS: Mission[][] = [
  [
    { name: "Bumper Practice", kind: "bells", goal: 8, reward: 10_000, time: 45, hint: "Hit the pop bumpers" },
    { name: "Lane Run", kind: "lanes", goal: 3, reward: 10_000, time: 50, hint: "Roll through the top lanes" },
    { name: "Ramp Training", kind: "ramps", goal: 2, reward: 10_000, time: 50, hint: "Shoot the left ramp" },
  ],
  [
    { name: "Orbit Loop", kind: "orbits", goal: 2, reward: 25_000, time: 50, hint: "Loop the ball over the top" },
    { name: "Target Sweep", kind: "gargoyles", goal: 3, reward: 25_000, time: 45, hint: "Knock down the drop targets" },
    { name: "Bumper Frenzy", kind: "bells", goal: 16, reward: 25_000, time: 50, hint: "Hit the pop bumpers" },
  ],
  [
    { name: "Lane Marathon", kind: "lanes", goal: 6, reward: 50_000, time: 60, hint: "Roll through the top lanes" },
    { name: "Ramp Master", kind: "ramps", goal: 5, reward: 50_000, time: 60, hint: "Shoot the left ramp" },
    { name: "Saucer Hunt", kind: "chapel", goal: 3, reward: 50_000, time: 60, hint: "Shoot the saucer" },
  ],
];

export const RANKS = [
  "Rookie", "Apprentice", "Regular", "Skilled", "Expert", "Veteran", "Ace", "Master", "Legend",
];

/** Seconds a mission's candle gains when all four top lanes are lit. */
const CANDLE_BONUS = 15;
/** The chapel climbs a level only if you shoot it again within this many seconds. */
const CHAPEL_WINDOW = 15;
const CHAPEL_AWARDS = [5_000, 10_000, 25_000, 50_000];
const SKILL_SHOT = 25_000;

export class Engine {
  phase: Phase = "ready";
  balls: Ball[] = [];
  flippers: Flipper[] = FLIPPERS.map((f) => ({ ...f, angle: FLIP_REST, omega: 0, up: false }));
  score = 0;
  ballNo = 1;
  mult = 1;
  lanes = [false, false, false, false];
  drops = [false, false, false];
  jackpotLit = false;
  bellsRung = 0;
  rampsMade = 0;
  ballRamps = 0;
  ballOrbits = 0;
  /** The end-of-ball bonus count: it ticks up, then the multiplier applies, then play goes on. */
  tally: { base: number; mult: number; shown: number; t: number; tickT: number; paid: boolean } | null = null;
  ballBells = 0;
  ballSave = 0;
  /** How far the plunger is pulled, 0 to 1; pulling while true. */
  plunge = 0;
  pulling = false;
  /** Flash timers for lights, in seconds. */
  bellFlash = [0, 0, 0];
  slingFlash = [0, 0];
  saucerFlash = 0;
  /** Short message shown on the table, with seconds left. */
  message: { text: string; t: number } | null = null;
  /** The latest message for the side panel; it stays until the next one. */
  lastMessage = "Press Start";
  /** The running mission, with its candle (seconds left). */
  mission: { tier: number; i: number; progress: number; t: number } | null = null;
  /** The mission picked at the gargoyles, waiting for the chapel to accept it. */
  selected: number | null = null;
  /** Missions completed this game, by tier and slot. */
  missionsDone = MISSION_TIERS.map((t) => t.map(() => 0));
  rank = 0;
  extraBallLit = false;
  extraBalls = 0;
  /** The top lane that pays the skill shot on this launch, or -1. */
  skillLane = -1;
  /** True from launch until the ball first reaches the top lanes. */
  skillLive = false;
  /** Chapel level (0 to 4) and seconds left to shoot it again. */
  chapelLevel = 0;
  chapelT = 0;
  /** Nudge heat: past 2 you get a warning, past 3 the table tilts. */
  tiltMeter = 0;
  tilted = false;
  events: GameEvent[] = [];
  private dropResetT = 0;
  private time = 0;
  private skillT = 0;
  private saveGiven = false;
  private chapelExtraGiven = false;

  /** The tier of missions on offer: a new one opens every third rank. */
  get tier() {
    return Math.min(MISSION_TIERS.length - 1, Math.floor(this.rank / 3));
  }

  start() {
    this.phase = "play";
    this.score = 0;
    this.ballNo = 1;
    this.bellsRung = 0;
    this.mission = null;
    this.selected = null;
    this.missionsDone = MISSION_TIERS.map((t) => t.map(() => 0));
    this.rank = 0;
    this.extraBallLit = false;
    this.extraBalls = 0;
    this.tally = null;
    this.events.push({ kind: "start" });
    this.resetForBall();
    this.say("Ball 1. Pull back and launch", 2.5);
  }

  private resetForBall() {
    this.mult = 1;
    this.lanes = [false, false, false, false];
    this.drops = [false, false, false];
    this.jackpotLit = false;
    this.ballBells = 0;
    this.ballSave = 0;
    this.saveGiven = false;
    this.chapelExtraGiven = false;
    this.chapelLevel = 0;
    this.chapelT = 0;
    this.tiltMeter = 0;
    this.tilted = false;
    this.skillLive = false;
    this.skillLane = 0;
    for (const f of this.flippers) f.up = false;
    this.balls = [this.newLaneBall(true)];
    this.ballRamps = 0;
    this.ballOrbits = 0;
  }

  /** A ball for the plunger lane: served from the trough (rolling in), or straight onto the plunger. */
  private newLaneBall(serve = false): Ball {
    if (serve) this.events.push({ kind: "serve" });
    return {
      x: serve ? LANE_X - 45 : LANE_X, y: LANE_REST_Y + (serve ? 22 : 0), vx: 0, vy: 0, onPlunger: !serve, held: 0, saucerCooldown: 0,
      age: 0, z: 0, ramp: null, loading: serve ? SERVE_TIME : 0,
    };
  }

  /** A ball rolling out of the trough under the apron and into the plunger lane. */
  private loadBall(b: Ball, h: number) {
    b.loading = Math.max(0, b.loading - h);
    const t = b.loading / SERVE_TIME;
    const ease = t * t;
    b.x = LANE_X - 45 * ease;
    b.y = LANE_REST_Y + 22 * ease;
    if (b.loading === 0) {
      b.onPlunger = true;
      b.x = LANE_X;
      b.y = LANE_REST_Y;
      this.events.push({ kind: "loaded" });
    }
  }

  private say(text: string, t = 1.8) {
    this.message = { text, t };
    this.lastMessage = text;
  }

  private add(points: number) {
    if (this.tilted) return;
    this.score += points * this.mult;
  }

  /** The mission line for the side panel. */
  get missionText() {
    if (this.phase !== "play") return "Press Start to play";
    if (this.tilted) return "Tilt. Wait for the next ball";
    if (this.mission) {
      const m = MISSION_TIERS[this.mission.tier][this.mission.i];
      return `${m.name}: ${m.hint} ${this.mission.progress} of ${m.goal}. Time ${Math.ceil(this.mission.t)} s`;
    }
    if (this.selected !== null) return `${MISSION_TIERS[this.tier][this.selected].name} picked. Shoot the saucer to accept`;
    return "Hit a drop target to pick a mission";
  }

  private progress(kind: MissionKind, n = 1) {
    const active = this.mission;
    if (!active || this.tilted) return;
    const m = MISSION_TIERS[active.tier][active.i];
    if (m.kind !== kind) return;
    active.progress = Math.min(m.goal, active.progress + n);
    if (active.progress < m.goal) return;
    this.score += m.reward;
    this.missionsDone[active.tier][active.i]++;
    this.mission = null;
    const before = this.tier;
    this.rank = Math.min(RANKS.length - 1, this.rank + 1);
    this.events.push({ kind: "mission", started: false });
    if (this.rank % 2 === 0) {
      // Every second rank lights an extra ball at the chapel.
      this.extraBallLit = true;
      this.say(`${m.name} complete. Promoted to ${RANKS[this.rank]}. Extra ball at the saucer`, 3.2);
    } else if (this.tier > before) {
      this.say(`${m.name} complete. Promoted to ${RANKS[this.rank]}. New missions open`, 3.2);
    } else this.say(`${m.name} complete. +${m.reward.toLocaleString("en-US")}. Promoted to ${RANKS[this.rank]}`, 3.2);
  }

  /** Bump the cabinet: left (-1), right (1) or up (0). Too many in a row tilts the table. */
  nudge(dir: -1 | 0 | 1) {
    if (this.phase !== "play" || this.tilted) return;
    for (const b of this.balls) {
      if (b.onPlunger || b.held > 0) continue;
      b.vx += dir * 160;
      b.vy -= dir === 0 ? 260 : 90;
    }
    this.events.push({ kind: "nudge", dir });
    this.tiltMeter += 1;
    if (this.tiltMeter > 3) {
      this.tilted = true;
      for (const f of this.flippers) f.up = false;
      this.mission = null;
      this.say("Tilt! Ball lost", 3);
      this.events.push({ kind: "tilt" });
    } else if (this.tiltMeter > 2) {
      this.say("Steady! One more and it tilts", 1.6);
      this.events.push({ kind: "tiltWarn" });
    }
  }

  setFlipper(side: 0 | 1, up: boolean) {
    const f = this.flippers[side];
    if (this.tilted) up = false;
    if (f.up === up) return;
    f.up = up;
    if (up && this.phase === "play") {
      this.events.push({ kind: "flip", side });
      // Lane change: the flippers move the lit lanes along.
      if (side === 0) this.lanes = [...this.lanes.slice(1), this.lanes[0]];
      else this.lanes = [this.lanes[3], ...this.lanes.slice(0, 3)];
    }
  }

  setPlunger(pulling: boolean) {
    if (this.phase !== "play") return;
    if (pulling) {
      if (!this.pulling) this.events.push({ kind: "pull" });
      this.pulling = true;
      return;
    }
    if (!this.pulling) return;
    this.pulling = false;
    const ball = this.balls.find((b) => b.onPlunger);
    if (ball) this.launch(ball, this.plunge);
    this.plunge = 0;
  }

  get ballWaiting() {
    return this.balls.some((b) => b.onPlunger);
  }

  private launch(ball: Ball, power: number) {
    ball.onPlunger = false;
    ball.vy = -(1500 + 800 * power);
    ball.vx = 0;
    // One ball save per ball, from its first launch.
    if (!this.saveGiven) {
      this.saveGiven = true;
      this.ballSave = BALL_SAVE;
    }
    if (this.balls.length === 1 && ball.age === 0) this.skillLive = true;
    if (this.balls.length === 1 && !this.tilted) this.say(`Ball ${this.ballNo} in play`, 1.2);
    this.events.push({ kind: "launch" });
  }

  step(h: number) {
    this.time += h;
    if (this.message) {
      this.message.t -= h;
      if (this.message.t <= 0) this.message = null;
    }
    for (let i = 0; i < 3; i++) this.bellFlash[i] = Math.max(0, this.bellFlash[i] - h);
    for (let i = 0; i < 2; i++) this.slingFlash[i] = Math.max(0, this.slingFlash[i] - h);
    this.saucerFlash = Math.max(0, this.saucerFlash - h);
    if (this.phase !== "play") {
      for (const f of this.flippers) this.moveFlipper(f, h);
      return;
    }
    if (this.pulling) this.plunge = Math.min(1, this.plunge + h * 1.1);
    this.tiltMeter = Math.max(0, this.tiltMeter - h * 0.5);
    // While the ball waits, the skill-shot candle hops from lane to lane.
    if (this.ballWaiting && this.balls.length === 1) {
      this.skillT += h;
      if (this.skillT > 0.45) {
        this.skillT = 0;
        this.skillLane = (this.skillLane + 1) % LANES.length;
      }
    }
    if (this.chapelT > 0) {
      this.chapelT -= h;
      if (this.chapelT <= 0) this.chapelLevel = 0;
    }
    if (this.mission && !this.ballWaiting && !this.tilted) {
      this.mission.t -= h;
      if (this.mission.t <= 0) {
        const m = MISSION_TIERS[this.mission.tier][this.mission.i];
        this.mission = null;
        this.say(`Time is up. ${m.name} failed`, 2.6);
        this.events.push({ kind: "missionFail" });
      }
    }
    if (this.ballSave > 0 && !this.ballWaiting) this.ballSave = Math.max(0, this.ballSave - h);
    if (this.dropResetT > 0) {
      this.dropResetT -= h;
      if (this.dropResetT <= 0) this.drops = [false, false, false];
    }

    if (this.tally) {
      for (const f of this.flippers) this.moveFlipper(f, h);
      this.stepTally(h);
      return;
    }
    const sh = h / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      for (const f of this.flippers) this.moveFlipper(f, sh);
      for (const ball of this.balls) this.moveBall(ball, sh);
      this.ballPairs();
    }
    this.checkDrains();
  }

  private moveFlipper(f: Flipper, h: number) {
    const target = f.up ? FLIP_UP : FLIP_REST;
    const speed = f.up ? FLIP_SPEED_UP : FLIP_SPEED_DOWN;
    const prev = f.angle;
    if (f.angle < target) f.angle = Math.min(target, f.angle + speed * h);
    else if (f.angle > target) f.angle = Math.max(target, f.angle - speed * h);
    f.omega = (f.angle - prev) / h;
  }

  private moveBall(b: Ball, h: number) {
    if (b.loading > 0) {
      this.loadBall(b, h);
      return;
    }
    if (b.onPlunger) {
      b.x = LANE_X;
      b.y = LANE_REST_Y + this.plunge * 26;
      b.vx = b.vy = 0;
      return;
    }
    if (b.ramp) {
      this.rideRamp(b, h);
      return;
    }
    if (b.held > 0) {
      b.held -= h;
      b.x = SAUCER.x;
      b.y = SAUCER.y;
      b.vx = b.vy = 0;
      if (b.held <= 0) {
        // Kick out toward the upper left of the table.
        b.vx = -620 - Math.random() * 120;
        b.vy = -760 - Math.random() * 160;
        b.saucerCooldown = 0.6;
      }
      return;
    }
    b.saucerCooldown = Math.max(0, b.saucerCooldown - h);
    b.age += h;
    b.vy += GRAVITY * h;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) {
      b.vx *= MAX_SPEED / speed;
      b.vy *= MAX_SPEED / speed;
    }
    const px = b.x;
    const py = b.y;
    b.x += b.vx * h;
    b.y += b.vy * h;

    // A weak launch rolls back down the lane and settles on the plunger again.
    if (b.x > 520 && b.y >= LANE_REST_Y && b.vy > 0) {
      b.onPlunger = true;
      b.x = LANE_X;
      b.y = LANE_REST_Y;
      b.vx = b.vy = 0;
      return;
    }

    for (const s of WALLS) this.collideSeg(b, s, 0);
    for (const s of RAMP_WALLS) this.collideSeg(b, s, 0);
    // The ramp mouth: a ball going up through it fast enough rides up the ramp.
    const m = RAMP.mouth;
    if (py >= m.y && b.y < m.y && b.x > m.x1 && b.x < m.x2 && b.vy < -500) {
      b.ramp = { s: 0, v: -b.vy };
      this.events.push({ kind: "rampEnter" });
      b.vx = b.vy = 0;
      return;
    }
    this.collideSeg(b, GATE, 0);
    SLINGS.forEach((s, i) => {
      if (this.collideSeg(b, s, 0) > 25 && !this.tilted) {
        // Any touch on the rubber fires the kicker: the ball leaves along the face normal, fast.
        const n = segNormalToward(s, b);
        const along = b.vx * n.y - b.vy * n.x;
        const out = SLING_KICK;
        b.vx = n.x * out + n.y * along * 0.5;
        b.vy = n.y * out - n.x * along * 0.5;
        this.slingFlash[i] = 0.15;
        this.add(10);
        this.events.push({ kind: "sling", i });

      }
    });
    for (const p of POSTS) this.collideCircle(b, p.x, p.y, p.r, 0.65); // rubber-ringed posts are lively
    BELLS.forEach((bell, i) => {
      if (this.collideCircle(b, bell.x, bell.y, bell.r, 0.2) > 0 && !this.tilted) {
        const dx = b.x - bell.x;
        const dy = b.y - bell.y;
        const d = Math.hypot(dx, dy) || 1;
        const out = (b.vx * dx + b.vy * dy) / d;
        const kick = Math.max(0, 820 - out);
        b.vx += (dx / d) * kick;
        b.vy += (dy / d) * kick;
        this.bellFlash[i] = 0.22;
        this.bellsRung++;
        this.ballBells++;
        this.add(100);
        this.events.push({ kind: "bell", i, x: bell.x, y: bell.y });
        this.progress("bells");
        if (this.bellsRung % 12 === 0) {
          this.add(1200);
          this.say(`Bumper bonus: ${this.bellsRung} hits`);
          this.events.push({ kind: "hour" });
        }
      }
    });
    DROPS.forEach((d, i) => {
      if (this.drops[i]) return;
      // Only a hit on the front (the side facing the flippers) knocks a target down.
      const front = (b.x - d.x) * -Math.sin(DROP_ANGLE) + (b.y - d.y) * Math.cos(DROP_ANGLE) > 0;
      if (this.collideSeg(b, dropSeg(d), 0) > 60 && front) {
        this.drops[i] = true;
        this.add(500);
        this.events.push({ kind: "drop", i });
        this.progress("gargoyles");
        if (!this.mission && !this.tilted) {
          // With no mission running, each gargoyle picks one of the three on offer.
          this.selected = i;
          const m = MISSION_TIERS[this.tier][i];
          this.say(`${m.name} picked. Shoot the saucer to accept`, 2.4);
          this.events.push({ kind: "select", i });
        }
        if (this.drops.every(Boolean)) {
          this.add(3000);
          this.jackpotLit = true;
          this.dropResetT = 1.5;
          this.say("Multiball lit: shoot the saucer");
          this.events.push({ kind: "bank" });
        }
      }
    });
    this.flippers.forEach((f) => this.collideFlipper(b, f));

    // Top lanes: score when the ball crosses the line moving down.
    if (py < LANES[0].y && b.y >= LANES[0].y) {
      LANES.forEach((lane, i) => {
        if (Math.abs(b.x - lane.x) < 24) {
          this.add(50);
          if (this.skillLive) {
            this.skillLive = false;
            if (i === this.skillLane && !this.tilted) {
              this.add(SKILL_SHOT);
              this.say(`Skill shot! ${SKILL_SHOT.toLocaleString("en-US")}`, 2.2);
              this.events.push({ kind: "skill" });
            }
          }
          this.progress("lanes");
          if (!this.lanes[i]) {
            this.lanes[i] = true;
            this.events.push({ kind: "lane", i });
          }
          if (this.lanes.every(Boolean)) {
            this.lanes = [false, false, false, false];
            this.mult = Math.min(5, this.mult + 1);
            if (this.mission) {
              this.mission.t += CANDLE_BONUS;
              this.say(`Top lanes: bonus ×${this.mult}. Time +${CANDLE_BONUS} s`);
            } else this.say(`Top lanes: bonus ×${this.mult}`);
            this.events.push({ kind: "lanesDone" });
          }
        }
      });
    }
    // A launch that never reaches the lanes loses the skill shot.
    if (this.skillLive && b.age > 2.5) this.skillLive = false;

    // An orbit: the ball runs over the top of the arc, right to left, well after its launch.
    if (b.y < 80 && px >= 300 && b.x < 300 && b.vx < 0 && b.age > 1.5) {
      this.add(1000);
      this.events.push({ kind: "orbit" });
      this.ballOrbits++;
      this.progress("orbits");
    }

    // The chapel saucer.
    if (b.saucerCooldown <= 0 && Math.hypot(b.x - SAUCER.x, b.y - SAUCER.y) < SAUCER.r) {
      b.held = 1.1;
      this.saucerFlash = 1.1;
      if (this.tilted) {
        // A tilted table still kicks the ball out, but pays nothing.
      } else if (this.jackpotLit) {
        this.jackpotLit = false;
        this.add(5000 + this.ballBells * 100);
        this.say("Multiball! Jackpot", 2.4);
        this.events.push({ kind: "saucer", jackpot: true });
        this.events.push({ kind: "multiball" });
        const extra = this.newLaneBall();
        extra.age = 0.001;
        this.balls.push(extra);
        this.launch(extra, 0.75);
        this.ballSave = Math.max(this.ballSave, 8);
      } else if (this.extraBallLit) {
        this.extraBallLit = false;
        this.extraBalls++;
        this.add(2500);
        this.say("Extra ball! You will shoot again", 2.5);
        this.events.push({ kind: "extraBall" });
      } else if (!this.mission && this.selected !== null) {
        const tier = this.tier;
        const m = MISSION_TIERS[tier][this.selected];
        this.mission = { tier, i: this.selected, progress: 0, t: m.time };
        this.selected = null;
        this.drops = [false, false, false];
        this.add(1500);
        this.say(`Mission accepted: ${m.name}. ${m.hint}`, 2.8);
        this.events.push({ kind: "mission", started: true });
      } else {
        this.events.push({ kind: "saucer", jackpot: false });
      }
      if (!this.tilted) {
        // The chapel climbs a level each time you shoot it again quickly.
        this.progress("chapel");
        const level = Math.min(CHAPEL_AWARDS.length, this.chapelLevel + 1);
        this.chapelLevel = level;
        this.chapelT = CHAPEL_WINDOW;
        this.add(CHAPEL_AWARDS[level - 1]);
        this.events.push({ kind: "chapelLevel", level });
        if (level === CHAPEL_AWARDS.length) {
          this.chapelLevel = 0;
          this.chapelT = 0;
          if (!this.extraBallLit && !this.chapelExtraGiven) {
            this.chapelExtraGiven = true;
            this.extraBallLit = true;
            this.say("Saucer level 4! Extra ball lit", 2.6);
          }
        } else if (!this.message || this.message.t < 1) {
          this.say(`Saucer level ${level}: ${CHAPEL_AWARDS[level - 1].toLocaleString("en-US")}`);
        }
      }
    }
  }

  /** Carry a ball along the ramp track until it comes out the far end or rolls back out. */
  private rideRamp(b: Ball, h: number) {
    const r = b.ramp!;
    const at = trackAt(r.s);
    // Uphill costs speed, downhill gives it back; the table's own slope pulls toward the player.
    r.v += (-RAMP_GRAVITY * at.dh + GRAVITY * at.dy) * h;
    r.v -= r.v * RAMP_DRAG * h;
    r.s += r.v * h;
    const now = trackAt(Math.max(0, Math.min(TRACK_LEN, r.s)));
    b.x = now.x;
    b.y = now.y;
    b.z = now.h;
    if (r.s <= 0) {
      // Too weak: it rolled back down and drops out of the mouth.
      b.ramp = null;
      b.z = 0;
      b.x = (RAMP.mouth.x1 + RAMP.mouth.x2) / 2;
      b.y = RAMP.mouth.y + 2;
      b.vx = 0;
      b.vy = Math.max(120, -r.v);
      this.events.push({ kind: "ramp", made: false });
      return;
    }
    if (r.s >= TRACK_LEN) {
      b.ramp = null;
      b.z = 0;
      const v = Math.max(200, r.v);
      b.vx = now.dx * v;
      b.vy = now.dy * v;
      this.rampMade();
    }
  }

  private rampMade() {
    if (this.tilted) return;
    this.add(2000);
    this.rampsMade++;
    this.ballRamps++;
    this.events.push({ kind: "ramp", made: true });
    this.progress("ramps");
    if (!this.message || this.message.t < 1) this.say(`Ramp: 2,000`);
  }

  /** Push a ball out of a segment and bounce it. Returns the speed it hit with, or 0. */
  private collideSeg(b: Ball, s: Seg, _: number): number {
    const c = closestOnSeg(s.a, s.b, b.x, b.y);
    let dx = b.x - c.x;
    let dy = b.y - c.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= BALL_R * BALL_R) return 0;
    const d = Math.sqrt(d2) || 0.0001;
    let nx = dx / d;
    let ny = dy / d;
    if (s.oneWay) {
      const side = (b.x - s.a.x) * s.oneWay.x + (b.y - s.a.y) * s.oneWay.y;
      if (side < 0) return 0;
      nx = s.oneWay.x;
      ny = s.oneWay.y;
      dx = nx * d;
      dy = ny * d;
    }
    const push = BALL_R - d;
    b.x += nx * push;
    b.y += ny * push;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return 0;
    b.vx -= (1 + s.e) * vn * nx;
    b.vy -= (1 + s.e) * vn * ny;
    if (-vn > 500) this.events.push({ kind: "thud", strength: Math.min(1, -vn / 1600) });
    return -vn;
  }

  private collideCircle(b: Ball, cx: number, cy: number, r: number, e: number): number {
    const dx = b.x - cx;
    const dy = b.y - cy;
    const min = r + BALL_R;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return 0;
    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    b.x = cx + nx * min;
    b.y = cy + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return 0.001;
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    return -vn;
  }

  private collideFlipper(b: Ball, f: Flipper) {
    const tip = flipperTip(f);
    const c = closestOnSeg(f, tip, b.x, b.y);
    const t = Math.hypot(c.x - f.x, c.y - f.y) / FLIPPER_LEN;
    const fr = 11 - 5 * t;
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const min = BALL_R + fr;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    b.x = c.x + nx * min;
    b.y = c.y + ny * min;
    // The flipper's surface moves: its speed at the contact point is ω × r.
    const w = f.side === 1 ? f.omega : -f.omega;
    const rx = c.x - f.x;
    const ry = c.y - f.y;
    const sx = -w * ry;
    const sy = w * rx;
    const rvx = b.vx - sx;
    const rvy = b.vy - sy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;
    // A still flipper is a soft rubber pad that deadens the ball (so you can catch it);
    // a swinging one throws it.
    const e = Math.abs(f.omega) > 1 ? 0.35 : -vn < 400 ? 0.05 : 0.2;
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
  }

  /** Two balls in play bounce off each other like equal weights. */
  private ballPairs() {
    if (this.balls.length < 2) return;
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const c = this.balls[j];
        if (a.onPlunger || c.onPlunger || a.held > 0 || c.held > 0 || a.ramp || c.ramp) continue;
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d === 0 || d >= BALL_R * 2) continue;
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (BALL_R * 2 - d) / 2;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        c.x += nx * overlap;
        c.y += ny * overlap;
        const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (rel >= 0) continue;
        const imp = -rel * 0.95;
        a.vx -= imp * nx;
        a.vy -= imp * ny;
        c.vx += imp * nx;
        c.vy += imp * ny;
      }
    }
  }

  private checkDrains() {
    const before = this.balls.length;
    this.balls = this.balls.filter((b) => b.y < 1030);
    if (this.balls.length === before) return;
    if (this.balls.length > 0) {
      // Multiball ends; play carries on with the ball that's left.
      if (this.ballSave > 0) {
        const back = this.newLaneBall();
        this.balls.push(back);
        this.launch(back, 0.7);
        this.say("Ball saved");
        this.events.push({ kind: "save" });
      }
      return;
    }
    if (this.ballSave > 0 && !this.tilted) {
      this.balls = [this.newLaneBall(true)];
      this.say("Ball saved. Launch again", 2.2);
      this.events.push({ kind: "save" });
      return;
    }
    this.events.push({ kind: "drain" });
    const base = this.tilted ? 0 : this.ballBells * 50 + this.ballRamps * 1000 + this.ballOrbits * 500;
    this.tally = { base, mult: this.tilted ? 1 : this.mult, shown: 0, t: 0, tickT: 0, paid: false };
    for (const f of this.flippers) f.up = false;
    this.say("Ball lost", 1.2);
  }

  /** Count the bonus up, apply the multiplier, then serve the next ball or end the game. */
  private stepTally(h: number) {
    const t = this.tally!;
    t.t += h;
    const countEnd = 1.0 + Math.min(1.4, t.base / 4000);
    if (t.t > 0.8 && t.t < countEnd) {
      t.shown = Math.round((t.base * (t.t - 0.8)) / (countEnd - 0.8) / 10) * 10;
      t.tickT -= h;
      if (t.tickT <= 0) {
        t.tickT = 0.06;
        this.events.push({ kind: "tick" });
      }
      this.say(`Bonus ${t.shown.toLocaleString("en-US")}`, 1);
    } else if (t.t >= countEnd && !t.paid) {
      t.paid = true;
      t.shown = t.base * t.mult;
      this.score += t.shown;
      this.say(t.mult > 1 ? `Bonus ${t.base.toLocaleString("en-US")} × ${t.mult} = ${t.shown.toLocaleString("en-US")}` : `Bonus ${t.shown.toLocaleString("en-US")}`, 2);
      this.events.push({ kind: "bonusTotal" });
    }
    if (t.t < countEnd + 1.3) return;
    this.tally = null;
    if (this.extraBalls > 0) {
      this.extraBalls--;
      this.resetForBall();
      this.say("Shoot again", 2.2);
      return;
    }
    if (this.ballNo >= BALLS_PER_GAME) {
      this.phase = "over";
      this.pulling = false;
      this.plunge = 0;
      this.say("Game over", 4);
      this.events.push({ kind: "gameOver" });
      return;
    }
    this.ballNo++;
    this.resetForBall();
    this.say(`Ball ${this.ballNo}`, 2);
  }
}

export function flipperTip(f: Flipper): Vec {
  return { x: f.x + f.side * Math.cos(f.angle) * FLIPPER_LEN, y: f.y + Math.sin(f.angle) * FLIPPER_LEN };
}

function closestOnSeg(a: Vec, b: Vec, px: number, py: number): Vec {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / (abx * abx + aby * aby)));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

function segNormalToward(s: Seg, p: Vec): Vec {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  let nx = -dy / len;
  let ny = dx / len;
  if ((p.x - s.a.x) * nx + (p.y - s.a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { x: nx, y: ny };
}
