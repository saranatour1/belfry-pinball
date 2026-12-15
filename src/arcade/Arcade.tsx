import { useEffect, useRef, useState } from "react";
import { GLYPH } from "../game/panel";
import roomUrl from "./room.png";

/**
 * The opening scene: the arcade. The room is the picture the project's owner drew, shown pixel for
 * pixel; the player walks in from the stairs, wanders between the cabinets, and starts the game by
 * walking up to the pinball machine. One unit here is one pixel of that drawing (four screen pixels).
 */
const W = 183;
const H = 183;
const PX = 4; // the drawing is stored at four times its own pixel size
const INK = "#0d0a14";
/** The floor's edges: the back wall, and the side wall that runs down to the left. */
const WALL = 105;
const leftEdge = (y: number) => 46 - (y - 110);

type Box = { x: number; y: number; w: number; h: number };
type Ctx = CanvasRenderingContext2D;
const P = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), w, h);
};

/** Things standing on the floor: the part of the picture they cover, and the floor line they stand on. */
const PROPS: (Box & { base: number })[] = [
  { x: 56, y: 74, w: 29, h: 43, base: 117 }, // the pinball machine
  { x: 139, y: 79, w: 27, h: 40, base: 119 },
  { x: 171, y: 79, w: 12, h: 40, base: 119 },
  { x: 75, y: 127, w: 28, h: 40, base: 167 },
  { x: 107, y: 127, w: 28, h: 40, base: 167 },
  { x: 139, y: 127, w: 28, h: 40, base: 167 },
];
/** What the player cannot walk through: the foot of each machine. */
const SOLID: Box[] = [
  { x: 54, y: 100, w: 33, h: 17 },
  { x: 136, y: 108, w: 47, h: 12 },
  { x: 72, y: 157, w: 33, h: 10 },
  { x: 104, y: 157, w: 33, h: 10 },
  { x: 136, y: 157, w: 33, h: 10 },
];
const MACHINE: Box = { x: 56, y: 74, w: 29, h: 43 };
const PLAY_SPOT: Box = { x: 50, y: 117, w: 34, h: 12 };
const FOCUS = { x: 70, y: 96 };

function text(c: Ctx, s: string, x: number, y: number, color: string, scale = 1) {
  c.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const g = GLYPH[s[i]] ?? GLYPH[" "];
    for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) if (g[r] & (16 >> k)) c.fillRect(x + (i * 6 + k) * scale, y + r * scale, scale, scale);
  }
}

/** A kid in a cap. dir: 0 down, 1 left, 2 right, 3 up. */
function drawPlayer(c: Ctx, px: number, py: number, dir: number, step: number) {
  const x = Math.round(px) - 6;
  const y = Math.round(py) - 23;
  const rects: [number, number, number, number, string][] = [];
  const R = (dx: number, dy: number, w: number, h: number, col: string) => rects.push([dx, dy, w, h, col]);
  const a = step % 2;
  // Legs and shoes, swapping as the player walks.
  R(2, 16, 3, 6 - a, "#2a3a6a");
  R(7, 16, 3, 5 + a, "#2a3a6a");
  R(2, 22 - a, 3, 2, "#f4f0e2");
  R(7, 21 + a, 3, 2, "#f4f0e2");
  // Jacket and arms.
  R(2, 9, 8, 8, "#1fae9a");
  R(2, 9, 8, 1, "#5ae0cc");
  R(1, 10, 1, 5, "#1fae9a");
  R(10, 10, 1, 5, "#1fae9a");
  R(0, 10 + a, 2, 5, "#178a7a");
  R(10, 11 - a, 2, 5, "#178a7a");
  R(0, 15 + a, 2, 1, "#f2c49a");
  R(10, 16 - a, 2, 1, "#f2c49a");
  if (dir !== 3) R(5, 10, 2, 7, "#fff3d6");
  // Head, cap and face.
  R(2, 2, 8, 7, "#f2c49a");
  R(2, 0, 8, 3, "#d4242e");
  R(3, 0, 5, 1, "#f05a5a");
  if (dir === 0) {
    R(1, 3, 10, 1, "#a0141e");
    R(4, 5, 1, 2, "#20141c");
    R(7, 5, 1, 2, "#20141c");
  } else if (dir === 1) {
    R(0, 3, 6, 1, "#a0141e");
    R(3, 5, 1, 2, "#20141c");
    R(8, 3, 2, 4, "#5a3a22");
  } else if (dir === 2) {
    R(6, 3, 6, 1, "#a0141e");
    R(8, 5, 1, 2, "#20141c");
    R(2, 3, 2, 4, "#5a3a22");
  } else R(2, 3, 8, 4, "#5a3a22");
  c.fillStyle = "#1e221e";
  for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) if ((i + j) & 1) c.fillRect(x + 1 + i + j, y + 23 - j, 1, 1);
  for (const [dx, dy, w, h] of rects) P(c, x + dx - 1, y + dy - 1, w + 2, h + 2, INK);
  for (const [dx, dy, w, h, col] of rects) P(c, x + dx, y + dy, w, h, col);
}

const inBox = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

