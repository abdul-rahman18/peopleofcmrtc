# Campus game

Open `/play`. Without Supabase settings it runs as a practice game saved in the browser. With them it uses real accounts, see `game-accounts.md` and `game-events.md`.

- `src/game/plan.ts` holds every measurement: buildings, rooms, chores, painting walls and notice boards. Comments mark what is a guess.
- `campus.ts` builds the campus from the plan. `kit.ts` and `materials.ts` are its parts.
- `engine.ts` runs movement, the camera, activities, other players and drawing. `sports.ts`, `sky.ts`, `flora.ts`, `people.ts`, `walls.ts` and `sound.ts` each do one job.
- `Game.tsx` draws the menus over the 3D view.
- `npm run build:play` writes the practice game to `dist/play` as plain files.

The game never draws more than 60 frames a second. When a computer falls behind, it steps down through `QUALITY` in `engine.ts` (sharpness, shadows, nearby trees), and it steps back up after a long smooth stretch. Phones start two steps down with half-size pictures. Everything is prepared behind the loading bar, except the campus people, who arrive a moment later.

Browsers keep the files in `public/game` for a year. `next.config.mjs` puts a new version in their address whenever one of them changes.

Blocks A, B and C have stairs and a lift to a gallery on every floor; the rooms up there stay shut. The lift asks which floor to go to.

`stalls.ts` places the 21 clubs of `clubs.ts`: CodeOHolics has all of Block B's courtyard, and Blocks A and C hold ten each. E at a stall opens `ClubStall.tsx` with that club's events, notices and sign-ups. Everybody's place in the courtyards is a guess.

F greets the closest person. Campus people answer at once; another player sees an offer and accepts it with F. The live room passes a greeting on only when both players are in it.

The seating steps drop 1.92 m from the drive to the ground in six steps. Their height is a guess, since the recording is aerial.

`nights.ts` holds what glows after dark: lamp pools and uplights, the light strips, the CMR logo over Block B and the main gate, four masts round the ground, and the midnight crackers. It adds no real lights, so nothing is prepared again when night falls. The lamps and the logo come on at 6 PM (`lampsAt` in `sky.ts`). The show starts at midnight on the campus clock, at about 12, 27, 42 and 57 minutes past each hour in India, and runs for 50 seconds from a fixed seed, so everyone sees the same crackers. Phones draw half the sparks. The logo's and masts' places are guesses.

`public/game/people/moves.glb` holds the recorded movements. `people.ts` blends them by speed and places the feet on steps. The recording sets the outside colours and the college's public tour sets the interiors.

## Escape menu and map

- Escape, or Menu on a phone, opens `Pause.tsx`. The live campus keeps going, but the 3D view is not drawn while the menu covers it. Letting go of a captured mouse opens it too, because browsers don't report that Escape.
- `explore.ts` holds what a player has opened, in squares of 6 metres, and every spot the map can name. A spot's name appears once the player has been there. At 95% the rest opens too. Everything reachable on foot was measured to be enough for that.
- `chart.ts` draws the map from `plan.ts`, for both the big map and the small round one.
- Each browser keeps a copy at once and the server joins it with its own (`202612280011_explored.sql`), so a square never closes. Players start where they last were.
- A hidden thing needs one line in `secrets` in `explore.ts` and one row in `game.secrets`. Never list, count or hint at one a player has not found.
- Lettering: Black Ops One and Mr Dafoe, SIL Open Font License, in `src/game/fonts`.

The CodeOHolics members room (`members.ts`) is behind the stage in Block B, through a double door in the courtyard's back wall. Anyone can walk in. An admin approves members under "Members room" on the dashboard, and each member can then write their own name on one of 40 seats, for good. The database enforces this (`202612280013_members.sql`, checked by `supabase/members_check.sql`). In the practice game everyone is a member. The room's place and size are a guess.

## Added 28 December, evening

- **Auditorium** above the library (level 3): stairs in Block D's tower, stage, seats. `hall` in `plan.ts`, built in `hall.ts`. Its look follows the college tour; the place in the building is a choice.
- **Remembrance garden** at the south end: one permanent name plate per player (`garden`, `markWalls` in `plan.ts`; `garden.ts`).
- **Look** (L): colours, glasses, cap, bag, pattern and ID card (`looks.ts`, `Wardrobe.tsx`). Three saved changes, enforced by the server once migration 0012 is loaded. `public/game/people/*-parts.png` tell the shader which part of each texture is which.
- **Classroom doors** swing open and walk you in (`classDoors`).

## Cycles

A 50-place stand runs along the west boundary wall by the gate, with a workshop beside it. Its place is a guess. Anyone rides a college cycle from level 1. From level 2 players design their own and keep a numbered place; when all 50 are taken, a place unused for 30 days passes on. `cycling.ts` has the places, levels and riding, `cycles.ts` draws them and seats the rider, `riding.ts` ties them to the game. Cycles can't go indoors or on the seating steps. Saved designs need `202612280014_cycles.sql`; `supabase/cycles_check.sql` tests it. Other players see riders once the live room is updated, and see them running until then.

## Levelling up

Help has a second tab, "How to level up" (key U, also "level up" under campus life in the Escape menu), and new players get one-time tips. The pay shown is in `src/game/tips.ts`; `tests/tips.test.mjs` fails if it differs from the database, so change both together.

## Atmosphere and the events screen

`ambience.ts` draws the birds, falling leaves, fireflies, level-up and goal confetti, the light where another player appears, and the screen on the drive that shows events and notices from the news call. The screen is a game feature, not something on the real campus. `Game.tsx` shows the next two events and short lines when players arrive or leave. All of it is client only.

## Realism pass, 31 December

Walls, roofs and paving carry weathering from one shader in `materials.ts`. Land beyond the walls has scrub in the terrain shader and distant tree groups (`wild` in `flora.ts`, drawn flat and never walked up to). Plants each take their own shade of green. Character hair cards are not drawn because they showed as white flecks. Triangles peak at 1.61M of the 1.66M budget.

## Built-in graphics

`gpu.ts` picks the light profile for Intel built-in graphics and software drawing; Options, graphics, in the Escape menu overrides it (auto, light, full) and reloads. Light caps the pixel ratio at 1, starts one quality step down, redraws shadows every fourth frame over a smaller area, shortens people and tree shadows and leaves out bushes beyond 75 m.

## Far trees as pictures

`public/game/tex/trees-far.webp` holds three 512 px pictures rendered from scanned Poly Haven trees. Big trees beyond the shadows, and the groves outside the walls, are two crossed planes showing one of them (`crossed` and `billboard` in `src/game/flora.ts`). Without the file the game falls back to the far tree models.

## Parkour

`parkour.ts` is the course on the east side of the sports ground: pads in climbing order, the sliding ones, and what follows the player up. The first half is fair; from the halfway pad it is very hard. Only a finish made with a keyboard earns the ₹10, once per player, paid by hand and marked under "Parkour prizes" on the dashboard. The server checks the order and timing of the checkpoints and the path walked between them (`202612280019_parkour.sql`, checked by `supabase/parkour_check.sql`). It cannot see the jumps, so a determined cheater can forge a run: look before paying.
