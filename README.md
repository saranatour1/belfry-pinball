# Splitfall (working title)

An original ball-drop game on one 2D canvas. Set where the ball drops from the top rail and how fast, let it fall through a square field of blocks, and keep it alive with two paddles at the bottom until it slips between them. Three balls a game.

- Blocks are split tiles: cut into one piece per hit, and each hit knocks a piece out. Clear them all to clear the wave.
- A curved ramp in each top corner, a windmill bar near the top, and wind turbines that blow the ball sideways (one fixed on the right, two or three more at random per ball), plus a fan in each side wall at a random height.
- Three wall targets on the left give an extra ball. S-P-L-I-T letter pickups light the title and double scoring for the ball. A vault grabs and fires the ball, magnets bend its path, and spinners spin as it passes.
- Hits throw score pop-ups and split-bracket rings, big hits shake the field (not with reduced motion), and a ball in slime gets a yellow coat.
- Each ball can be dropped from the top rail or shot from the corner shooter at the bottom right, at the angle and speed you set.
- Slime patches slow the ball down: one by gate B, and more at random.
- Glue patches grab the ball and hold it until you mash Space fast enough to break free. The struggle fades between presses, so it takes real speed.
- Kick diamonds throw the ball back harder and steel blocks never break. Breakable tiles come as squares, circles and triangles.
- Gates A and B pass the ball from one side of the field to the other.
- Round bumpers, springy ropes and the other extras are spread over empty spots across the whole field at random for every ball and every wave, and each ball after the first rolls a twist (double score, light or heavy ball).

The look: gray and black with white and yellow accents, split strokes on every frame, and a square score panel and square launch panel beside the square field. The name lives in `src/title.ts`.

- `src/drop/engine.ts` is the physics and rules, with no browser code.
- `src/drop/render.ts` draws everything with the Canvas 2D API.
- `src/drop/DropGame.tsx` mounts the canvas and handles keys, mouse and touch.
- `tools/drop-sim.ts` plays games headless with a simple bot: `node tools/drop-sim.ts 20`.
- Backend: Convex, with Convex Auth (username + passkey) plus guest names, the aggregate component for the board, the rate limiter, and the static hosting component for the site itself. The board's `bells` field holds blocks cracked.

## Controls

A short onboarding walks through these on the first visit (Esc skips it).

- Drop or shoot: `M` or the Drop / Shoot switch

- Drop point: hold `F` to slide the ball back and forth, or `←` `→`, the slider, or drag along the top of the field
- Speed: `↑` `↓` or the slider (`Shift` for bigger steps)
- Drop: `Space`, `Enter` or the Drop button
- Paddles: `A` (or `Z`) for the left, `D` (or `L`) for the right, the arrow keys once the ball is in play, or tap either half of the field
- Music and sound: the Music and Sound buttons in the top bar. Both are made live with the Web Audio API (an original loop and synthesized effects), with no audio files.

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