export function Arcade({ onPlay }: { onPlay: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playRef = useRef(onPlay);
  playRef.current = onPlay;
  const [near, setNear] = useState(false);
  const api = useRef({ go: (_x: number, _y: number) => {}, play: () => {} });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const c = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The player starts outside the door and walks in by themselves.
    const p = { x: 20, y: 140, dir: 2, walked: 0 };
    const room = new Image();
    room.src = roomUrl;
    c.imageSmoothingEnabled = false;
    let target: { x: number; y: number } | null = { x: 62, y: 140 };
    let entering = true;
    let leaving = 0; // counts up once the game is chosen
    let isNear = false;
    const keys = new Set<string>();
    const blocked = (x: number, y: number) => x < leftEdge(y) + 8 || x > W - 6 || y < WALL + 5 || y > H - 1 || SOLID.some((b) => inBox(b, x, y));

    const onMachine = (x: number, y: number) => inBox(MACHINE, x, y);
    const play = () => {
      if (leaving === 0 && isNear) leaving = 0.001;
    };
    api.current = {
      go: (x, y) => {
        if (entering || leaving) return;
        // A tap on the machine walks to the spot in front of it.
        if (onMachine(x, y)) target = { x: 66, y: 122 };
        else target = { x, y: Math.max(WALL + 6, y) };
        // Taps arrive in screen units of the whole canvas; they are already scaled to the drawing.
        if (isNear) play();
      },
      play,
    };

    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("dialog")) return;
      if (e.code === "Enter" || e.code === "Space" || e.code === "KeyE") {
        play();
        e.preventDefault();
        return;
      }
      if (e.code.startsWith("Arrow") || ["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
        keys.add(e.code);
        target = entering ? target : null;
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      let dx = 0;
      let dy = 0;
      if (!leaving) {
        if (!entering) {
          if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
          if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
          if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
          if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
        }
        if (target && dx === 0 && dy === 0) {
          const tx = target.x - p.x;
          const ty = target.y - p.y;
          const d = Math.hypot(tx, ty);
          if (d < 1.5) {
            target = null;
            entering = false;
          } else {
            dx = tx / d;
            dy = ty / d;
          }
        }
        if (dx || dy) {
          const l = Math.hypot(dx, dy);
          const sp = 34 * dt;
          const nx = p.x + (dx / l) * sp;
          const ny = p.y + (dy / l) * sp * 0.8;
          if (entering || !blocked(nx, p.y)) p.x = nx;
          else target = null;
          if (entering || !blocked(p.x, ny)) p.y = ny;
          else if (target) target = null;
          p.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
          p.walked += sp;
        }
        const n = inBox(PLAY_SPOT, p.x, p.y);
        if (n !== isNear) {
          isNear = n;
          setNear(n);
        }
      } else {
        leaving += dt;
        p.dir = 3;
        if (leaving > (reduce ? 0.2 : 1.1)) {
          playRef.current();
          return;
        }
      }

      // Draw the room, the player, then any machine the player is standing behind.
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = "#000";
      c.fillRect(0, 0, W * PX, H * PX);
      let z = 1;
      if (leaving && !reduce) z = 1 + Math.min(1, leaving) ** 2 * 2.6; // push in on the machine
      c.setTransform(PX * z, 0, 0, PX * z, (1 - z) * FOCUS.x * PX, (1 - z) * FOCUS.y * PX);
      if (room.complete && room.naturalWidth) c.drawImage(room, 0, 0, W, H);
      drawPlayer(c, p.x, p.y, p.dir, Math.floor(p.walked / 6));
      if (room.complete && room.naturalWidth) {
        for (const o of PROPS) {
          if (p.y < o.base - 4 && p.x > o.x - 8 && p.x < o.x + o.w + 8) c.drawImage(room, o.x * PX, o.y * PX, o.w * PX, o.h * PX, o.x, o.y, o.w, o.h);
        }
      }
      if (isNear && !leaving) {
        const bob = Math.floor(t * 4) % 2;
        const ax = 67;
        const ay = 58 + bob;
        P(c, ax - 1, ay - 1, 6, 7, INK);
        P(c, ax - 3, ay + 4, 10, 3, INK);
        P(c, ax - 1, ay + 6, 6, 3, INK);
        P(c, ax, ay, 4, 5, "#5af0ff");
        P(c, ax - 2, ay + 5, 8, 1, "#5af0ff");
        P(c, ax, ay + 6, 4, 2, "#5af0ff");
      }
      if (!leaving) {
        const lines = isNear ? ["PRESS ENTER", "OR TAP TO PLAY"] : entering ? [] : ["WALK UP TO THE", "PINBALL MACHINE"];
        if (!isNear || Math.floor(t * 2) % 2) lines.forEach((m, i) => text(c, m, 50 + Math.round((128 - m.length * 6) / 2), 8 + i * 10, isNear ? "#ffe88a" : "#e8e0f8"));
      }
      if (leaving) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, leaving - 0.5) * 2)})`;
        c.fillRect(0, 0, W * PX, H * PX);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    (window as unknown as { __arcade?: unknown }).__arcade = { p, go: (x: number, y: number) => api.current.go(x, y) };
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    api.current.go(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
  };

  return (
    <div className="arcade">
      <canvas ref={canvasRef} width={W * PX} height={H * PX} className="arcade-canvas" onPointerDown={onPointer} role="img" aria-label="An arcade. Walk to the pinball machine to play." />
      <p className="sr-only" role="status">
        {near ? "At the pinball machine. Press Enter to play." : "Walk to the pinball machine with the arrow keys or WASD, or tap where you want to go."}
      </p>
    </div>
  );
}
