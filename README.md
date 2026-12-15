# Belfry Pinball

An original pinball table set in a medieval bell tower. Ring the three bells, roll through the T O L L lanes to raise your bonus, knock down the gargoyle targets to light the chapel, then shoot the chapel for Midnight Toll: a jackpot and a second ball. The chapel also starts missions (Ring the Matins, Candle Watch, Gargoyle Hunt, Sling Drill, Circle the Tower); finishing them raises your rank and lights extra balls. Scores go to a public high score board.

- Frontend: Vite + React. The table is a tilted 3D scene in Three.js (PBR materials, shadows, bloom on lit inserts), with a 2D canvas fallback where WebGL is missing. Its own small physics engine, Web Audio sound, and a retro scoreboard with a seven-segment score and mission readouts. Keyboard, mouse and touch controls; honours reduced motion.
- Backend: Convex, with Convex Auth (username + passkey) plus guest names, the aggregate component for the board, the rate limiter, and the static hosting component for the site itself.

## Controls

- Flippers: `Z` and `/`, the arrow keys, or tap the left or right half of the table
- Launch: hold `Space` or `↓` and let go, or hold the right half of the table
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
