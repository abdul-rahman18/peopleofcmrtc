# Water gun matches

A hidden room with first-person water gun matches, from 1v1 to 4v4. It is an easter egg: keep it off signs, help, notices and the shared map. The way in is `tap` in `src/game/plan.ts`. Players who are called by a friend can join from anywhere, without being told where the room is.

- `src/game/water/rules.ts` holds the arena and every rule. The server and the browser run the same file. Matches pay no points or tokens.
- `arena.ts` builds the room, the guns and the water. It is its own scene, made when first needed, and the campus is not drawn during a match.
- `play.ts` runs a match in the browser, `net.ts` talks to the server, `bot.ts` is the practice opponent, and `src/game/Water.tsx` draws the menus.
- `live/water.js` is the matches server, a Cloudflare Worker of its own, so publishing it never disconnects the campus room. It decides movement, hits and scores.

## Put it online

1. `npm run build:water` packs the server into `dist/water/worker.js`. Or, from `live/`, run `npx wrangler deploy -c water.toml`, which packs it by itself.
2. Set `NEXT_PUBLIC_WATER_URL` to its address, starting with `wss://`, and rebuild the site. Without it, only practice against the computer works.

It sleeps when nobody plays. Cloudflare's free daily allowance is shared with the campus room, so the server stops starting matches after 500,000 messages or 3 hours of play in a day, and opens again at 5:30 AM India time. The limits are `DAY_MESSAGES` and `DAY_MS`.
