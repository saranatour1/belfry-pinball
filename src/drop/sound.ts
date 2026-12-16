/**
 * Splitfall's sound: short synthesized effects and an original music loop, all made with the
 * Web Audio API at run time. There are no audio files. The audio context starts on the first
 * key press or tap, since browsers block sound before that.
 */
import type { GameEvent } from "./engine.ts";

const STORE = "splitfall-audio";

export interface AudioPrefs {
  music: boolean;
  sound: boolean;
}

export function loadPrefs(): AudioPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<AudioPrefs>;
    return { music: raw.music ?? true, sound: raw.sound ?? true };
  } catch {
    return { music: true, sound: true };
  }
}

function savePrefs(p: AudioPrefs) {
  try {
    localStorage.setItem(STORE, JSON.stringify(p));
  } catch {
    // Private mode or storage full: the choice lasts for this visit only.
  }
}

/** A, in Hz, and semitone steps from it. */
const A3 = 220;
const note = (semis: number) => A3 * 2 ** (semis / 12);

/**
 * The loop: eight bars at 112 bpm in A minor, two bars per chord. Each chord is its bass root and
 * the arpeggio's notes, as semitones from A3.
 */
const BPM = 112;
const STEP = 60 / BPM / 4; // a sixteenth note
const CHORDS: { bass: number; arp: number[] }[] = [
  { bass: -12, arp: [0, 3, 7, 12, 15, 12, 7, 3] }, // A minor
  { bass: -16, arp: [-4, 0, 3, 8, 12, 8, 3, 0] }, // F
  { bass: -21, arp: [-9, -5, -2, 3, 7, 3, -2, -5] }, // C, low
  { bass: -14, arp: [-2, 2, 5, 10, 14, 10, 5, 2] }, // G
];
/** Which sixteenths of a bar the arpeggio plays: a broken, off-kilter pattern. */
const ARP_HITS = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1];
/** The bass line's rhythm within a bar: 1 plays the root, 2 plays it an octave up. */
const BASS_HITS = [1, 0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 1, 0, 2, 0, 0];

export class Sound {
  prefs: AudioPrefs = loadPrefs();
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private arpBus!: GainNode;
  private hatBus!: GainNode;
  private noise!: AudioBuffer;
  private timer = 0;
  private nextStep = 0;
  private step = 0;
  private last = new Map<string, number>();
  /** Turned up while the ball is live, down while aiming. */
  private intensity = 0.4;

  /** Call from a user gesture. Creates the context the first time, and resumes it after. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      // A gentle limiter so a pile of hits never clips.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = this.prefs.sound ? 0.55 : 0;
      this.sfx.connect(this.master);
      this.music = ctx.createGain();
      this.music.gain.value = this.prefs.music ? 0.32 : 0;
      this.music.connect(this.master);
      this.arpBus = ctx.createGain();
      this.arpBus.gain.value = this.intensity;
      this.arpBus.connect(this.music);
      this.hatBus = ctx.createGain();
      this.hatBus.gain.value = 0;
      this.hatBus.connect(this.music);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.nextStep = ctx.currentTime + 0.1;
      this.timer = window.setInterval(() => this.schedule(), 25);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** Pause everything while the tab is hidden. */
  setHidden(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setMusic(on: boolean) {
    this.prefs = { ...this.prefs, music: on };
    savePrefs(this.prefs);
    if (this.ctx) this.music.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.08);
  }

