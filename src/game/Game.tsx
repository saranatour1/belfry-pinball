import { useEffect, useRef, useState, type ReactNode } from "react";
import { BALLS_PER_GAME, Engine, RANKS, type Phase } from "./engine";
import { createLoop } from "./loop";
import { Panel, PANEL_H, PANEL_W } from "./panel";
import { TableView, VIEW_H, VIEW_W } from "./render";
import { Sound } from "./sound";
import { RING } from "./table";

const fmt = new Intl.NumberFormat();
const LEFT_KEYS = new Set(["KeyZ", "ArrowLeft", "ShiftLeft", "ControlLeft"]);
const RIGHT_KEYS = new Set(["Slash", "ArrowRight", "ShiftRight", "ControlRight", "KeyM"]);
const PLUNGE_KEYS = new Set(["Space", "ArrowDown", "Enter"]);
const NUDGE_KEYS: Record<string, number> = { KeyX: -1, ArrowUp: 0, Period: 1 };

// The lean of the table: how far it tips back, and how close the eye is.
const TILT = 24;
const EYE = 1.6;
const STRETCH = 1;
const SEEN = (Math.cos((TILT * Math.PI) / 180) * STRETCH * EYE) / (EYE + Math.sin((TILT * Math.PI) / 180) * STRETCH);
/** The table is drawn small and shown with hard pixels, like a render from the 90s. */

type Hud = { score: number; ball: number; phase: Phase; waiting: boolean; rank: number; message: string };

export function GameView({
  onGameEnd,
  afterGame,
  menu,
}: {
  onGameEnd: (game: { score: number; bells: number }) => void;
  afterGame: ReactNode;
  menu: ReactNode;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine>(null as unknown as Engine);
  if (!engineRef.current) engineRef.current = new Engine();
  const soundRef = useRef<Sound>(null as unknown as Sound);
  if (!soundRef.current) soundRef.current = new Sound();
  const loopRef = useRef<ReturnType<typeof createLoop> | null>(null);
  const endRef = useRef(onGameEnd);
  endRef.current = onGameEnd;
  const [hud, setHud] = useState<Hud>({ score: 0, ball: 1, phase: "attract", waiting: false, rank: 0, message: "" });
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [muted, setMuted] = useState(false);
  const [music, setMusic] = useState(true);
  const [box, setBox] = useState({ w: 400, h: 780 });

  useEffect(() => soundRef.current.setEnabled(!muted), [muted]);
  useEffect(() => soundRef.current.setMusic(music), [music]);
  useEffect(() => soundRef.current.pauseMusic(paused), [paused]);

  // Size the table to the stage: as large as fits once it is leaning back.
  useEffect(() => {
    const stage = stageRef.current!;
    const fit = () => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const cw = Math.max(120, Math.min(w * 0.98, (h * 0.97) / (SEEN * (VIEW_H / VIEW_W))));
      setBox({ w: cw, h: cw * (VIEW_H / VIEW_W) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const view = new TableView(canvasRef.current!);
    const panel = new Panel(panelRef.current!);
    view.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const engine = engineRef.current;
    const sound = soundRef.current;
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
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        view.resize(Math.min(2.4, (canvasRef.current!.clientWidth * dpr) / VIEW_W));
        panel.resize((panelRef.current!.clientWidth * dpr) / PANEL_W);
        view.draw(engine);
        const idle = engine.phase === "attract" || engine.phase === "over";
        const q = engine.questText;
        const attract = ["PRESS ENTER TO START", "THREE BALLS", "FINISH QUESTS TO RISE IN RANK", "Z AND / FLIP - SPACE LAUNCHES"];
        panel.draw({
          ball: Math.min(engine.ballNo, BALLS_PER_GAME),
          score: engine.score,
          message: pausedRef.current ? "GAME PAUSED" : engine.message || (idle ? attract[Math.floor(engine.time / 2.5) % attract.length] : engine.idleText),
          questTitle: q.title,
          questLines: q.lines,
          rank: idle && engine.score === 0 ? "" : RANKS[engine.rank],
          seats: engine.seats,
          seatsOf: RING.n,
          time: engine.time,
        });
        let fastest = 0;
        let onWire = false;
        for (const b of engine.balls) {
          const v = b.mode === "rail" ? Math.abs(b.sv) : b.mode === "free" ? Math.hypot(b.vx, b.vy) : 0;
          if (v > fastest) {
            fastest = v;
            onWire = b.mode === "rail";
          }
        }
        sound.roll(fastest, onWire, engine.phase === "play" && !pausedRef.current);
        const next: Hud = { score: engine.score, ball: engine.ballNo, phase: engine.phase, waiting: engine.onPlunger, rank: engine.rank, message: engine.message };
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

  useEffect(() => {
    const engine = engineRef.current;
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.closest?.("dialog"))) return;
      const idle = engine.phase === "attract" || engine.phase === "over";
      if (e.code === "F2" || ((e.code === "Enter" || e.code === "Space") && idle && target?.tagName !== "BUTTON")) {
        startRef.current();
        e.preventDefault();
        return;
      }
      if (idle) {
        // The flippers still work on an idle table, as they do on a real one.
        if (LEFT_KEYS.has(e.code)) engine.setFlipper(0, true);
        else if (RIGHT_KEYS.has(e.code)) engine.setFlipper(1, true);
        return;
      }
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
          ref={stageRef}
          className="stage"
          style={{ perspective: `${box.h * EYE}px` }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <canvas
            ref={canvasRef}
            className="table"
            style={{ width: box.w, height: box.h, marginLeft: -box.w / 2, transform: `rotateX(${TILT}deg) scaleY(${STRETCH})` }}
            tabIndex={0}
            role="img"
            aria-label={`Pinball table. Score ${fmt.format(hud.score)}, ball ${ballShown} of ${BALLS_PER_GAME}.`}
          />
          <p className="strip" aria-hidden="true">
            <span>Ball {ballShown}</span>
            <b>{fmt.format(hud.score)}</b>
            <span>{hud.message || RANKS[hud.rank]}</span>
          </p>
          {hud.phase === "attract" && (
            <button type="button" className="btn start" onClick={start} autoFocus>
              Start game
            </button>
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
          <canvas ref={panelRef} className="panel-canvas" style={{ aspectRatio: `${PANEL_W} / ${PANEL_H}` }} role="img" aria-label={`Score ${fmt.format(hud.score)}. ${hud.message}`} />
        </aside>
      </main>
    </div>
  );
}
