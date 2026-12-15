import { useEffect, useRef, useState, type ReactNode } from "react";
import { GAME_TITLE } from "../title";
import { BALLS_PER_GAME, Engine, RANKS } from "./engine.ts";
import { createLoop } from "./loop";
import { Sound } from "./sound";
import { TableView } from "./view.ts";
import { RING } from "./table.ts";
import { TitleArt } from "./TitleArt";

const LEFT_KEYS = new Set(["ArrowLeft", "KeyZ", "ShiftLeft", "KeyA"]);
const RIGHT_KEYS = new Set(["ArrowRight", "Slash", "ShiftRight", "KeyL"]);
const PLUNGE_KEYS = new Set(["Space", "ArrowDown"]);
const NUDGE_KEYS: Record<string, -1 | 0 | 1> = { KeyX: -1, ArrowUp: 0, Period: 1 };

type Hud = {
  score: number;
  ball: number;
  phase: Engine["phase"];
  bumpers: number;
  waiting: boolean;
  message: string;
  mission: Engine["missionText"];
  rank: number;
  progress: number;
  extra: number;
  tilted: boolean;
};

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
  menu,
  board,
}: {
  onGameEnd: (game: { score: number; bells: number }) => void;
  afterGame: ReactNode;
  /** Extra menu bar items. */
  menu: ReactNode;
  /** The short high score list under the mission box. */
  board: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine>(null as unknown as Engine);
  if (!engineRef.current) engineRef.current = new Engine();
  const soundRef = useRef<Sound>(null as unknown as Sound);
  if (!soundRef.current) soundRef.current = new Sound();
  const viewRef = useRef<TableView | null>(null);
  const loopRef = useRef<{ sync: () => void } | null>(null);
  const endRef = useRef(onGameEnd);
  endRef.current = onGameEnd;
  const reduce = usePrefersReducedMotion();
  const [hud, setHud] = useState<Hud>({
    score: 0, ball: 1, phase: "attract", bumpers: 0, waiting: false, message: "Press Start", mission: engineRef.current.missionText, rank: 0, progress: 0, extra: 0, tilted: false,
  });
  const [muted, setMuted] = useState(false);
  const [music, setMusic] = useState(true);
  const [paused, setPaused] = useState(false);
  const [noWebGL, setNoWebGL] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    if (viewRef.current) viewRef.current.reducedMotion = reduce;
  }, [reduce]);
  useEffect(() => soundRef.current.setEnabled(!muted), [muted]);
  useEffect(() => soundRef.current.setMusic(music), [music]);
  useEffect(() => soundRef.current.pauseMusic(paused), [paused]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let view: TableView;
    try {
      view = new TableView(canvas);
    } catch {
      setNoWebGL(true);
      return;
    }
    view.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewRef.current = view;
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
          if (e.kind === "gameOver") endRef.current({ score: Math.min(engine.score, 50_000_000), bells: engine.bumperHits });
        }
        engine.events.length = 0;
      },
      () => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastDraw) / 1000);
        lastDraw = now;
        view.draw(engine, pausedRef.current ? 0 : dt);
        // The rolling sound follows the fastest ball, and turns metallic on the wire.
        let fastest = 0;
        let onWire = false;
        for (const b of engine.balls) {
          if (b.mode !== "free" && b.mode !== "wire") continue;
          const v = b.mode === "wire" ? Math.abs(b.sv) : Math.hypot(b.vx, b.vy);
          if (v > fastest) {
            fastest = v;
            onWire = b.mode === "wire";
          }
        }
        sound.roll(fastest, onWire, engine.phase === "play" && !pausedRef.current);
        const next: Hud = {
          score: engine.score,
          ball: engine.ballNo,
          phase: engine.phase,
          bumpers: engine.bumperHits,
          waiting: engine.onPlunger,
          message: engine.messageText,
          mission: engine.missionText,
          rank: engine.rank,
          progress: engine.progress,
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
    loopRef.current = loop;
    const onVisibility = () => {
      if (document.hidden && engine.phase !== "attract" && engine.phase !== "over") setPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    // For checking the game from a script.
    (window as unknown as { __pinball?: unknown }).__pinball = { engine, view };
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onVisibility);
      view.dispose();
    };
  }, []);

  const start = () => {
    soundRef.current.unlock();
    setPaused(false);
    engineRef.current.start();
    canvasRef.current?.focus();
  };
  const startRef = useRef(start);
  startRef.current = start;

  // Keyboard: flippers, plunger, nudge, pause.
  useEffect(() => {
    const engine = engineRef.current;
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.closest("dialog"))) return;
      if (e.code === "F2" || ((e.code === "Enter" || e.code === "Space") && (engine.phase === "attract" || engine.phase === "over") && target?.tagName !== "BUTTON")) {
        startRef.current();
        e.preventDefault();
        return;
      }
      if (engine.phase === "attract" || engine.phase === "over") return;
      if (e.code === "KeyP" || e.code === "Escape" || e.code === "F3") {
        setPaused((p) => !p);
        e.preventDefault();
        return;
      }
      if (pausedRef.current) return;
      soundRef.current.unlock();
      loopRef.current?.sync();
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
      loopRef.current?.sync();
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
  // holding the right half pulls the plunger and letting go launches.
  const pointers = useRef(new Map<number, { side: 0 | 1; plunge: boolean }>());
  const onPointerDown = (e: React.PointerEvent) => {
    const engine = engineRef.current;
    if (engine.phase !== "play" || pausedRef.current) return;
    if ((e.target as HTMLElement).closest("button")) return;
    soundRef.current.unlock();
    loopRef.current?.sync();
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 0 | 1 = e.clientX - rect.left < rect.width / 2 ? 0 : 1;
    const plunge = side === 1 && engine.onPlunger;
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
    loopRef.current?.sync();
    if (p.plunge) engine.setPlunger(false);
    else if (![...pointers.current.values()].some((q) => q.side === p.side && !q.plunge)) engine.setFlipper(p.side, false);
  };

  const playing = hud.phase === "play" || hud.phase === "bonus";
  const ballShown = Math.min(hud.ball, BALLS_PER_GAME);
  const m = hud.mission;

  return (
    <div className="app">
      <nav className="menubar" aria-label="Game menu">
        <button type="button" onClick={start}>
          New game
        </button>
        <button type="button" aria-pressed={paused} onClick={() => playing && setPaused((p) => !p)}>
          {paused ? "Resume" : "Pause"}
        </button>
        <button type="button" aria-pressed={!muted} onClick={() => setMuted((v) => !v)}>
          Sound {muted ? "off" : "on"}
        </button>
        <button type="button" aria-pressed={music} onClick={() => setMusic((v) => !v)}>
          Music {music ? "on" : "off"}
        </button>
        {menu}
      </nav>
      <main className="window">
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
          {noWebGL && <p className="sheet">This browser can't draw the 3D table (WebGL is switched off).</p>}
          {hud.phase === "attract" && !noWebGL && (
            <div className="sheet">
              <h2>{GAME_TITLE}</h2>
              <p>Three balls. Complete missions to climb nine ranks.</p>
              <button type="button" className="btn" onClick={start} autoFocus>
                Start game
              </button>
              <p className="sheet-keys">Flippers: Z and / &nbsp; Launch: hold Space &nbsp; Nudge: X</p>
            </div>
          )}
          {hud.phase === "over" && (
            <div className="sheet" role="dialog" aria-labelledby="over-title">
              <h2 id="over-title">Game over</h2>
              <p className="sheet-score">{fmt.format(hud.score)}</p>
              <p>
                Rank reached: <strong>{RANKS[hud.rank]}</strong>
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
          {playing && !paused && (
            <button type="button" className="nudge" onClick={() => engineRef.current.nudge(0)}>
              Nudge
            </button>
          )}
          {playing && hud.waiting && !paused && <p className="touch-hint">Hold the right side, then let go to launch</p>}
        </div>

        <aside className="panel" aria-label="Scoreboard">
         <div className="panel-in">
          <div className="p-art">
            <TitleArt />
            <div className="p-ball">
              <span>BALL</span>
              <b>{ballShown}</b>
            </div>
          </div>
          <div className="p-score" aria-live="off">
            <b className="p-player" title="Player 1">
              1
            </b>
            <output className="p-digits">{fmt.format(hud.score)}</output>
          </div>
          <div className={`p-box p-message${hud.tilted ? " p-tilt" : ""}`} role="status">
            {hud.message}
          </div>
          <div className="p-box p-mission">
            <div className="p-mission-head">
              <strong>{m.title}</strong>
              {m.time !== null && (
                <span className={m.time <= 15 ? "p-time p-time-low" : "p-time"}>
                  {Math.floor(m.time / 60)}:{String(m.time % 60).padStart(2, "0")}
                </span>
              )}
            </div>
            <p>{m.detail}</p>
            <div className="p-rank">
              <span>{RANKS[hud.rank]}</span>
              <span className="p-pips" aria-label={`${hud.progress} of ${RING.n} towards the next rank`}>
                {Array.from({ length: RING.n }, (_, i) => (
                  <i key={i} className={i < hud.progress ? "on" : undefined} />
                ))}
              </span>
            </div>
          </div>
          <div className="p-board">{board}</div>
         </div>
        </aside>
      </main>
    </div>
  );
}
