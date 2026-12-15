import { flipperTip, type Engine } from "./engine";
import {
  ARC, BALL_R, BELLS, DROPS, FLIPPER_LEN, GATE, LANES, LANE_X, LANE_REST_Y, POSTS, SAUCER, SLINGS, TABLE_H, TABLE_W, WALLS,
  playfieldPath,
} from "./table";

const C = {
  night: "#0d1328",
  stone: "#283048",
  stoneHi: "#39425f",
  mortar: "#1b2136",
  bronze: "#b98636",
  bronzeHi: "#f2cd78",
  bronzeLo: "#5e3d14",
  candle: "#ffb547",
  ivory: "#efe6d2",
  rail: "#8c6a35",
  glass: ["#a3263a", "#2d5fa8", "#2f8a5b", "#d39b2a", "#6a3d9a"],
};

type Spark = { x: number; y: number; vx: number; vy: number; t: number };

export class Renderer {
  private bg: HTMLCanvasElement | null = null;
  private bgScale = 0;
  private sparks: Spark[] = [];
  private shake = 0;
  reducedMotion = false;

  constructor(private canvas: HTMLCanvasElement) {}

  /** Visual effects for an event: sparks and a small shake, skipped with reduced motion. */
  effect(kind: "bell" | "jackpot", x = 0, y = 0) {
    if (this.reducedMotion) return;
    if (kind === "bell") {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 120 + Math.random() * 220;
        this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.35 + Math.random() * 0.2 });
      }
      this.shake = Math.max(this.shake, 2.5);
    } else this.shake = 7;
  }

  draw(g: Engine, dt: number) {
    const canvas = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (w === 0 || h === 0) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const scale = Math.min(w / TABLE_W, h / TABLE_H);
    if (!this.bg || this.bgScale !== scale) this.buildBackground(scale);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C.night;
    ctx.fillRect(0, 0, w, h);
    const ox = (w - TABLE_W * scale) / 2;
    const oy = (h - TABLE_H * scale) / 2;
    this.shake = Math.max(0, this.shake - dt * 30);
    const sx = this.shake ? (Math.random() - 0.5) * this.shake * scale : 0;
    const sy = this.shake ? (Math.random() - 0.5) * this.shake * scale : 0;
    ctx.drawImage(this.bg!, ox + sx, oy + sy);
    ctx.setTransform(scale, 0, 0, scale, ox + sx, oy + sy);

    this.drawLights(ctx, g);
    this.drawBells(ctx, g);
    this.drawDrops(ctx, g);
    this.drawSlings(ctx, g);
    this.drawPlunger(ctx, g);
    for (const f of g.flippers) this.drawFlipper(ctx, f);
    for (const b of g.balls) this.drawBall(ctx, b.x, b.y);
    this.drawSparks(ctx, dt);
    if (g.message && g.phase === "play") this.drawMessage(ctx, g.message.text, g.message.t);
  }

  private buildBackground(scale: number) {
    const bg = document.createElement("canvas");
    bg.width = Math.ceil(TABLE_W * scale);
    bg.height = Math.ceil(TABLE_H * scale);
    const ctx = bg.getContext("2d")!;
    ctx.scale(scale, scale);

    // Cabinet: dark wood around the playfield.
    ctx.fillStyle = "#1a1220";
    ctx.beginPath();
    ctx.roundRect(4, 4, TABLE_W - 8, TABLE_H - 8, 28);
    ctx.fill();

    // Playfield: stone courses under moonlight.
    ctx.save();
    const field = new Path2D();
    playfieldPath(field);
    ctx.clip(field);
    const moon = ctx.createRadialGradient(300, 260, 20, 300, 420, 720);
    moon.addColorStop(0, C.stoneHi);
    moon.addColorStop(0.55, C.stone);
    moon.addColorStop(1, "#171c2e");
    ctx.fillStyle = moon;
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    ctx.strokeStyle = C.mortar;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    for (let y = 0, row = 0; y < TABLE_H; y += 34, row++) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(TABLE_W, y);
      ctx.stroke();
      for (let x = row % 2 ? 0 : 36; x < TABLE_W; x += 72) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 34);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Rose window in the middle of the field.
    this.roseWindow(ctx, 275, 610, 92);

    // Belfry name under the window.
    ctx.fillStyle = "#e9d9b4";
    ctx.globalAlpha = 0.75;
    ctx.font = "700 26px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.letterSpacing = "8px";
    ctx.fillText("PINBALL", 279, 742);
    ctx.letterSpacing = "0px";
    ctx.font = "600 12px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.fillText("PICK A MISSION  ·  SHOOT THE SAUCER", 275, 764);
    ctx.globalAlpha = 1;

    // Shooter lane floor.
    ctx.fillStyle = "#151a2b";
    ctx.fillRect(520, 345, 50, 700);

    // Drain apron.
    const apron = ctx.createLinearGradient(0, 900, 0, 1000);
    apron.addColorStop(0, "#00000000");
    apron.addColorStop(1, "#000000aa");
    ctx.fillStyle = apron;
    ctx.fillRect(30, 900, 490, 100);
    ctx.restore();

    // Inlane arrows.
    for (const x of [97, 453]) {
      ctx.fillStyle = "#f2cd7830";
      ctx.beginPath();
      ctx.moveTo(x - 9, 770);
      ctx.lineTo(x + 9, 770);
      ctx.lineTo(x, 790);
      ctx.fill();
    }

    // Saucer: a chapel doorway.
    ctx.fillStyle = "#3a2a1a";
    ctx.beginPath();
    ctx.moveTo(SAUCER.x - 26, SAUCER.y + 24);
    ctx.lineTo(SAUCER.x - 26, SAUCER.y - 8);
    ctx.arc(SAUCER.x, SAUCER.y - 8, 26, Math.PI, 0);
    ctx.lineTo(SAUCER.x + 26, SAUCER.y + 24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = C.rail;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#06070c";
    ctx.beginPath();
    ctx.arc(SAUCER.x, SAUCER.y, SAUCER.r, 0, Math.PI * 2);
    ctx.fill();

    // Rails: the walls, as bronze-capped stone.
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const pass of [
      { color: "#0b0e18", width: 9 },
      { color: C.rail, width: 5 },
      { color: "#d8b36a66", width: 1.5 },
    ]) {
      ctx.strokeStyle = pass.color;
      ctx.lineWidth = pass.width;
      ctx.beginPath();
      for (const s of WALLS) {
        ctx.moveTo(s.a.x, s.a.y);
        ctx.lineTo(s.b.x, s.b.y);
      }
      ctx.stroke();
    }
    // The outer arc as one smooth rail.
    ctx.strokeStyle = C.rail;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(ARC.cx, ARC.cy, ARC.r, Math.PI, 2 * Math.PI);
    ctx.stroke();
    // Gate.
    ctx.strokeStyle = "#c9c1b0";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(GATE.a.x, GATE.a.y);
    ctx.lineTo(GATE.b.x, GATE.b.y);
    ctx.stroke();
    for (const p of POSTS) {
      ctx.fillStyle = C.ivory;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    this.bg = bg;
    this.bgScale = scale;
  }

  private roseWindow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#0c0f1c";
    ctx.beginPath();
    ctx.arc(x, y, r + 8, 0, Math.PI * 2);
    ctx.fill();
    const petals = 12;
    for (let i = 0; i < petals; i++) {
      const a0 = (i / petals) * Math.PI * 2;
      const a1 = ((i + 1) / petals) * Math.PI * 2;
      ctx.fillStyle = C.glass[i % C.glass.length];
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a0) * r * 0.42, y + Math.sin(a0) * r * 0.42);
      ctx.arc(x, y, r, a0 + 0.04, a1 - 0.04);
      ctx.lineTo(x + Math.cos(a1) * r * 0.42, y + Math.sin(a1) * r * 0.42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = C.glass[3];
    ctx.beginPath();
    ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = "#0c0f1c";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x + r * 0.42, y);
    ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawLights(ctx: CanvasRenderingContext2D, g: Engine) {
    // Top lanes: a candle per letter, lit when the lane is.
    LANES.forEach((lane, i) => {
      const lit = g.lanes[i];
      ctx.fillStyle = lit ? "#2a1d0e" : "#141826";
      ctx.beginPath();
      ctx.roundRect(lane.x - 9, 92, 18, 22, 4);
      ctx.fill();
      if (lit) this.flame(ctx, lane.x, 88);
      ctx.fillStyle = lit ? C.bronzeHi : "#5b6380";
      ctx.font = "700 15px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(lane.letter, lane.x, 196);
    });
    // Bonus multiplier lamps.
    for (let m = 2; m <= 5; m++) {
      const x = 215 + (m - 2) * 40;
      const lit = g.mult >= m;
      ctx.fillStyle = lit ? C.candle : "#20263a";
      ctx.beginPath();
      ctx.arc(x, 488, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lit ? "#2a1606" : "#5b6380";
      ctx.font = "700 11px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
      ctx.fillText(`${m}×`, x, 492);
    }
    // Chapel: glows when Midnight Toll is lit.
    if (g.jackpotLit || g.saucerFlash > 0) {
      const pulse = this.reducedMotion ? 0.8 : 0.55 + 0.45 * Math.sin(performance.now() / 160);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = g.jackpotLit ? C.candle : C.bronzeHi;
      ctx.beginPath();
      ctx.arc(SAUCER.x, SAUCER.y - 8, 34, 0, Math.PI * 2);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = pulse * 0.35;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = C.bronzeHi;
      ctx.font = "700 11px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(g.jackpotLit ? "MULTIBALL" : "SAUCER", SAUCER.x, SAUCER.y - 40);
    }
    // Ball save lamp above the drain.
    if (g.ballSave > 0 && !g.ballWaiting) {
      const on = this.reducedMotion || g.ballSave > 2 || Math.floor(g.ballSave * 6) % 2 === 0;
      ctx.fillStyle = on ? "#7fd3a5" : "#1f3a2c";
      ctx.font = "700 12px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SAVE", 275, 962);
    }
  }

  private flame(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const flick = this.reducedMotion ? 0 : Math.sin(performance.now() / 90 + x) * 1.5;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 22);
    glow.addColorStop(0, "#ffcf7aaa");
    glow.addColorStop(1, "#ffcf7a00");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.candle;
    ctx.beginPath();
    ctx.moveTo(x, y - 12 - flick);
    ctx.quadraticCurveTo(x + 6, y - 2, x, y + 3);
    ctx.quadraticCurveTo(x - 6, y - 2, x, y - 12 - flick);
    ctx.fill();
  }

  private drawBells(ctx: CanvasRenderingContext2D, g: Engine) {
    BELLS.forEach((b, i) => {
      const flash = g.bellFlash[i] / 0.22;
      const swing = this.reducedMotion ? 0 : Math.sin(flash * Math.PI * 3) * 0.25 * flash;
      // Bumper ring.
      ctx.fillStyle = "#0b0e18";
      ctx.beginPath();
      ctx.arc(b.x + 2, b.y + 4, b.r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash > 0 ? "#fff1c9" : "#2d2418";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = flash > 0 ? C.bronzeHi : C.bronze;
      ctx.lineWidth = 3;
      ctx.stroke();
      // The bell itself.
      ctx.save();
      ctx.translate(b.x, b.y - 4);
      ctx.rotate(swing);
      const grad = ctx.createLinearGradient(-14, 0, 14, 0);
      grad.addColorStop(0, C.bronzeLo);
      grad.addColorStop(0.35, flash > 0 ? "#fff0b8" : C.bronzeHi);
      grad.addColorStop(1, C.bronze);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-5, -14);
      ctx.quadraticCurveTo(0, -18, 5, -14);
      ctx.quadraticCurveTo(10, -10, 10, 2);
      ctx.quadraticCurveTo(11, 9, 16, 12);
      ctx.lineTo(-16, 12);
      ctx.quadraticCurveTo(-11, 9, -10, 2);
      ctx.quadraticCurveTo(-10, -10, -5, -14);
      ctx.fill();
      ctx.fillStyle = C.bronzeLo;
      ctx.beginPath();
      ctx.arc(0, 15, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private drawDrops(ctx: CanvasRenderingContext2D, g: Engine) {
    DROPS.forEach((d, i) => {
      const down = g.drops[i];
      ctx.fillStyle = down ? "#1a1f31" : "#d9cdb0";
      ctx.strokeStyle = down ? "#2a3048" : "#6b5532";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(d.x - d.w / 2 + 2, d.y - 6, d.w - 4, 10, 3);
      ctx.fill();
      ctx.stroke();
      if (!down) {
        ctx.fillStyle = "#6b5532";
        ctx.beginPath();
        ctx.arc(d.x, d.y - 1, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private drawSlings(ctx: CanvasRenderingContext2D, g: Engine) {
    SLINGS.forEach((s, i) => {
      const left = i === 0;
      const backX = left ? 112 : 438;
      ctx.fillStyle = g.slingFlash[i] > 0 ? "#f2cd78" : "#3a2f4a";
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.lineTo(backX, left ? 812 : 812);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = C.ivory;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s.a.x, s.a.y);
      ctx.lineTo(s.b.x, s.b.y);
      ctx.stroke();
    });
  }

  private drawPlunger(ctx: CanvasRenderingContext2D, g: Engine) {
    const top = LANE_REST_Y + BALL_R + g.plunge * 26;
    // Spring.
    ctx.strokeStyle = "#8a8f9c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    const coils = 7;
    for (let i = 0; i <= coils * 2; i++) {
      const y = top + 8 + ((990 - top - 8) * i) / (coils * 2);
      ctx.lineTo(LANE_X + (i % 2 ? 9 : -9), y);
    }
    ctx.stroke();
    // Rope pull handle.
    ctx.fillStyle = "#c9a46a";
    ctx.beginPath();
    ctx.roundRect(LANE_X - 15, top, 30, 9, 3);
    ctx.fill();
    if (g.ballWaiting && g.phase === "play") {
      ctx.fillStyle = "#f2cd78";
      ctx.font = "700 11px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
      ctx.textAlign = "center";
      ctx.save();
      ctx.translate(LANE_X, 880);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(g.pulling ? `${Math.round(g.plunge * 100)}%` : "LAUNCH", 0, 4);
      ctx.restore();
    }
  }

  private drawFlipper(ctx: CanvasRenderingContext2D, f: Engine["flippers"][number]) {
    const tip = flipperTip(f);
    const ang = Math.atan2(tip.y - f.y, tip.x - f.x);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(ang);
    const path = new Path2D();
    path.arc(0, 0, 11, Math.PI / 2, (Math.PI * 3) / 2);
    path.lineTo(FLIPPER_LEN, -6);
    path.arc(FLIPPER_LEN, 0, 6, -Math.PI / 2, Math.PI / 2);
    path.closePath();
    ctx.fillStyle = "#00000066";
    ctx.translate(2, 4);
    ctx.fill(path);
    ctx.translate(-2, -4);
    ctx.fillStyle = C.ivory;
    ctx.fill(path);
    ctx.strokeStyle = "#7a2230";
    ctx.lineWidth = 3;
    ctx.stroke(path);
    ctx.fillStyle = "#7a2230";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBall(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.fillStyle = "#00000070";
    ctx.beginPath();
    ctx.arc(x + 3, y + 5, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(x - 4, y - 5, 1, x, y, BALL_R);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.35, "#c9ced8");
    g.addColorStop(1, "#4a505e");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawSparks(ctx: CanvasRenderingContext2D, dt: number) {
    if (!this.sparks.length) return;
    ctx.fillStyle = C.bronzeHi;
    this.sparks = this.sparks.filter((s) => (s.t -= dt) > 0);
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.globalAlpha = Math.min(1, s.t * 3);
      ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  private drawMessage(ctx: CanvasRenderingContext2D, text: string, t: number) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 3);
    ctx.font = "700 19px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.textAlign = "center";
    const w = Math.min(460, ctx.measureText(text).width + 36);
    ctx.fillStyle = "#0b0e18e0";
    ctx.beginPath();
    ctx.roundRect(275 - w / 2, 836, w, 38, 19);
    ctx.fill();
    ctx.strokeStyle = C.bronze;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = C.bronzeHi;
    ctx.fillText(text, 275, 861, 440);
    ctx.restore();
  }
}
