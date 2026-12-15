import type { GameEvent } from "./engine.ts";

/**
 * All sound is synthesized with the Web Audio API: no files, no packages. Effects, the rolling
 * ball and the music each have their own volume, so music can be switched off on its own.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private musicTimer = 0;
  private nextNote = 0;
  private step = 0;
  enabled = true;
  musicOn = true;
  private musicWanted = false;

  /** Browsers only allow audio after a user gesture: call this from one. */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = 0.8;
      this.sfx.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.22;
      this.musicBus.connect(this.master);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      // The rolling ball: looped noise through a band-pass filter, louder and brighter with speed.
      const roll = ctx.createBufferSource();
      roll.buffer = this.noise;
      roll.loop = true;
      this.rollFilter = ctx.createBiquadFilter();
      this.rollFilter.type = "bandpass";
      this.rollFilter.frequency.value = 300;
      this.rollFilter.Q.value = 1.2;
      this.rollGain = ctx.createGain();
      this.rollGain.gain.value = 0;
      roll.connect(this.rollFilter).connect(this.rollGain).connect(this.sfx);
      roll.start();
    } else if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private ready() {
    return this.enabled && this.ctx !== null && this.ctx.state === "running";
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.02);
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, 0.05);
  }

  /** Called every frame with the fastest ball's speed (table units per second). */
  roll(speed: number, onWire: boolean, rolling: boolean) {
    if (!this.ctx || !this.rollGain || !this.rollFilter) return;
    const t = this.ctx.currentTime;
    const k = rolling ? Math.min(1, speed / 1800) : 0;
    this.rollGain.gain.setTargetAtTime(this.enabled ? k * (onWire ? 0.35 : 0.22) : 0, t, 0.05);
    this.rollFilter.frequency.setTargetAtTime(onWire ? 1800 + k * 2200 : 180 + k * 520, t, 0.05);
    this.rollFilter.Q.setTargetAtTime(onWire ? 6 : 1.2, t, 0.05);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0, bus = this.sfx) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(bus!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** A burst of filtered noise: clacks, snaps and solenoid hits. */
  private hit(freq: number, dur: number, gain: number, type: BiquadFilterType = "bandpass", delay = 0, q = 1, bus = this.sfx) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(env).connect(bus!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private arp(notes: number[], gap: number, type: OscillatorType = "square", gain = 0.09, len = 0.14) {
    notes.forEach((f, i) => this.tone(f, len, type, gain, undefined, i * gap));
  }

  play(e: GameEvent) {
    if (e.kind === "start") {
      this.musicWanted = true;
      this.startMusic(0.9);
    } else if (e.kind === "gameOver") {
      this.musicWanted = false;
      this.stopMusic();
    }
    if (!this.ready()) return;
    switch (e.kind) {
      case "flip":
        // Solenoid: a sharp click and a low thunk.
        this.hit(2400, 0.03, 0.25, "highpass");
        this.tone(110, 0.07, "sine", 0.35, 55);
        break;
      case "bumper":
        // Pop bumper: a hard thump with an electronic zap on top.
        this.tone(150, 0.09, "sine", 0.5, 50);
        this.hit(1600, 0.04, 0.35, "bandpass", 0, 2);
        this.tone([880, 990, 1175, 1320, 1480][e.i % 5], 0.09, "square", 0.08, [440, 495, 587, 660, 740][e.i % 5], 0.01);
        break;
      case "sling":
        this.hit(3000, 0.05, 0.45, "highpass");
        this.tone(90, 0.1, "sine", 0.4, 45);
        this.tone(620, 0.06, "square", 0.06, 300);
        break;
      case "thud":
        this.tone(70 + 60 * e.strength, 0.07, "sine", 0.08 + 0.25 * e.strength, 40);
        this.hit(900, 0.03, 0.1 * e.strength, "bandpass");
        break;
      case "gate":
        this.hit(4200, 0.03, 0.12, "bandpass", 0, 6);
        break;
      case "lane":
        this.tone(1320, 0.06, "square", 0.08);
        this.tone(1760, 0.08, "square", 0.08, undefined, 0.06);
        break;
      case "inlane":
        this.tone(990, 0.07, "triangle", 0.1, 1320);
        break;
      case "outlane":
        this.tone(500, 0.25, "sawtooth", 0.07, 180);
        break;
      case "lanesDone":
        this.arp([523, 659, 784, 1047, 1319], 0.07);
        break;
      case "target":
        this.hit(1500, 0.05, 0.35, "bandpass", 0, 3);
        this.tone(700 + e.i * 120, 0.1, "square", 0.07, 500 + e.i * 120);
        break;
      case "drop":
        this.hit(1200, 0.06, 0.4, "bandpass", 0, 3);
        this.tone(400, 0.12, "square", 0.07, 150);
        break;
      case "bankDone":
      case "dropsDone":
        this.arp([392, 494, 587, 784], 0.08, "sawtooth", 0.07);
        break;
      case "spin":
        this.tone(1500, 0.03, "square", 0.05);
        this.hit(5000, 0.02, 0.08, "highpass");
        break;
      case "orbit":
        this.tone(300, 0.35, "sawtooth", 0.06, 1200);
        this.arp([659, 880, 1109], 0.06, "triangle", 0.1);
        break;
      case "rampEnter":
        this.tone(200, 0.45, "triangle", 0.1, 700);
        break;
      case "ramp":
        this.arp([784, 1047, 1319].map((f) => f * 2 ** (Math.min(e.combo, 5) / 12)), 0.07, "square", 0.09);
        break;
      case "rampFail":
        this.tone(500, 0.4, "triangle", 0.08, 150);
        break;
      case "dockIn":
        this.tone(80, 0.2, "sine", 0.45, 40);
        this.arp([330, 415, 494], 0.09, "triangle", 0.1, 0.2);
        break;
      case "dockOut":
        this.tone(70, 0.12, "sine", 0.5, 160);
        this.hit(700, 0.08, 0.3, "bandpass", 0, 2);
        break;
      case "kickback":
        // The kicker fires: a hard knock and a rising zip.
        this.tone(60, 0.14, "sine", 0.6, 30);
        this.hit(2000, 0.05, 0.45, "highpass");
        this.tone(300, 0.25, "sawtooth", 0.09, 1500);
        break;
      case "launch":
        // The spring lets go: a boing and a rush of air.
        this.tone(140 + 120 * e.power, 0.3, "triangle", 0.25, 420);
        this.hit(800, 0.35, 0.2, "lowpass");
        break;
      case "serve":
        // The trough kicks a ball out under the apron.
        this.tone(65, 0.18, "sine", 0.45, 40);
        this.hit(600, 0.08, 0.2, "bandpass", 0, 2);
        break;
      case "loaded":
        this.hit(2200, 0.04, 0.2, "bandpass", 0, 4);
        this.tone(95, 0.06, "sine", 0.2, 60);
        break;
      case "save":
        this.arp([660, 990, 1320], 0.08, "triangle", 0.12);
        break;
      case "drain":
        this.tone(440, 0.8, "sawtooth", 0.07, 70);
        this.tone(330, 0.8, "square", 0.04, 55, 0.1);
        break;
      case "bonusTick":
        this.tone(1100, 0.05, "square", 0.07);
        this.tone(1500, 0.05, "square", 0.07, undefined, 0.07);
        break;
      case "bonusTotal":
        this.arp([523, 784, 1047, 1568], 0.06, "square", 0.08, 0.25);
        break;
      case "multiball":
        for (let i = 0; i < 6; i++) this.tone(600, 0.12, "square", 0.07, 1200, i * 0.13);
        break;
      case "jackpot":
        this.arp([523, 659, 784, 1047, 1319, 1568, 2093], 0.06, "square", 0.1, 0.2);
        break;
      case "missionSelect":
        this.tone(660, 0.1, "square", 0.08);
        this.tone(990, 0.12, "square", 0.08, undefined, 0.08);
        break;
      case "missionStart":
        this.arp([392, 523, 659, 784], 0.09, "square", 0.09, 0.16);
        break;
      case "missionStep":
        this.arp([784, 988], 0.07, "triangle", 0.1);
        break;
      case "missionDone":
        this.arp([523, 659, 784, 1047, 784, 1047, 1319], 0.08, "square", 0.1, 0.18);
        break;
      case "missionFail":
        this.arp([392, 370, 349, 330], 0.16, "sawtooth", 0.06, 0.2);
        break;
      case "rankUp":
        this.arp([523, 523, 784, 784, 1047, 1319, 1568], 0.11, "square", 0.1, 0.22);
        this.arp([262, 262, 392, 392, 523, 659, 784], 0.11, "triangle", 0.1, 0.22);
        break;
      case "extraLit":
        this.arp([880, 1109, 1319], 0.08, "triangle", 0.1);
        break;
      case "extraBall":
        this.arp([659, 880, 1175, 1760], 0.09, "triangle", 0.14, 0.2);
        break;
      case "skill":
        this.arp([784, 988, 1175, 1568, 1976], 0.06, "square", 0.1, 0.18);
        break;
      case "nudge":
        this.tone(55, 0.15, "sine", 0.5, 35);
        this.hit(300, 0.1, 0.25, "lowpass");
        break;
      case "tiltWarn":
        this.tone(140, 0.3, "square", 0.12);
        break;
      case "tilt":
        this.tone(120, 1.2, "sawtooth", 0.15, 60);
        break;
      case "start":
        // Start-up fanfare; the music comes in underneath it.
        this.arp([392, 523, 659, 784, 1047, 784, 1047, 1319], 0.085, "square", 0.1, 0.2);
        this.arp([196, 262, 330, 392, 523, 392, 523, 659], 0.085, "triangle", 0.1, 0.2);
        break;
      case "gameOver":
        this.arp([784, 659, 523, 392, 262], 0.18, "square", 0.1, 0.3);
        break;
    }
  }

  // ---------- music: an original looping tune, scheduled a little ahead of time ----------

  /** Eight bars: A minor, F, C, G, A minor, F, D minor, E. Semitones above A2. */
  private static CHORDS: number[][] = [
    [0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5],
    [0, 3, 7], [-4, 0, 3], [5, 8, 12], [-5, -1, 2],
  ];
  /** The tune, in eighth notes, as semitones above A4. null is a rest. */
  private static TUNE: (number | null)[][] = [
    [7, null, null, 5, 7, null, 0, null],
    [3, null, null, 0, 3, null, -4, null],
    [7, null, null, 5, 3, null, -2, null],
    [5, null, null, 2, 5, null, -2, null],
    [12, null, 10, 7, null, null, 5, 7],
    [null, 3, null, 0, 3, null, 5, null],
    [8, null, 7, 5, null, null, 0, null],
    [2, null, null, -1, 2, null, 7, null],
  ];

  private startMusic(delay = 0.1) {
    if (!this.ctx || this.musicTimer) return;
    this.nextNote = this.ctx.currentTime + delay;
    this.step = 0;
    this.musicTimer = window.setInterval(() => this.schedule(), 50);
  }

  private stopMusic() {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    this.musicTimer = 0;
  }

  /** Pause the music with the game (for example when the tab is hidden). */
  pauseMusic(paused: boolean) {
    if (paused) this.stopMusic();
    else if (this.musicWanted) this.startMusic();
  }

  private schedule() {
    const ctx = this.ctx!;
    if (ctx.state !== "running") return;
    const sixteenth = 60 / 122 / 4;
    if (this.nextNote < ctx.currentTime) this.nextNote = ctx.currentTime + 0.05;
    while (this.nextNote < ctx.currentTime + 0.15) {
      this.note(this.step, this.nextNote - ctx.currentTime);
      this.nextNote += sixteenth;
      this.step = (this.step + 1) % 256;
    }
  }

  private note(step: number, delay: number) {
    if (delay < 0) return;
    const hz = (semi: number, oct = 0) => 110 * 2 ** (semi / 12 + oct);
    const bar = Math.floor(step / 16) % 8;
    const second = step >= 128; // the second time round adds the harmony and busier drums
    const chord = Sound.CHORDS[bar];
    const s = step % 16;
    const bus = this.musicBus;
    // Bass on the eighths, jumping an octave on the off-beats.
    if (s % 2 === 0) this.tone(hz(chord[0], s % 4 === 2 ? 0 : -1), 0.17, "square", 0.1, undefined, delay, bus);
    // Arpeggio climbing through the chord.
    const idx = [0, 1, 2, 1, 0, 1, 2, 3][s % 8];
    this.tone(hz(idx === 3 ? chord[0] + 12 : chord[idx], 1), 0.09, "triangle", 0.06, undefined, delay, bus);
    // The tune.
    if (s % 2 === 0) {
      const n = Sound.TUNE[bar][s / 2];
      if (n !== null) {
        this.tone(hz(n, 2), 0.24, "square", 0.05, undefined, delay, bus);
        if (second) this.tone(hz(n, 1), 0.2, "triangle", 0.05, undefined, delay, bus);
      }
    }
    // Drums: kick, snare and hats.
    if (s === 0 || s === 8 || (second && s === 10)) this.tone(120, 0.12, "sine", 0.3, 45, delay, bus);
    if (s === 4 || s === 12) this.hit(1800, 0.12, 0.16, "bandpass", delay, 0.8, bus);
    if (s % 2 === 0 || (second && s % 4 === 3)) this.hit(8000, 0.03, 0.05, "highpass", delay, 1, bus);
  }
}
