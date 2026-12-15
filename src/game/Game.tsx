import { useEffect, useRef, useState, type ReactNode } from "react";
import { GAME_TITLE } from "../title";
import { BALLS_PER_GAME, Engine, MISSION_TIERS, RANKS } from "./engine";
import { createLoop } from "./loop";
import { Renderer } from "./render";
import { Renderer3D } from "./render3d";
import { Sound } from "./sound";
import { BackboxArt, DotDigits } from "./Backbox";

const LEFT_KEYS = new Set(["ArrowLeft", "KeyZ", "ShiftLeft", "KeyA"]);
const RIGHT_KEYS = new Set(["ArrowRight", "Slash", "ShiftRight", "KeyL"]);
const PLUNGE_KEYS = new Set(["Space", "ArrowDown", "Enter"]);
const NUDGE_KEYS: Record<string, -1 | 0 | 1> = { KeyX: -1, ArrowUp: 0, Period: 1 };

type Hud = {
  score: number;
  ball: number;
  phase: Engine["phase"];
  bells: number;
  waiting: boolean;
  message: string;
  mission: string;
  rank: number;
  tier: number;
  /** Slot in the tier: the mission picked, and the one running (or -1). */
  selected: number;
  active: number;
  done: number[];
  chapel: number;
  extra: number;
  tilted: boolean;
};

const fmt = new Intl.NumberFormat();

type AnyRenderer = { draw(g: Engine, dt: number): void; effect(kind: "bell" | "jackpot", x?: number, y?: number): void; reducedMotion: boolean };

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

