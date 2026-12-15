/** The scoreboard's art and dot-matrix readouts, drawn in SVG. */

/** 5 by 7 dot-matrix glyphs, one string of five bits per row. */
const GLYPHS: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

/** A glowing dot-matrix number, right-aligned. Unlit dots stay faintly visible, like real glass. */
export function DotDigits({ value, digits }: { value: string; digits: number }) {
  const text = value.slice(-digits).padStart(digits, " ");
  const cell = 6;
  const dots: { x: number; y: number; on: boolean }[] = [];
  [...text].forEach((ch, i) => {
    const g = GLYPHS[ch];
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 5; c++) dots.push({ x: i * cell * 6 + c * cell + cell / 2, y: r * cell + cell / 2, on: !!g && g[r][c] === "1" });
  });
  return (
    <svg className="dots" viewBox={`0 0 ${digits * cell * 6 - cell} ${7 * cell}`} aria-hidden="true">
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={cell * 0.38} className={d.on ? "dot-on" : "dot-off"} />
      ))}
    </svg>
  );
}

/** Title art: a bell tower against the moon, with the game's name. */
export function BackboxArt() {
  return (
    <svg className="bb-art" viewBox="0 0 320 170" role="img" aria-label="Belfry Pinball">
      <defs>
        <linearGradient id="bb-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1033" />
          <stop offset="1" stopColor="#3a1d5c" />
        </linearGradient>
        <linearGradient id="bb-title" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe9a8" />
          <stop offset="0.55" stopColor="#e0a52e" />
          <stop offset="1" stopColor="#9a5a14" />
        </linearGradient>
        <radialGradient id="bb-moon" cx="0.4" cy="0.4" r="0.6">
          <stop offset="0" stopColor="#fff6d8" />
          <stop offset="1" stopColor="#d8c48c" />
        </radialGradient>
      </defs>
      <rect width="320" height="170" fill="url(#bb-sky)" />
      {[[20, 20], [60, 48], [110, 14], [280, 30], [300, 80], [240, 12], [150, 40], [30, 90]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 ? 1 : 1.6} fill="#e8e3ff" opacity="0.8" />
      ))}
      <circle cx="250" cy="58" r="30" fill="url(#bb-moon)" />
      <circle cx="240" cy="50" r="5" fill="#c9b47a" opacity="0.5" />
      {/* Tower */}
      <path d="M196 170 V78 L222 50 L248 78 V170 Z" fill="#120d22" />
      <path d="M210 112 V96 a12 12 0 0 1 24 0 V112 Z" fill="#ffb547" opacity="0.9" />
      <path d="M216 108 q6 -14 12 0 z" fill="#7a4a12" />
      <circle cx="222" cy="110" r="1.8" fill="#7a4a12" />
      <path d="M0 170 V142 Q60 128 120 146 T200 150 V170 Z" fill="#0a0716" />
      <text x="16" y="70" fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" fontWeight="900" fontStyle="italic"
        fontSize="54" fill="url(#bb-title)" stroke="#2a0f3e" strokeWidth="3" paintOrder="stroke">Belfry</text>
      <text x="22" y="100" fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" fontWeight="800"
        fontSize="22" letterSpacing="7" fill="#b9a6ff" stroke="#1a0a2e" strokeWidth="2" paintOrder="stroke">PINBALL</text>
    </svg>
  );
}