  setSound(on: boolean) {
    this.prefs = { ...this.prefs, sound: on };
    savePrefs(this.prefs);
    if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.03);
  }

  /** The ball is live: bring in the hats and the full arpeggio. */
  setLive(live: boolean) {
    const v = live ? 1 : 0.4;
    if (v === this.intensity) return;
    this.intensity = v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.arpBus.gain.setTargetAtTime(v, t, 0.4);
    this.hatBus.gain.setTargetAtTime(live ? 1 : 0, t, 0.4);
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  // ---------- Music ----------

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    // Skip ahead after a long stall instead of playing a burst of late notes.
    if (this.nextStep < ctx.currentTime - 0.2) this.nextStep = ctx.currentTime + 0.05;
    while (this.nextStep < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextStep);
      this.step = (this.step + 1) % (16 * 8);
      this.nextStep += STEP;
    }
  }

  private playStep(step: number, t: number) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    // Kick on the beat; drops out on the last beat of every second bar, for a breath.
    if (s % 4 === 0 && !(bar % 2 === 1 && s === 12)) this.kick(t);
    // Hats on the off-beats, only while the ball is live.
    if (s % 4 === 2) this.hat(t, 0.5);
    else if (s % 2 === 1) this.hat(t, 0.18);
    // Clap on beats two and four.
    if (s === 4 || s === 12) this.clap(t);
    const bh = BASS_HITS[s];
    if (bh) this.bass(t, note(chord.bass + (bh === 2 ? 12 : 0)));
    if (ARP_HITS[s]) this.arp(t, note(chord.arp[s % chord.arp.length] + 12), s);
    // A soft pad holds each chord for its two bars.
    if (s === 0 && bar % 2 === 0) this.pad(t, chord.arp.slice(0, 3).map((n) => note(n)), STEP * 32);
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.24);
  }

  private hat(t: number, vol: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(hp).connect(g).connect(this.hatBus);
    src.start(t, Math.random() * 0.5, 0.05);
  }

  private clap(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1500;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    src.connect(bp).connect(g).connect(this.hatBus);
    src.start(t, Math.random() * 0.5, 0.15);
  }

  private bass(t: number, f: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + STEP * 2.6);
    o.connect(lp).connect(g).connect(this.music);
    o.start(t);
    o.stop(t + STEP * 3);
  }

  private arp(t: number, f: number, s: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    // The filter opens and closes over each bar, so the line breathes.
    lp.frequency.value = 1200 + Math.sin((s / 16) * Math.PI * 2) * 700;
    lp.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + STEP * 1.4);
    o.connect(lp).connect(g).connect(this.arpBus);
    // A quiet echo, a dotted eighth later.
    const echo = ctx.createGain();
    echo.gain.value = 0.3;
    const dl = ctx.createDelay(1);
    dl.delayTime.value = STEP * 3;
    g.connect(dl).connect(echo).connect(this.arpBus);
    o.start(t);
    o.stop(t + STEP * 1.6);
  }

  private pad(t: number, fs: number[], dur: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.8);
    g.gain.setValueAtTime(0.05, t + dur - 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    lp.connect(g).connect(this.music);
    for (const f of fs) {
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }

  // ---------- Effects ----------

  /** A pitched blip with a pitch slide and a quick fade. */
  private tone(f: number, dur: number, opts: { type?: OscillatorType; to?: number; vol?: number; at?: number } = {}) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.at ?? 0);
    const o = ctx.createOscillator();
    o.type = opts.type ?? "sine";
    o.frequency.setValueAtTime(f, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(opts.vol ?? 0.3, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A burst of filtered noise. */
  private hiss(dur: number, opts: { type?: BiquadFilterType; f?: number; to?: number; q?: number; vol?: number; at?: number } = {}) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const fl = ctx.createBiquadFilter();
    fl.type = opts.type ?? "bandpass";
    fl.frequency.setValueAtTime(opts.f ?? 2000, t);
    if (opts.to) fl.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    fl.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.vol ?? 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(fl).connect(g).connect(this.sfx);
    src.start(t, Math.random() * 0.4, dur + 0.05);
  }

  /** A run of notes, for fanfares. */
  private run(semis: number[], gap: number, type: OscillatorType, vol: number, len = 0.22) {
    semis.forEach((n, i) => this.tone(note(n), len, { type, vol, at: i * gap }));
  }

  /** Too many of the same sound at once turns to mush: allow each one only so often. */
  private ok(key: string, gap: number) {
    const now = this.ctx!.currentTime;
    if (now - (this.last.get(key) ?? -1) < gap) return false;
    this.last.set(key, now);
    return true;
  }

  /** Play the sound for a game event. `meter` is the glue struggle, 0 to 1. */
  play(ev: GameEvent, meter = 0) {
    if (!this.ctx || this.ctx.state !== "running" || !this.prefs.sound) return;
    const loud = (speed: number) => Math.min(1, 0.25 + speed / 900);
    switch (ev.type) {
      case "drop":
        this.tone(160, 0.18, { to: 90, vol: 0.4 });
        this.tone(660, 0.08, { type: "triangle", vol: 0.15, at: 0.02 });
        break;
      case "hit":
        if (!this.ok("hit" + ev.kind, 0.04)) return;
        if (ev.kind === "steel") {
          this.tone(880, 0.25, { vol: 0.16 * loud(ev.speed) });
          this.tone(1243, 0.18, { vol: 0.1 * loud(ev.speed) });
        } else if (ev.kind === "kick") {
          this.tone(220, 0.12, { type: "triangle", to: 520, vol: 0.32 * loud(ev.speed) });
        } else {
          this.tone(420 + Math.random() * 60, 0.06, { type: "square", vol: 0.12 * loud(ev.speed) });
          this.hiss(0.04, { f: 3000, vol: 0.15 * loud(ev.speed) });
        }
        break;
      case "crack":
        this.hiss(0.18, { type: "highpass", f: 2400, vol: 0.32 });
        this.tone(740, 0.1, { type: "square", to: 370, vol: 0.12 });
        break;
      case "bumper":
        if (!this.ok("bumper", 0.05)) return;
        this.tone(520, 0.22, { to: 260, vol: 0.35 });
        this.tone(1040, 0.08, { type: "triangle", vol: 0.1 });
        break;
      case "rope":
        if (!this.ok("rope", 0.08)) return;
        this.tone(180, 0.3, { type: "triangle", to: 120, vol: 0.25 * loud(ev.speed) });
        break;
      case "paddle":
        if (!this.ok("paddle", 0.05)) return;
        this.hiss(0.06, { type: "lowpass", f: 900, vol: 0.4 * loud(ev.speed) });
        this.tone(110, 0.08, { vol: 0.3 * loud(ev.speed) });
        break;
      case "gate":
        this.tone(500, 0.16, { type: "triangle", to: 1400, vol: 0.2 });
        this.tone(1400, 0.16, { type: "triangle", to: 500, vol: 0.14, at: 0.14 });
        break;
      case "drain":
        this.tone(420, 0.9, { type: "sawtooth", to: 60, vol: 0.18 });
        this.hiss(0.6, { type: "lowpass", f: 1200, to: 200, vol: 0.2 });
        break;
      case "wave":
        this.run([0, 4, 7, 12, 16, 19, 24], 0.07, "square", 0.12);
        break;
      case "over":
        this.run([12, 8, 5, 3, 0], 0.16, "triangle", 0.22, 0.4);
        break;
      case "fx":
        this.fx(ev.name, meter);
        break;
    }
  }

  private fx(name: Extract<GameEvent, { type: "fx" }>["name"], meter: number) {
    switch (name) {
      case "glue":
        // A wet squelch: noise sweeping down through a resonant filter, and a sagging low note.
        this.hiss(0.45, { type: "lowpass", f: 2200, to: 160, q: 9, vol: 0.45 });
        this.tone(140, 0.4, { to: 70, vol: 0.3 });
        break;
      case "mash":
        // Each press pops a little higher as the struggle builds.
        this.tone(200 + meter * 500, 0.06, { type: "square", vol: 0.08 });
        this.hiss(0.05, { type: "bandpass", f: 500 + meter * 1500, q: 6, vol: 0.18 });
        break;
      case "free":
        this.hiss(0.2, { type: "highpass", f: 1200, vol: 0.35 });
        this.tone(300, 0.3, { type: "triangle", to: 1500, vol: 0.28 });
        this.run([12, 19, 24], 0.06, "square", 0.08, 0.12);
        break;
      case "ramp":
        this.tone(300, 0.45, { type: "sawtooth", to: 1800, vol: 0.1 });
        this.run([7, 12, 16], 0.08, "triangle", 0.16, 0.18);
        break;
      case "vault":
        this.tone(90, 0.8, { type: "sawtooth", to: 140, vol: 0.14 });
        break;
      case "vaultOut":
        this.hiss(0.35, { type: "bandpass", f: 400, to: 3000, q: 2, vol: 0.4 });
        this.tone(140, 0.25, { to: 600, vol: 0.25 });
        break;
      case "letter":
        this.tone(note(24), 0.5, { vol: 0.18 });
        this.tone(note(36), 0.3, { vol: 0.06 });
        break;
      case "split":
        this.run([12, 15, 19, 24, 27, 31, 36], 0.06, "square", 0.12, 0.3);
        break;
      case "target":
        this.tone(1000, 0.05, { type: "square", vol: 0.12 });
        this.tone(1500, 0.05, { type: "square", vol: 0.1, at: 0.05 });
        break;
      case "extra":
        this.run([0, 7, 12, 7, 12, 19, 24], 0.09, "triangle", 0.2, 0.25);
        break;
      case "spin":
        if (!this.ok("spin", 0.03)) return;
        for (let i = 0; i < 4; i++) this.tone(1800, 0.02, { type: "square", vol: 0.05, at: i * 0.035 });
        break;
      case "shoot":
        this.hiss(0.25, { type: "bandpass", f: 300, to: 2500, q: 1.5, vol: 0.35 });
        break;
    }
  }
}