/** WebGL when the browser has it; the flat canvas table otherwise. */
function makeRenderer(canvas: HTMLCanvasElement): AnyRenderer {
  try {
    const probe = document.createElement("canvas");
    if (probe.getContext("webgl2") || probe.getContext("webgl")) return new Renderer3D(canvas);
  } catch {
    // Fall through to the flat table.
  }
  return new Renderer(canvas);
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
  const rendererRef = useRef<AnyRenderer | null>(null);
  const endRef = useRef(onGameEnd);
  endRef.current = onGameEnd;
  const reduce = usePrefersReducedMotion();
  const [hud, setHud] = useState<Hud>({
    score: 0, ball: 1, phase: "ready", bells: 0, waiting: true, message: "Press Start", mission: "", rank: 0, tier: 0, selected: -1, active: -1, done: [0, 0, 0], chapel: 0, extra: 0, tilted: false,
  });
  const [muted, setMuted] = useState(false);
  const [music, setMusic] = useState(true);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    if (rendererRef.current) rendererRef.current.reducedMotion = reduce;
  }, [reduce]);
  useEffect(() => {
    soundRef.current.setEnabled(!muted);
  }, [muted]);
  useEffect(() => {
    soundRef.current.setMusic(music);
  }, [music]);
  useEffect(() => {
    soundRef.current.pauseMusic(paused);
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = makeRenderer(canvas);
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
          if (e.kind === "multiball" || e.kind === "nudge" || e.kind === "tilt") renderer.effect("jackpot");
          if (e.kind === "gameOver") endRef.current({ score: engine.score, bells: engine.bellsRung });
        }
        engine.events.length = 0;
      },
      () => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastDraw) / 1000);
        lastDraw = now;
        renderer.draw(engine, pausedRef.current ? 0 : dt);
        // The rolling sound follows the fastest ball, and turns metallic on the wire ramp.
        let fastest = 0;
        let onWire = false;
        for (const b of engine.balls) {
          if (b.onPlunger || b.held > 0 || b.loading > 0) continue;
          const v = b.ramp ? Math.abs(b.ramp.v) : Math.hypot(b.vx, b.vy);
          if (v > fastest) {
            fastest = v;
            onWire = !!b.ramp && b.z > 40;
          }
        }
        sound.roll(fastest, onWire, engine.phase === "play" && !pausedRef.current);
        const next: Hud = {
          score: engine.score,
          ball: engine.ballNo,
          phase: engine.phase,
          bells: engine.bellsRung,
          waiting: engine.ballWaiting,
          message: engine.phase === "over" ? "Game over" : engine.lastMessage,
          mission: engine.missionText,
          rank: engine.rank,
          tier: engine.tier,
          selected: engine.selected ?? -1,
          active: engine.mission && engine.mission.tier === engine.tier ? engine.mission.i : -1,
          done: engine.missionsDone[engine.tier],
          chapel: engine.chapelLevel,
          extra: engine.extraBalls,
          tilted: engine.tilted,
        };
        const key = JSON.stringify(next);
        if (key !== lastHud) {
          lastHud = key;
          setHud(next);
        }
      },
    );
    const onVisibility = () => {
      if (document.hidden && engine.phase === "play") setPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onVisibility);
      (renderer as { dispose?: () => void }).dispose?.();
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
      if (e.code in NUDGE_KEYS) {
        if (!e.repeat) engine.nudge(NUDGE_KEYS[e.code]);
      } else if (LEFT_KEYS.has(e.code)) engine.setFlipper(0, true);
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
  const ballShown = Math.min(hud.ball, BALLS_PER_GAME);

  return (
    <div className="cabinet">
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
          aria-label={`Pinball table. Score ${fmt.format(hud.score)}, ball ${ballShown} of ${BALLS_PER_GAME}.`}
        />
        {hud.phase === "ready" && (
          <div className="sheet">
            <h2>{GAME_TITLE}</h2>
            <p>Pick a mission at the drop targets, accept it at the saucer, and climb the ranks.</p>
            <button type="button" className="btn" onClick={start} autoFocus>
              Start game
            </button>
          </div>
        )}
        {hud.phase === "over" && (
          <div className="sheet" role="dialog" aria-labelledby="over-title">
            <h2 id="over-title">Last ball</h2>
            <p className="sheet-score">
              <strong>{fmt.format(hud.score)}</strong> points, {fmt.format(hud.bells)} bumper hits
            </p>
            <p className="muted">Rank reached: {RANKS[hud.rank]}</p>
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

      <section className="backbox" aria-label="Scoreboard">
        <div className="bb-menu">
          <button type="button" className="bb-btn" aria-pressed={!muted} onClick={() => setMuted((m) => !m)}>
            Sound
          </button>
          <button type="button" className="bb-btn" aria-pressed={music} onClick={() => setMusic((m) => !m)}>
            Music
          </button>
          {playing && (
            <>
              <button type="button" className="bb-btn" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
                {paused ? "Resume" : "Pause"}
              </button>
              <button type="button" className="bb-btn" onClick={() => engineRef.current.nudge(0)}>
                Nudge
              </button>
            </>
          )}
        </div>
        <div className="bb-frame bb-title">
          <BackboxArt />
          <div className="bb-ball" aria-label={`Ball ${ballShown}`}>
            <span className="dot-text">Ball</span>
            <span className="bb-ball-box">
              <DotDigits value={String(ballShown)} digits={1} />
            </span>
          </div>
        </div>
        <div className="bb-frame bb-score" aria-label={`Player 1, score ${fmt.format(hud.score)}`}>
          <span className="bb-cell bb-player">
            <DotDigits value="1" digits={1} />
          </span>
          <span className="bb-cell bb-digits">
            <DotDigits value={String(hud.score)} digits={10} />
          </span>
          <span className="bb-cell bb-ball-m dot-text" aria-hidden="true">
            Ball {ballShown}
          </span>
        </div>
        <div className="bb-frame bb-text" aria-live="polite">
          <p className="dot-text">{hud.tilted ? "Tilt" : hud.message}</p>
        </div>
        <div className="bb-frame bb-text bb-mission">
          <p className="dot-text">{hud.mission}</p>
        </div>
        <div className="bb-frame bb-status">
          <p className="bb-rank">
            Rank <strong>{RANKS[hud.rank]}</strong>
          </p>
          <ol className="bb-list" aria-label="Missions on offer">
            {MISSION_TIERS[hud.tier].map((m, i) => (
              <li key={m.name} className={i === hud.active ? "is-active" : i === hud.selected ? "is-picked" : hud.done[i] > 0 ? "is-done" : undefined}>
                <span className="bb-lamp" aria-hidden="true" />
                {m.name}
                <span className="sr-only">{i === hud.active ? ", running" : i === hud.selected ? ", picked" : hud.done[i] > 0 ? ", done" : ""}</span>
                {hud.done[i] > 0 && <span className="bb-count">×{hud.done[i]}</span>}
              </li>
            ))}
          </ol>
          <p className="bb-meta">
            Saucer level {hud.chapel} of 4{hud.extra > 0 && <> · Extra ball ×{hud.extra}</>}
          </p>
        </div>
      </section>
    </div>
  );
}
