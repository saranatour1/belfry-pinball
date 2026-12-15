# Pinball (working title)

An original 3D pinball table in the browser. Each ball is served from the trough into the plunger lane; pull back and launch. Hit a drop target to pick a mission, shoot the saucer to accept it, and finish it before time runs out to climb nine ranks. There are three pop bumpers, a wire ramp, a left orbit, top lanes that raise the bonus multiplier, a skill shot, saucer levels, multiball, ball save, nudge and tilt. Each drained ball counts up its bonus before the next one is served. Scores go to a public high score board. The name lives in `src/title.ts` until the game gets a real one.

- Frontend: Vite + React. The table is a tilted 3D scene in Three.js (90s-style Phong shading, shadows, bloom on lit inserts), with a 2D canvas fallback where WebGL is missing. Its own small physics engine, Web Audio sound effects, a rolling-ball sound and an original synthesized music loop, and a bevelled black scoreboard with dot-matrix score, message and mission readouts. Keyboard, mouse and touch controls; honours reduced motion.
- Backend: Convex, with Convex Auth (username + passkey) plus guest names, the aggregate component for the board, the rate limiter, and the static hosting component for the site itself.

## Controls

- Flippers: `Z` and `/`, the arrow keys, or tap the left or right half of the table
- Launch: hold `Space` or `↓` and let go, or hold the right half of the table
- Nudge: `X`, `↑` or `.`, or the Nudge button
- Pause: `P` or `Esc`

## Develop

```bash
npm install
npx convex dev      # terminal 1
npm run dev         # terminal 2
```

For local passkeys, set `PASSKEY_RP_ID=localhost` and `PASSKEY_ORIGIN=http://localhost:5173` on your dev deployment.

## Deploy

```bash
npm run deploy
```

This builds the frontend, pushes the Convex backend and uploads `dist/` to `https://<deployment>.convex.site`.

Keep `.env*` files out of git: they are ignored by `.gitignore`.
