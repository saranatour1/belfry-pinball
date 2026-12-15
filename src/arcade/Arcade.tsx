import { useEffect, useRef, useState } from "react";
import { GLYPH } from "../game/panel";

/**
 * The opening scene: a small pixel-art arcade. The player walks in through the door, wanders
 * between the cabinets, and starts the game by walking up to the pinball machine.
 * Everything is drawn with filled rectangles on a 320 by 180 canvas and shown with hard pixels.
 */
const W = 320;
const H = 180;
const WALL = 66; // the back wall ends and the floor begins here

type Box = { x: number; y: number; w: number; h: number };
/** Where the pinball machine stands, and the patch of floor in front of it that starts the game. */
const MACHINE = { x: 70, y: 52 };
const PLAY_SPOT: Box = { x: MACHINE.x - 4, y: 106, w: 34, h: 16 };

const CABINETS = [
  { x: 132, y: 44, body: "#2f4a8a", trim: "#ffcf3a", game: 0 },
  { x: 164, y: 44, body: "#8a2f5a", trim: "#5af0ff", game: 1 },
  { x: 196, y: 44, body: "#2f7a5a", trim: "#ff7a3a", game: 2 },
  { x: 228, y: 44, body: "#5a3a9a", trim: "#9aff5a", game: 3 },
  { x: 180, y: 106, body: "#8a5a2f", trim: "#ff5a8a", game: 1 },
  { x: 214, y: 106, body: "#2f4a8a", trim: "#ffcf3a", game: 2 },
  { x: 248, y: 106, body: "#7a2f8a", trim: "#5af0ff", game: 0 },
];
/** What the player cannot walk through: the feet of each machine. */
const SOLID: Box[] = [
  ...CABINETS.map((c) => ({ x: c.x - 1, y: c.y + 30, w: 26, h: 12 })),
  { x: MACHINE.x - 2, y: WALL - 2, w: 30, h: 40 },
  { x: 272, y: WALL - 2, w: 48, h: 26 }, // the prize counter
  { x: 20, y: WALL - 2, w: 18, h: 14 }, // the plant
];

function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, scale = 1) {
  c.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const g = GLYPH[s[i]] ?? GLYPH[" "];
    for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) if (g[r] & (16 >> k)) c.fillRect(x + (i * 6 + k) * scale, y + r * scale, scale, scale);
  }
}

