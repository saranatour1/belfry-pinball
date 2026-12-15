import { useEffect, useRef, useState, type ReactNode } from "react";
import { BALLS_PER_GAME, Engine } from "./engine";
import { createLoop } from "./loop";
import { Renderer } from "./render";
import { Sound } from "./sound";

const LEFT_KEYS = new Set(["ArrowLeft", "KeyZ", "ShiftLeft", "KeyA"]);
const RIGHT_KEYS = new Set(["ArrowRight", "Slash", "ShiftRight", "KeyL"]);
const PLUNGE_KEYS = new Set(["Space", "ArrowDown", "Enter"]);

type Hud = { score: number; ball: number; mult: number; phase: Engine["phase"]; bells: number; waiting: boolean };

const fmt = new Intl.NumberFormat();

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

export function GameView({
  onGameEnd,
  afterGame,
}: {
  onGameEnd: (game: { score: number; bells: number }) => void;
  afterGame: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine>(new Engine());
  const soundRef = useRef<Sound>(new Sound());
  const rendererRef = useRef<Renderer | null>(null);
  const endRef = useRef(onGameEnd);
  endRef.current = onGameEnd;
  const reduce = usePrefersReducedMotion();
  const [hud, setHud] = useState<Hud>({ score: 0, ball: 1, mult: 1, phase: "ready", bells: 0, waiting: true });
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    if (rendererRef.current) rendererRef.current.reducedMotion = reduce;
  }, [reduce]);
  useEffect(() => {
    soundRef.current.enabled = !muted;
  }, [muted]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new Renderer(canvas);
    renderer.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    rendererRef.current = renderer;
    const engine = engineRef.current;
    const sound = soundRef.current;
    let lastDraw = performance.now();
    let lastHud = "";
    const loop = createLoop(
      (h) => {
        if (pausedRef.current) return;
        engine.step(h);
        for (const e of engine.events) {
          sound.play(e);
          if (e.kind === "bell") renderer.effect("bell", e.x, e.y);
          if (e.kind === "multiball") renderer.effect("jackpot");
          if (e.kind === "gameOver") endRef.current({ score: engine.score, bells: engine.bellsRung });
        }
        engine.events.length = 0;
      },
      () => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastDraw) / 1000);
        lastDraw = now;
        renderer.draw(engine, pausedRef.current ? 0 : dt);
        const next: Hud = {
          score: engine.score,
          ball: engine.ballNo,
          mult: engine.mult,
          phase: engine.phase,
          bells: engine.bellsRung,
          waiting: engine.ballWaiting,
        };
        const key = JSON.stringify(next);
        if (key !== lastHud) {
          lastHud = key;
          setHud(next);
        }
        const msg = engine.message?.text ?? "";
        setAnnounce((a) => (msg && msg !== a ? msg : a));
      },
    );
    const onVisibility = () => {
      if (document.hidden && engine.phase === "play") setPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const start = () => {
    soundRef.current.unlock();
    setPaused(false);
    engineRef.current.start();
    canvasRef.current?.focus();
  };

  // Keyboard: flippers, plunger, pause.
  useEffect(() => {
    const engine = engineRef.current;
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (engine.phase !== "play") return;
      if (e.code === "KeyP" || e.code === "Escape") {
        setPaused((p) => !p);
        e.preventDefault();
        return;
      }
      if (pausedRef.current) return;
      soundRef.current.unlock();
      if (LEFT_KEYS.has(e.code)) engine.setFlipper(0, true);
      else if (RIGHT_KEYS.has(e.code)) engine.setFlipper(1, true);
      else if (PLUNGE_KEYS.has(e.code)) {
        if (!e.repeat) engine.setPlunger(true);
      } else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (LEFT_KEYS.has(e.code)) engine.setFlipper(0, false);
      else if (RIGHT_KEYS.has(e.code)) engine.setFlipper(1, false);
      else if (PLUNGE_KEYS.has(e.code)) engine.setPlunger(false);
    };
    const blur = () => {
      engine.setFlipper(0, false);
      engine.setFlipper(1, false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Touch and mouse: left half flips left, right half flips right. With a ball waiting,
  // holding on the right half pulls the plunger and letting go launches.
  const pointers = useRef(new Map<number, { side: 0 | 1; plunge: boolean }>());
  const onPointerDown = (e: React.PointerEvent) => {
    const engine = engineRef.current;
    if (engine.phase !== "play" || pausedRef.current) return;
    soundRef.current.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 0 | 1 = e.clientX - rect.left < rect.width / 2 ? 0 : 1;
    const plunge = side === 1 && engine.ballWaiting;
    pointers.current.set(e.pointerId, { side, plunge });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (plunge) engine.setPlunger(true);
    else engine.setFlipper(side, true);
    e.preventDefault();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    pointers.current.delete(e.pointerId);
    const engine = engineRef.current;
    if (p.plunge) engine.setPlunger(false);
    else if (![...pointers.current.values()].some((q) => q.side === p.side && !q.plunge)) engine.setFlipper(p.side, false);
  };

  const playing = hud.phase === "play";

  return (
    <div className="table-wrap">
      <div className="hud" aria-label="Score">
        <div className="hud-item hud-score">
          <span className="hud-label">Score</span>
          <strong>{fmt.format(hud.score)}</strong>
        </div>
        <div className="hud-item">
          <span className="hud-label">Ball</span>
          <strong>
            {Math.min(hud.ball, BALLS_PER_GAME)}/{BALLS_PER_GAME}
          </strong>
        </div>
        <div className="hud-item">
          <span className="hud-label">Bonus</span>
          <strong>{hud.mult}×</strong>
        </div>
        <div className="hud-tools">
          <button type="button" className="icon-btn" aria-pressed={muted} onClick={() => setMuted((m) => !m)}>
            {muted ? "Sound off" : "Sound on"}
          </button>
          {playing && (
            <button type="button" className="icon-btn" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
              {paused ? "Resume" : "Pause"}
            </button>
          )}
        </div>
      </div>
      <div
        className="stage"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={canvasRef}
          className="stage-canvas"
          tabIndex={0}
          role="img"
          aria-label={`Pinball table. Score ${fmt.format(hud.score)}, ball ${Math.min(hud.ball, BALLS_PER_GAME)} of ${BALLS_PER_GAME}.`}
        />
        {hud.phase === "ready" && (
          <div className="sheet">
            <h2>Belfry Pinball</h2>
            <p>Ring the three bells, spell T O L L for a bigger bonus, and drop the gargoyle targets to light the chapel.</p>
            <button type="button" className="btn" onClick={start} autoFocus>
              Start game
            </button>
          </div>
        )}
        {hud.phase === "over" && (
          <div className="sheet" role="dialog" aria-labelledby="over-title">
            <h2 id="over-title">Last ball</h2>
            <p className="sheet-score">
              <strong>{fmt.format(hud.score)}</strong> points, {fmt.format(hud.bells)} tolls
            </p>
            {afterGame}
            <button type="button" className="btn" onClick={start} autoFocus>
              Play again
            </button>
          </div>
        )}
        {paused && playing && (
          <div className="sheet">
            <h2>Paused</h2>
            <button type="button" className="btn" onClick={() => setPaused(false)} autoFocus>
              Resume
            </button>
          </div>
        )}
        {playing && hud.waiting && !paused && <p className="touch-hint">Hold the right side, then let go to launch</p>}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
