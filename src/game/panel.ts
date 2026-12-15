/**
 * The scoreboard beside the table: a framed panel with the title art, the ball number, the
 * score, and two dot-matrix boxes for messages and the quest. All drawn on one canvas.
 */
import { GAME_TITLE } from "../title.ts";

export const PANEL_W = 300;
export const PANEL_H = 560;

// A 5 by 7 dot font. Each glyph is seven rows of five bits.
const F: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01110 10001 10000 10000 10000 10001 01110", D: "11110 10001 10001 10001 10001 10001 11110",
  E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001",
  I: "01110 00100 00100 00100 00100 00100 01110", J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001", N: "10001 11001 10101 10011 10001 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110", P: "11110 10001 10001 11110 10000 10000 10000",
  Q: "01110 10001 10001 10001 10101 10010 01101", R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110", V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 11011 10001", X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100", Z: "11111 00001 00010 00100 01000 10000 11111",
  "0": "01110 10001 10011 10101 11001 10001 01110", "1": "00100 01100 00100 00100 00100 00100 01110",
  "2": "01110 10001 00001 00010 00100 01000 11111", "3": "11110 00001 00001 01110 00001 00001 11110",
  "4": "00010 00110 01010 10010 11111 00010 00010", "5": "11111 10000 11110 00001 00001 10001 01110",
  "6": "00110 01000 10000 11110 10001 10001 01110", "7": "11111 00001 00010 00100 01000 01000 01000",
  "8": "01110 10001 10001 01110 10001 10001 01110", "9": "01110 10001 10001 01111 00001 00010 01100",
  " ": "00000 00000 00000 00000 00000 00000 00000", ",": "00000 00000 00000 00000 00000 00100 01000",
  ".": "00000 00000 00000 00000 00000 00000 00100", ":": "00000 00100 00000 00000 00100 00000 00000",
  "-": "00000 00000 00000 01110 00000 00000 00000", "!": "00100 00100 00100 00100 00100 00000 00100",
  "=": "00000 00000 11111 00000 11111 00000 00000", "/": "00001 00001 00010 00100 01000 10000 10000",
};
export const GLYPH: Record<string, number[]> = {};
for (const k in F) GLYPH[k] = F[k].split(" ").map((r) => parseInt(r, 2));

export type PanelState = {
  ball: number;
  score: number;
  message: string;
  questTitle: string;
  questLines: string[];
  rank: string;
  seats: number;
  seatsOf: number;
  time: number;
};

const nf = new Intl.NumberFormat("en-US");

function wrap(text: string, width: number) {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    if (line && (line + " " + w).length > width) {
      out.push(line);
      line = w;
    } else line = line ? line + " " + w : w;
  }
  if (line) out.push(line);
  return out;
}