function drawRoom(c: CanvasRenderingContext2D, t: number) {
  const R = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  };
  // Back wall: panelled, with a neon strip and a skirting board.
  R(0, 0, W, WALL, "#241640");
  for (let x = 0; x < W; x += 32) R(x, 0, 1, WALL, "#1b1032");
  R(0, 0, W, 6, "#150c28");
  R(0, WALL - 5, W, 5, "#3a2462");
  R(0, WALL - 6, W, 1, "#5a3a92");
  // Floor: two-tone tiles with a worn highlight on each.
  for (let ty = 0; ty * 12 + WALL < H; ty++) {
    for (let tx = 0; tx * 16 < W; tx++) {
      const x = tx * 16;
      const y = WALL + ty * 12;
      R(x, y, 16, 12, (tx + ty) % 2 ? "#3a3d4c" : "#32343f");
      R(x, y, 16, 1, "#454859");
      R(x, y, 1, 12, "#2a2b35");
    }
  }
  // Pools of light under the ceiling lamps.
  c.globalAlpha = 0.1;
  for (const [x, y, w] of [[84, 118, 58], [200, 96, 70], [200, 156, 80], [40, 150, 50]]) {
    c.fillStyle = "#c9a8ff";
    c.beginPath();
    c.ellipse(x, y, w / 2, w / 5, 0, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  // The way in: an open door on the left wall with daylight spilling across the floor.
  R(0, 84, 5, 46, "#ffd9a0");
  R(0, 82, 6, 2, "#6a4a2a");
  R(5, 84, 1, 46, "#6a4a2a");
  c.globalAlpha = 0.16;
  c.fillStyle = "#ffd9a0";
  c.beginPath();
  c.moveTo(5, 100);
  c.lineTo(52, 108);
  c.lineTo(60, 136);
  c.lineTo(5, 130);
  c.fill();
  c.globalAlpha = 1;
  // A welcome mat.
  R(8, 108, 16, 20, "#7a2a3a");
  R(9, 109, 14, 18, "#a23a4a");

  // Neon sign over the room. It flickers now and then.
  const flick = Math.sin(t * 13) > -0.96 ? 1 : 0.35;
  c.globalAlpha = flick;
  text(c, "ARCADE", 142, 12, "#ff4fd8", 2);
  c.globalAlpha = 0.25 * flick;
  R(138, 8, 80, 22, "#ff4fd8");
  c.globalAlpha = 1;
  R(138, 30, 80, 1, "#7a2a6a");
  // Posters.
  R(250, 14, 18, 24, "#102a4a");
  R(252, 16, 14, 12, "#ffcf3a");
  R(254, 30, 10, 2, "#5af0ff");
  R(254, 34, 7, 2, "#5af0ff");
  R(284, 12, 20, 16, "#4a1030");
  R(288, 15, 12, 3, "#ff7a3a");
  R(288, 20, 8, 3, "#9aff5a");
  // An arrow of bulbs pointing down at the pinball machine.
  for (let i = 0; i < 5; i++) {
    const on = Math.floor(t * 6) % 5 === i;
    R(MACHINE.x + 10, 8 + i * 6, 4, 4, on ? "#5af0ff" : "#1f5a6a");
  }
  R(MACHINE.x + 6, 34, 12, 2, "#5af0ff");
  R(MACHINE.x + 8, 36, 8, 2, "#5af0ff");
  R(MACHINE.x + 10, 38, 4, 2, "#5af0ff");
  // A plant by the door and the prize counter on the right.
  R(24, 62, 10, 10, "#7a4a2a");
  R(22, 48, 14, 16, "#2f8a4a");
  R(25, 44, 8, 6, "#3fae5c");
  R(20, 54, 4, 6, "#3fae5c");
  R(272, 58, 48, 22, "#4a2a6a");
  R(272, 58, 48, 3, "#7a4aa8");
  R(272, 80, 48, 6, "#2a1840");
  for (let i = 0; i < 4; i++) R(277 + i * 10, 48, 6, 10, ["#ff5a8a", "#ffcf3a", "#5af0ff", "#9aff5a"][i]);
}

/** An upright cabinet, seen from the front and a little above. */
function drawCabinet(c: CanvasRenderingContext2D, cab: (typeof CABINETS)[number], t: number) {
  const R = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(cab.x + x, cab.y + y, w, h);
  };
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fillRect(cab.x + 2, cab.y + 40, 26, 4);
  R(0, 0, 24, 42, "#14101c");
  R(1, 1, 22, 40, cab.body);
  R(21, 1, 2, 40, "#00000055");
  R(1, 1, 22, 6, cab.trim); // marquee
  R(3, 3, 18, 2, "#ffffff");
  R(3, 9, 18, 14, "#05060c"); // screen
  // Each cabinet plays a tiny loop of its own.
  const f = Math.floor(t * 4);
  if (cab.game === 0) {
    for (let i = 0; i < 4; i++) R(5 + i * 4, 11 + ((f + i) % 3), 2, 2, "#9aff5a");
    R(5 + (f % 12), 20, 4, 1, "#ffffff");
  } else if (cab.game === 1) {
    R(4 + (f % 14), 12, 3, 3, "#ffcf3a");
    for (let i = 0; i < 5; i++) R(5 + i * 3, 18, 1, 1, "#ff5a8a");
  } else if (cab.game === 2) {
    R(4, 19 - (f % 6), 2, 3, "#5af0ff");
    R(18, 13 + (f % 6), 2, 3, "#5af0ff");
    R(6 + ((f * 2) % 11), 14 + (f % 5), 1, 1, "#ffffff");
  } else {
    for (let i = 0; i < 3; i++) R(5 + i * 6, 11, 4, 3, ["#ff5a8a", "#ffcf3a", "#5af0ff"][(i + f) % 3]);
    R(11, 19, 3, 2, "#ffffff");
  }
  R(3, 9, 18, 1, "#ffffff22");
  R(0, 24, 24, 5, "#201a2c"); // control panel
  R(5, 25, 2, 2, "#ff3a3a");
  R(4, 24, 1, 1, "#ffffff");
  R(13, 26, 2, 2, "#ffcf3a");
  R(17, 26, 2, 2, "#5af0ff");
  R(9, 33, 6, 4, "#0c0a12"); // coin door
  R(11, 34, 2, 1, "#ffcf3a");
}

