# Pinball (working title)

An original 3D pinball table in the browser, laid out like the desktop pinball games of the late 90s: a tilted table on the left and a scoreboard on the right with the ball number, score, a message box and a mission box.

The table has a left orbit with a spinner, a wire ramp that returns to the right flipper, a dock lane on the right, three bumpers under four top lanes, a two-bumper pocket in the upper left that a firm launch drops into, three mission drop targets, a target bank on each side, slingshots, and a kickback in each outlane. Hit a mission target to choose a mission, shoot the ramp or the dock to accept it, and finish missions to climb nine ranks. The name lives in `src/title.ts` until the game gets a real one.

- `src/game/table.ts` is the table. Physics and the 3D view are both built from it.
- `src/game/engine.ts` is the physics and the rules. It has no browser code, so `tools/sim.ts` can play it headless.
- `src/game/view.ts` draws it with Three.js; `src/game/art.ts` paints the playfield; `src/game/sound.ts` synthesizes effects and music with Web Audio.
- Backend: Convex, with Convex Auth (username + passkey) plus guest names, the aggregate component for the board, the rate limiter, and the static hosting component for the site itself.

## Checking the table

```bash
node tools/sim.ts launch            # which top lane each plunger strength reaches
node tools/sim.ts flip out.svg      # where each flipper sends the ball, by timing
node tools/sim.ts bot out.svg 40    # a simple bot plays 40 games and reports
```

## Controls

- Flippers: `Z` and `/`, the arrow keys, or tap the left or right half of the table
- Launch: hold `Space` or `↓` and let go, or hold the right half of the table
- Nudge: `X`, `↑` or `.`, or the Nudge button
- Pause: `P` or `Esc`. New game: `F2`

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
