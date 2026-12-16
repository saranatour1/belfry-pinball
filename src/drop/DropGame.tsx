import { useEffect, useRef, useState, type ReactNode } from "react";
import { GAME_TITLE } from "../title";
import { Game } from "./engine.ts";
import { draw, FIELD_BOX, H, UI, W } from "./render.ts";
import { GLUE_NEED } from "./engine.ts";
import { Sound } from "./sound.ts";

const LEFT_PADDLE = new Set(["KeyZ", "ShiftLeft", "KeyA"]);
const RIGHT_PADDLE = new Set(["KeyD", "KeyL", "ShiftRight"]);
const ONBOARDED = "splitfall-onboarded";

function onboarded() {
  try {
    return localStorage.getItem(ONBOARDED) === "1";
  } catch {
    return false;
  }
}

type Drag = "aim" | "power" | "field" | null;

function within(p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function DropGame({
  onGameEnd,
  afterGame,
  menu,
}: {
  onGameEnd: (game: { score: number; bells: number }) => void;
  afterGame: ReactNode;
  menu: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game>(null as unknown as Game);
  if (!gameRef.current) gameRef.current = new Game();
  const endRef = useRef(onGameEnd);
  endRef.current = onGameEnd;
  const [over, setOver] = useState(false);
  const soundRef = useRef<Sound>(null as unknown as Sound);
  if (!soundRef.current) soundRef.current = new Sound();
  const [audio, setAudio] = useState(soundRef.current.prefs);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const game = gameRef.current;
    // For screenshots and poking at the game from the console while developing.
    if (import.meta.env.DEV) (window as unknown as { drop: Game }).drop = game;
    game.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // First visit: walk through the controls once.
    if (!onboarded()) game.coach = 0;
    let coaching = game.coach !== null;
    let scale = 1;
    let hover: string | null = null;
    let drag: Drag = null;
    const pointers = new Map<number, -1 | 1>();
    const sound = soundRef.current;
    // Browsers only allow sound after a key press or a tap, so start it on the first one.
    const unlock = () => sound.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    const onVisible = () => sound.setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisible);

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(box.width * dpr);
      canvas.height = Math.round(box.height * dpr);
      scale = canvas.width / W;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const toLogical = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
    };
    const trackValue = (t: { x: number; w: number }, x: number) => (x - t.x) / t.w;
    const near = (t: { x: number; y: number; w: number }) => ({ x: t.x - 12, y: t.y - 18, w: t.w + 24, h: 36 });
    const inField = (p: { x: number; y: number }) =>
      within(p, { x: FIELD_BOX.x, y: FIELD_BOX.y, w: FIELD_BOX.size, h: FIELD_BOX.size });

    const onDown = (e: PointerEvent) => {
      const p = toLogical(e);
      canvas.focus();
      if (within(p, near(UI.aimTrack)) && game.phase === "aim") {
        drag = "aim";
        game.setAim(trackValue(UI.aimTrack, p.x));
      } else if (within(p, near(UI.powerTrack)) && game.phase === "aim") {
        drag = "power";
        game.setPower(trackValue(UI.powerTrack, p.x));
      } else if (within(p, UI.modeDrop)) {
        game.setMode("drop");
      } else if (within(p, UI.modeShoot)) {
        game.setMode("shoot");
      } else if (within(p, UI.button)) {
        game.act();
      } else if (inField(p)) {
        const fx = (p.x - FIELD_BOX.x) / FIELD_BOX.size;
        const fy = (p.y - FIELD_BOX.y) / FIELD_BOX.size;
        if (game.phase === "aim" && game.mode === "drop" && fy < 0.25) {
          // Drag along the top strip to move the drop point.
          drag = "field";
          game.setAim(fx);
        } else if (game.phase === "over" || game.stuck) {
          // A tap on the field also counts as a press against the glue.
          game.act();
        } else {
          const side = fx < 0.5 ? -1 : 1;
          pointers.set(e.pointerId, side);
          game.press(side, true);
        }
      } else {
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      const p = toLogical(e);
      if (drag === "aim") game.setAim(trackValue(UI.aimTrack, p.x));
      else if (drag === "power") game.setPower(trackValue(UI.powerTrack, p.x));
      else if (drag === "field") game.setAim((p.x - FIELD_BOX.x) / FIELD_BOX.size);
      hover = within(p, UI.button) ? "button" : null;
      const onMode = within(p, UI.modeDrop) || within(p, UI.modeShoot);
      canvas.style.cursor =
        hover || onMode || within(p, near(UI.aimTrack)) || within(p, near(UI.powerTrack)) ? "pointer" : "default";
    };
    const onUp = (e: PointerEvent) => {
      drag = null;
      const side = pointers.get(e.pointerId);
      if (side) {
        pointers.delete(e.pointerId);
        if (![...pointers.values()].includes(side)) game.press(side, false);
      }
    };

    const onKey = (e: KeyboardEvent, down: boolean) => {
      if (e.target instanceof HTMLElement && e.target.closest("dialog, input, button")) return;
      let used = true;
      if (LEFT_PADDLE.has(e.code)) game.press(-1, down);
      else if (RIGHT_PADDLE.has(e.code)) game.press(1, down);
      else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        // Arrows aim while the ball waits, and work the paddles once it is in play.
        const side = e.code === "ArrowLeft" ? -1 : 1;
        // In shoot mode, left turns the barrel left, which is a bigger angle.
        if (game.phase === "aim" && down) game.setAim(game.aim + side * (game.mode === "shoot" ? -1 : 1) * (e.shiftKey ? 0.1 : 0.02));
        else if (game.phase !== "aim") game.press(side, down);
      } else if (e.code === "ArrowUp" || e.code === "ArrowDown") {
        if (down) game.setPower(game.power + (e.code === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 0.1 : 0.02));
      } else if (e.code === "KeyF") {
        game.slide(down);
      } else if (e.code === "Escape" && down && game.coach !== null) {
        game.skipCoach();
      } else if (e.code === "KeyM" && down && !e.repeat) {
        game.setMode(game.mode === "drop" ? "shoot" : "drop");
      } else if ((e.code === "Space" || e.code === "Enter") && down && !e.repeat) {
        game.act();
      } else used = false;
      if (used) e.preventDefault();
    };
    const keyDown = (e: KeyboardEvent) => onKey(e, true);
    const keyUp = (e: KeyboardEvent) => onKey(e, false);

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      game.update(Math.min(0.1, (now - last) / 1000));
      last = now;
      sound.setLive(game.phase === "play");
      if (coaching && game.coach === null) {
        coaching = false;
        try {
          localStorage.setItem(ONBOARDED, "1");
        } catch {
          // Storage blocked: the onboarding shows again next visit.
        }
      }
      for (const ev of game.events) {
        sound.play(ev, game.stuck ? Math.min(1, game.stuck.meter / GLUE_NEED) : 0);
        if (ev.type === "over") {
          endRef.current({ score: game.score, bells: game.cracked });
          setOver(true);
        } else if (ev.type === "drop") {
          setOver(false);
        }
      }
      game.events.length = 0;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw(ctx, game, GAME_TITLE, hover);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", onVisible);
      sound.dispose();
      soundRef.current = new Sound();
    };
  }, []);

  return (
    <main className="drop">
      <nav className="drop-bar" aria-label="Game menu">
        <span className="drop-mark" aria-hidden="true" />
        <h1>{GAME_TITLE}</h1>
        <div className="drop-menu">
          <button
            type="button"
            aria-pressed={audio.music}
            onClick={() => {
              soundRef.current.unlock();
              soundRef.current.setMusic(!audio.music);
              setAudio(soundRef.current.prefs);
              canvasRef.current?.focus();
            }}
          >
            Music {audio.music ? "on" : "off"}
          </button>
          <button
            type="button"
            aria-pressed={audio.sound}
            onClick={() => {
              soundRef.current.unlock();
              soundRef.current.setSound(!audio.sound);
              setAudio(soundRef.current.prefs);
              canvasRef.current?.focus();
            }}
          >
            Sound {audio.sound ? "on" : "off"}
          </button>
          {menu}
          <button
            type="button"
            onClick={() => {
              soundRef.current.unlock();
              gameRef.current.startCoach();
              setOver(false);
              // Hand the keys back to the game, so F and Space work straight away.
              canvasRef.current?.focus();
            }}
          >
            How to play
          </button>
        </div>
      </nav>
      <canvas
        ref={canvasRef}
        className="drop-canvas"
        tabIndex={0}
        aria-label={`${GAME_TITLE}. Set the drop point and speed, drop the ball, and keep it up with the paddles.`}
      />
      {over && afterGame && <div className="drop-after" role="status">{afterGame}</div>}
      <p className="visually-hidden">
        Hold F to slide the drop point, or use the left and right arrows. Up and down set the speed, Space drops. A works the left paddle, D or L the right. When the ball is stuck in glue, mash Space to break it free.
      </p>
    </main>
  );
}