function drawPinball(c: CanvasRenderingContext2D, t: number, near: boolean) {
  const { x, y } = MACHINE;
  const R = (dx: number, dy: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(x + dx, y + dy, w, h);
  };
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fillRect(x + 1, y + 52, 28, 4);
  if (near) {
    c.globalAlpha = 0.2 + 0.1 * Math.sin(t * 6);
    c.fillStyle = "#5af0ff";
    c.fillRect(x - 4, y - 4, 34, 60);
    c.globalAlpha = 1;
  }
  // Backbox with its little lit picture.
  R(2, 0, 22, 20, "#14101c");
  R(3, 1, 20, 18, "#b3202a");
  R(5, 3, 16, 12, "#141a4a");
  R(7, 5, 5, 6, "#2a1b5e");
  R(8, 4, 1, 1, "#ffcf5a");
  R(10, 4, 1, 1, "#ffcf5a");
  R(14, 6, 3, 3, "#f1dfa0");
  R(6, 12, 14, 2, Math.floor(t * 3) % 2 ? "#ffc93a" : "#d9781c");
  R(5, 16, 16, 2, "#f0c14b");
  // The table, sloping down towards us, under glass.
  R(0, 20, 26, 26, "#14101c");
  R(1, 21, 24, 24, "#5a2c18");
  R(3, 22, 20, 21, "#161b46");
  for (let i = 0; i < 6; i++) {
    const on = Math.floor(t * 5 + i) % 3 === 0;
    R(5 + (i % 3) * 6, 25 + Math.floor(i / 3) * 5, 3, 3, on ? "#ffb02e" : "#5a3a10");
  }
  R(9, 34, 8, 5, "#2386c9");
  R(11, 35, 4, 3, "#7fe9ff");
  R(7, 41, 5, 1, "#d4242e");
  R(14, 41, 5, 1, "#d4242e");
  R(3, 22, 20, 1, "#ffffff33");
  R(4, 23, 6, 12, "#ffffff10");
  // Front: coin door, plunger knob and legs.
  R(0, 46, 26, 6, "#3a1d12");
  R(10, 47, 6, 4, "#0c0a12");
  R(22, 48, 3, 3, "#c8ccd6");
  R(1, 52, 2, 5, "#8d93a3");
  R(23, 52, 2, 5, "#8d93a3");
}

