import { GAME_TITLE } from "../title";

/** The picture at the top of the scoreboard: the title over a planet, a comet and a chrome ball. */
export function TitleArt() {
  return (
    <svg className="title-art" viewBox="0 0 320 200" role="img" aria-label={GAME_TITLE} preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="ta-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1766" />
          <stop offset="0.6" stopColor="#101c56" />
          <stop offset="1" stopColor="#060a22" />
        </linearGradient>
        <radialGradient id="ta-planet" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset="1" stopColor="#a63a2c" />
        </radialGradient>
        <radialGradient id="ta-ball" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#aab4cc" />
          <stop offset="1" stopColor="#2a3048" />
        </radialGradient>
        <linearGradient id="ta-title" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6c8" />
          <stop offset="0.5" stopColor="#ffc23a" />
          <stop offset="1" stopColor="#ff5fa8" />
        </linearGradient>
        <linearGradient id="ta-tail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#58c8ff" stopOpacity="0" />
          <stop offset="1" stopColor="#d8f4ff" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#ta-sky)" />
      {[[22, 30, 1.2], [60, 150, 0.9], [95, 22, 0.8], [140, 170, 1.1], [180, 36, 0.9], [210, 150, 0.7], [250, 20, 1.3], [300, 60, 0.9], [285, 120, 0.8], [40, 100, 0.7], [165, 120, 0.8], [118, 138, 0.6]].map(
        ([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={0.6 + (i % 3) * 0.15} />
        ),
      )}
      <g transform="translate(64 142) rotate(-20)">
        <ellipse rx="62" ry="15" fill="none" stroke="#ffd896" strokeWidth="5" opacity="0.55" />
        <circle r="34" fill="url(#ta-planet)" />
        <path d="M -62 0 A 62 15 0 0 0 62 0" fill="none" stroke="#ffe2aa" strokeWidth="5" />
      </g>
      <path d="M 120 118 Q 220 60 300 40" stroke="url(#ta-tail)" strokeWidth="7" fill="none" strokeLinecap="round" />
      <circle cx="300" cy="40" r="7" fill="#eaf8ff" />
      <text
        x="160" y="92" textAnchor="middle" fontSize="54" fontWeight="900" fontStyle="italic"
        fontFamily='system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
        fill="url(#ta-title)" stroke="#3a0d4a" strokeWidth="2.5" paintOrder="stroke" letterSpacing="2"
      >
        {GAME_TITLE.toUpperCase()}
      </text>
      <circle cx="168" cy="150" r="18" fill="url(#ta-ball)" />
      <ellipse cx="162" cy="143" rx="6" ry="3.5" fill="#fff" opacity="0.8" />
    </svg>
  );
}
