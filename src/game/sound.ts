import type { GameEvent } from "./engine";

/** Synthesized sound with the Web Audio API: no files, no packages. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;

  /** Browsers only allow audio after a user gesture: call this from one. */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    } else if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private ready() {
    return this.enabled && this.ctx !== null && this.ctx.state === "running";
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** A struck bell: a few inharmonic partials that ring and fade at different rates. */
  private bell(base: number, gain = 0.2, delay = 0) {
    const partials: [number, number, number][] = [
      [0.5, 0.5, 1.6], // hum
      [1, 1, 1.2], // strike note
      [1.19, 0.45, 0.8], // minor third that makes it sound like a bell
      [1.5, 0.35, 0.6],
      [2.0, 0.3, 0.5],
      [2.74, 0.18, 0.3],
    ];
    for (const [ratio, level, dur] of partials) this.tone(base * ratio, dur, "sine", gain * level, undefined, delay);
  }

  play(e: GameEvent) {
    if (!this.ready()) return;
    switch (e.kind) {
      case "flip":
        this.tone(95, 0.06, "square", 0.08, 60);
        break;
      case "bell":
        this.bell([659, 784, 523][e.i], 0.22);
        break;
      case "sling":
        // A sharp snap: the kicker coil firing.
        this.tone(520, 0.05, "square", 0.12, 140);
        this.tone(90, 0.09, "sine", 0.14, 50);
        break;
      case "thud":
        this.tone(70 + 50 * e.strength, 0.08, "sine", 0.05 + 0.12 * e.strength, 45);
        break;
      case "lane":
        this.tone(880 + e.i * 110, 0.12, "triangle", 0.12);
        break;
      case "lanesDone":
        [523, 659, 784, 1047].forEach((f, i) => this.bell(f, 0.12, i * 0.12));
        break;
      case "drop":
        this.tone(330, 0.1, "square", 0.08, 160);
        break;
      case "bank":
        [392, 494, 587].forEach((f, i) => this.tone(f, 0.2, "triangle", 0.14, undefined, i * 0.08));
        break;
      case "saucer":
        if (e.jackpot) [262, 330, 392, 523, 659].forEach((f, i) => this.bell(f, 0.16, i * 0.16));
        else this.tone(196, 0.35, "triangle", 0.16, 392);
        break;
      case "launch":
        this.tone(140, 0.25, "sawtooth", 0.06, 420);
        break;
      case "save":
        this.tone(660, 0.12, "triangle", 0.12);
        this.tone(990, 0.2, "triangle", 0.12, undefined, 0.1);
        break;
      case "drain":
        this.tone(330, 0.5, "triangle", 0.12, 110);
        break;
      case "hour":
        for (let i = 0; i < 4; i++) this.bell(392, 0.14, i * 0.35);
        break;
      case "multiball":
        break;
      case "mission":
        if (e.started) [392, 523, 659].forEach((f, i) => this.tone(f, 0.18, "square", 0.08, undefined, i * 0.09));
        else [523, 659, 784, 1047, 1319].forEach((f, i) => this.bell(f, 0.13, i * 0.1));
        break;
      case "extraBall":
        [659, 880, 1175].forEach((f, i) => this.tone(f, 0.22, "triangle", 0.14, undefined, i * 0.1));
        break;
      case "orbit":
        this.tone(300, 0.3, "sine", 0.1, 900);
        break;
      case "skill":
        [784, 988, 1175, 1568].forEach((f, i) => this.bell(f, 0.12, i * 0.07));
        break;
      case "select":
        this.tone(440 + e.i * 110, 0.14, "square", 0.08);
        break;
      case "missionFail":
        this.tone(392, 0.5, "sawtooth", 0.06, 98);
        break;
      case "chapelLevel":
        for (let i = 0; i < e.level; i++) this.tone(330 * 2 ** (i / 4), 0.12, "triangle", 0.12, undefined, i * 0.08);
        break;
      case "nudge":
        this.tone(60, 0.12, "sine", 0.18, 40);
        break;
      case "tiltWarn":
        this.tone(180, 0.25, "square", 0.08);
        break;
      case "tilt":
        this.tone(160, 0.9, "sawtooth", 0.1, 60);
        break;
      case "gameOver":
        [392, 330, 262, 196].forEach((f, i) => this.bell(f, 0.14, i * 0.3));
        break;
    }
  }
}