/** A kid in a cap. dir: 0 down, 1 left, 2 right, 3 up. */
function drawPlayer(c: CanvasRenderingContext2D, px: number, py: number, dir: number, step: number) {
  const x = Math.round(px) - 5;
  const y = Math.round(py) - 17;
  const R = (dx: number, dy: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(x + dx, y + dy, w, h);
  };
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fillRect(x + 1, y + 16, 9, 2);
  const a = step % 2;
  // Legs and shoes, swapping as the player walks.
  R(2, 12, 3, 4 - a, "#2a3a6a");
  R(6, 12, 3, 3 + a, "#2a3a6a");
  R(2, 16 - a, 3, 1, "#f4f0e2");
  R(6, 15 + a, 3, 1, "#f4f0e2");
  // Jacket and arms.
  R(1, 6, 9, 7, "#1fae9a");
  R(1, 6, 9, 1, "#5ae0cc");
  R(0, 7 + a, 1, 4, "#1fae9a");
  R(10, 8 - a, 1, 4, "#1fae9a");
  if (dir !== 3) R(5, 7, 1, 6, "#fff3d6");
  // Head, cap and face.
  R(2, 1, 7, 6, "#f2c49a");
  R(2, 0, 7, 3, "#d4242e");
  if (dir === 0) {
    R(1, 2, 9, 1, "#a0141e");
    R(3, 4, 1, 1, "#20141c");
    R(7, 4, 1, 1, "#20141c");
  } else if (dir === 1) {
    R(0, 2, 5, 1, "#a0141e");
    R(3, 4, 1, 1, "#20141c");
  } else if (dir === 2) {
    R(6, 2, 5, 1, "#a0141e");
    R(7, 4, 1, 1, "#20141c");
  } else R(2, 3, 7, 3, "#5a3a22");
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
    const p = { x: -8, y: 118, dir: 2, walked: 0 };
    let target: { x: number; y: number } | null = { x: 40, y: 122 };
    let entering = true;
    let leaving = 0; // counts up once the game is chosen
    let isNear = false;
    const keys = new Set<string>();
    const blocked = (x: number, y: number) => x < 8 || x > W - 6 || y < WALL + 4 || y > H - 3 || SOLID.some((b) => inBox(b, x, y));

    const play = () => {
      if (leaving === 0 && isNear) leaving = 0.001;
    };
    api.current = {
      go: (x, y) => {
        if (entering || leaving) return;
        // A tap on the machine walks to the spot in front of it.
        if (x > MACHINE.x - 6 && x < MACHINE.x + 32 && y < 112) target = { x: MACHINE.x + 13, y: 114 };
        else target = { x, y: Math.max(WALL + 6, y) };
        if (isNear && x > MACHINE.x - 6 && x < MACHINE.x + 32 && y < 112) play();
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
          const sp = 46 * dt;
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

      // Draw back to front: room, then everything standing on the floor sorted by its feet.
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = "#000";
      c.fillRect(0, 0, W, H);
      if (leaving && !reduce) {
        // Push in on the machine as the game starts.
        const z = 1 + Math.min(1, leaving) ** 2 * 3.2;
        c.setTransform(z, 0, 0, z, (1 - z) * (MACHINE.x + 13), (1 - z) * (MACHINE.y + 30));
      }
      drawRoom(c, t);
      const things: { y: number; draw: () => void }[] = [
        ...CABINETS.map((cab) => ({ y: cab.y + 42, draw: () => drawCabinet(c, cab, t) })),
        { y: MACHINE.y + 56, draw: () => drawPinball(c, t, isNear) },
        { y: p.y, draw: () => drawPlayer(c, p.x, p.y, p.dir, Math.floor(p.walked / 5)) },
      ];
      things.sort((a, b) => a.y - b.y).forEach((o) => o.draw());
      if (isNear && !leaving && Math.floor(t * 2) % 2) text(c, "PLAY", MACHINE.x + 2, MACHINE.y - 12, "#ffffff");
      if (leaving) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, leaving - 0.5) * 2)})`;
        c.fillRect(0, 0, W, H);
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
      <canvas ref={canvasRef} width={W} height={H} className="arcade-canvas" onPointerDown={onPointer} role="img" aria-label="An arcade. Walk to the pinball machine to play." />
      <p className="arcade-hint" role="status">
        {near ? (
          <button type="button" className="btn" onClick={() => api.current.play()} autoFocus>
            Play Pinball
          </button>
        ) : (
          "Walk to the pinball machine: arrow keys or WASD, or tap where you want to go."
        )}
      </p>
    </div>
  );
}
