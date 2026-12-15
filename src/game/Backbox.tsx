/** The scoreboard's art and digital readouts, drawn in SVG. */

const SEGS: Record<string, [number, number, number, number]> = {
  a: [2, 0, 8, 2],
  b: [10, 2, 2, 8],
  c: [10, 12, 2, 8],
  d: [2, 20, 8, 2],
  e: [0, 12, 2, 8],
  f: [0, 2, 2, 8],
  g: [2, 10, 8, 2],
};
const DIGITS: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg",
  "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg",
};

/** A seven-segment readout. Unlit segments stay faintly visible, like real glass. */
export function SevenSeg({ value, digits, label }: { value: string; digits: number; label: string }) {
  const text = value.slice(-digits).padStart(digits, " ");
  const w = 16;
  return (
    <svg className="seg" viewBox={`0 0 ${digits * w} 24`} role="img" aria-label={label}>
      <g transform="skewX(-6) translate(2 1)">
        {[...text].map((ch, i) => {
          const on = DIGITS[ch] ?? "";
          return (
            <g key={i} transform={`translate(${i * w} 0)`}>
              {Object.entries(SEGS).map(([name, [x, y, sw, sh]]) => (
                <rect key={name} x={x} y={y} width={sw} height={sh} rx={0.8} className={on.includes(name) ? "seg-on" : "seg-off"} />
              ))}
            </g>
          );
        })}
      </g>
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