export class Panel {
  private c: CanvasRenderingContext2D;
  private art: HTMLCanvasElement;
  private k = 1;
  private last = "";

  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext("2d")!;
    this.art = document.createElement("canvas");
    this.resize(2);
  }

  resize(k: number) {
    k = Math.max(0.5, Math.min(4, k));
    if (Math.abs(k - this.k) < 0.01 && this.canvas.width === Math.round(PANEL_W * k)) return;
    this.k = k;
    this.canvas.width = this.art.width = Math.round(PANEL_W * k);
    this.canvas.height = this.art.height = Math.round(PANEL_H * k);
    this.paintArt();
    this.last = "";
  }

  /** Dots: lit ones glow, and the unlit grid shows faintly like a real display. */
  private dots(c: CanvasRenderingContext2D, text: string, x: number, y: number, pitch: number, color: string, align: "left" | "center" | "right" = "left", boxW = 0) {
    const adv = pitch * 6;
    const w = text.length * adv - pitch;
    const x0 = align === "left" ? x : align === "center" ? x + (boxW - w) / 2 : x + boxW - w;
    c.fillStyle = color;
    const r = pitch * 0.43;
    for (let i = 0; i < text.length; i++) {
      const g = GLYPH[text[i]] ?? GLYPH[" "];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (!(g[row] & (16 >> col))) continue;
          c.beginPath();
          c.arc(x0 + i * adv + col * pitch + r, y + row * pitch + r, r, 0, 7);
          c.fill();
        }
      }
    }
  }

  private box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    // A bevelled pewter frame around a black glass.
    c.fillStyle = "#8f93a0";
    c.fillRect(x - 5, y - 5, w + 10, h + 10);
    c.fillStyle = "#d9dce6";
    c.beginPath();
    c.moveTo(x - 5, y - 5);
    c.lineTo(x + w + 5, y - 5);
    c.lineTo(x + w, y);
    c.lineTo(x, y);
    c.lineTo(x, y + h);
    c.lineTo(x - 5, y + h + 5);
    c.fill();
    c.fillStyle = "#4b4e5a";
    c.beginPath();
    c.moveTo(x + w + 5, y + h + 5);
    c.lineTo(x - 5, y + h + 5);
    c.lineTo(x, y + h);
    c.lineTo(x + w, y + h);
    c.lineTo(x + w, y);
    c.lineTo(x + w + 5, y - 5);
    c.fill();
    c.fillStyle = "#020204";
    c.fillRect(x, y, w, h);
  }

  private grid(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, pitch: number) {
    c.fillStyle = "rgba(255,150,40,0.07)";
    const r = pitch * 0.4;
    for (let yy = y + pitch; yy < y + h - pitch; yy += pitch) {
      for (let xx = x + pitch; xx < x + w - pitch; xx += pitch) c.fillRect(xx, yy, r, r);
    }
  }

  private paintArt() {
    const c = this.art.getContext("2d")!;
    const k = this.k;
    c.setTransform(k, 0, 0, k, 0, 0);
    // Stone-grey panel body.
    const body = c.createLinearGradient(0, 0, PANEL_W, PANEL_H);
    body.addColorStop(0, "#7e828f");
    body.addColorStop(1, "#5a5d69");
    c.fillStyle = body;
    c.fillRect(0, 0, PANEL_W, PANEL_H);
    c.strokeStyle = "#c9ccd6";
    c.lineWidth = 2;
    c.strokeRect(1, 1, PANEL_W - 2, PANEL_H - 2);

    // Title art: night over a keep, with the name in gold.
    const x = 12, y = 12, w = PANEL_W - 24, h = 206;
    this.box(c, x, y, w, h);
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    const sky = c.createLinearGradient(0, y, 0, y + h);
    sky.addColorStop(0, "#070a26");
    sky.addColorStop(0.6, "#2a1b5e");
    sky.addColorStop(1, "#7a2a52");
    c.fillStyle = sky;
    c.fillRect(x, y, w, h);
    let s = 9;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
      c.fillRect(x + r() * w, y + r() * h * 0.7, 1.2, 1.2);
    }
    const moon = c.createRadialGradient(232, 62, 2, 236, 66, 30);
    moon.addColorStop(0, "#fffdf0");
    moon.addColorStop(0.8, "#f1dfa0");
    moon.addColorStop(1, "rgba(241,223,160,0)");
    c.fillStyle = moon;
    c.beginPath();
    c.arc(236, 66, 30, 0, 7);
    c.fill();
    // Hills and the keep.
    c.fillStyle = "#150f33";
    c.beginPath();
    c.moveTo(x, y + h);
    c.lineTo(x, 170);
    c.quadraticCurveTo(90, 130, 170, 168);
    c.quadraticCurveTo(230, 190, x + w, 160);
    c.lineTo(x + w, y + h);
    c.fill();
    c.fillStyle = "#0b0820";
    const tower = (tx: number, ty: number, tw: number, th: number) => {
      c.fillRect(tx, ty, tw, th);
      const n = Math.max(2, Math.round(tw / 9));
      const m = tw / (2 * n - 1);
      for (let i = 0; i < n; i++) c.fillRect(tx + i * 2 * m, ty - 6, m, 6);
    };
    tower(40, 120, 26, 80);
    tower(66, 140, 60, 60);
    tower(126, 112, 30, 88);
    tower(84, 96, 22, 50);
    c.fillStyle = "#ffcf5a";
    for (const [wx, wy] of [[50, 134], [138, 128], [92, 110], [82, 158], [106, 158]]) c.fillRect(wx, wy, 5, 9);
    c.strokeStyle = "#0b0820";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(95, 96);
    c.lineTo(95, 76);
    c.stroke();
    c.fillStyle = "#d4242e";
    c.beginPath();
    c.moveTo(95, 76);
    c.lineTo(112, 81);
    c.lineTo(95, 86);
    c.fill();
    // A steel ball streaking across the sky.
    const trail = c.createLinearGradient(150, 150, 252, 118);
    trail.addColorStop(0, "rgba(255,255,255,0)");
    trail.addColorStop(1, "rgba(200,220,255,0.7)");
    c.strokeStyle = trail;
    c.lineWidth = 7;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(150, 152);
    c.quadraticCurveTo(200, 150, 250, 122);
    c.stroke();
    const ball = c.createRadialGradient(248, 116, 1, 252, 120, 13);
    ball.addColorStop(0, "#fff");
    ball.addColorStop(0.5, "#9aa0b0");
    ball.addColorStop(1, "#1c1e28");
    c.fillStyle = ball;
    c.beginPath();
    c.arc(252, 120, 12, 0, 7);
    c.fill();
    // The name.
    c.save();
    c.translate(x + w / 2 - 14, 62);
    c.transform(1, -0.08, -0.18, 1, 0, 0);
    c.font = `900 50px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const title = GAME_TITLE.toUpperCase();
    c.lineJoin = "round";
    c.strokeStyle = "#3b0a14";
    c.lineWidth = 9;
    c.strokeText(title, 3, 4);
    c.strokeStyle = "#7c1626";
    c.lineWidth = 6;
    c.strokeText(title, 0, 0);
    const gold = c.createLinearGradient(0, -24, 0, 24);
    gold.addColorStop(0, "#fff6c4");
    gold.addColorStop(0.5, "#ffc93a");
    gold.addColorStop(1, "#d9781c");
    c.fillStyle = gold;
    c.fillText(title, 0, 0);
    c.restore();
    c.restore();
    c.font = `800 17px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    c.fillStyle = "#ff5a4a";
    c.textAlign = "right";
    c.textBaseline = "middle";
    c.fillText("BALL", 244, 197);
    c.fillStyle = "#000";
    c.fillRect(250, 182, 28, 30);
    c.strokeStyle = "#ff5a4a";
    c.lineWidth = 1.5;
    c.strokeRect(250, 182, 28, 30);

    // Score row, message box, quest box.
    this.box(c, 12, 232, 34, 44);
    this.box(c, 58, 232, PANEL_W - 70, 44);
    this.box(c, 12, 290, PANEL_W - 24, 76);
    this.box(c, 12, 380, PANEL_W - 24, PANEL_H - 392);
    this.grid(c, 58, 232, PANEL_W - 70, 44, 3.2);
    this.grid(c, 12, 290, PANEL_W - 24, 76, 2.1);
    this.grid(c, 12, 380, PANEL_W - 24, PANEL_H - 392, 2.1);
  }

  draw(s: PanelState) {
    const blink = Math.floor(s.time * 2.5) % 2;
    const key = JSON.stringify([s.ball, s.score, s.message, s.questTitle, s.questLines, s.rank, s.seats, blink]);
    if (key === this.last) return;
    this.last = key;
    const c = this.c;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.art, 0, 0);
    c.setTransform(this.k, 0, 0, this.k, 0, 0);
    const AMBER = "#ffa726";
    const HOT = "#ffd88a";
    c.shadowColor = "#ff7a00";
    c.shadowBlur = 4 * this.k;
    this.dots(c, String(s.ball), 250, 187, 2.9, "#ff5a4a", "center", 28);
    this.dots(c, "1", 12, 243, 3.2, AMBER, "center", 34);
    this.dots(c, nf.format(s.score), 58, 243, 3.2, HOT, "right", PANEL_W - 70 - 8);
    const W = PANEL_W - 24;
    const msg = wrap(s.message, 21).slice(0, 3);
    const top = 290 + (76 - msg.length * 19 + 4) / 2;
    msg.forEach((line, i) => this.dots(c, line, 12, top + i * 19, 2.1, HOT, "center", W));
    let y = 392;
    for (const line of wrap(s.questTitle, 21)) {
      this.dots(c, line, 12, y, 2.1, HOT, "center", W);
      y += 20;
    }
    y += 6;
    for (const l of s.questLines) for (const line of wrap(l, 21)) {
      this.dots(c, line, 12, y, 2.1, AMBER, "center", W);
      y += 19;
    }
    // Rank and the seats won towards the next one.
    if (s.rank) {
      this.dots(c, "RANK: " + s.rank.toUpperCase(), 12, PANEL_H - 58, 2.1, HOT, "center", W);
      const gap = 14;
      const x0 = 12 + (W - (s.seatsOf - 1) * gap) / 2;
      for (let i = 0; i < s.seatsOf; i++) {
        c.fillStyle = i < s.seats ? AMBER : "rgba(255,150,40,0.16)";
        c.beginPath();
        c.arc(x0 + i * gap, PANEL_H - 28, 3.6, 0, 7);
        c.fill();
      }
    }
    c.shadowBlur = 0;
  }
}
