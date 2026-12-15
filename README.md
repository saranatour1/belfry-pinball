# Pinball (working title)

An original pinball table in the browser, in the style of the pre-rendered desktop tables of the 90s: the table leans away in perspective on the left, and a framed scoreboard on the right shows the ball number, the score and two dot-matrix boxes. The theme is a castle: quests, ranks from Peasant to Sovereign, and a Round Table of lamps above the flippers.

The table has a plunger lane that feeds an arch over the top, three KEY lanes above three bumpers, three banner targets, a left orbit with a spinner, three drop targets that offer quests, a ramp that returns to the left flipper on a wire, a dungeon hole that kicks out to the right flipper, slingshots, inlanes and outlanes. One unit of the table is about a millimetre of a real one, and gravity, flipper speed and ball size are set from real tables. The name lives in `src/title.ts` until the game gets a real one.

- `src/game/table.ts` is the table as data: walls, targets, switches and lamps. Everything else is built from it.
- `src/game/engine.ts` is the physics and the rules. It has no browser code, so `tools/sim.ts` can play it headless.
- `src/game/render.ts` draws the table on a 2D canvas, with heights faked the way a camera at the player's end sees them; the page leans the canvas back with a CSS perspective.
- `src/game/panel.ts` draws the scoreboard; `src/game/sound.ts` synthesizes effects and music with Web Audio.
- Backend: Convex, with Convex Auth (username + passkey) plus guest names, the aggregate component for the board, the rate limiter, and the static hosting component for the site itself.

## Checking the table

```bash
node tools/layout.ts out.svg    # the walls, switches and lamps, flat
node tools/sim.ts launch        # which top lane each plunger strength reaches
node tools/sim.ts flip          # what each flipper can hit, by timing
node tools/sim.ts soak 3000     # balls dropped everywhere with dead flippers: none may get stuck
node tools/sim.ts bot 30        # a simple bot plays 30 games and reports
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
