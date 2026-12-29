# Events, notices and people

Built on the accounts in [game-accounts.md](game-accounts.md). Players press N in the game, or walk up to a notice board.

## Setting up

Run `supabase/migrations/202612280004_events.sql` in the Supabase SQL editor, after `202612280003_game.sql`. Then run `202612280005_cricket_distance.sql`, which lets cricket partners stand a pitch length apart. Last, run `202612280006_clubs.sql`, which adds the club list, club emails and sign-up management. The dashboard needs it. Nothing else needs a key or a setting.

## Who can do what

| Person | Can do |
| --- | --- |
| Player | See events and notices, sign up, add friends, block and report |
| Club | Publish and update its events and notices, and manage sign-ups, at its stall or in the dashboard |
| Department or college staff | Publish events and notices for their own group at once |
| Admin | Everything, including editing, cancelling and choosing who can post |

Admins choose who can post at `/play/admin`, under **Clubs and posting**. Those people use the same page and see only the events and notices tab.

## Giving a club its stall

1. At `/play/admin`, open **Clubs and posting** and save the club's email address. Each club or department has one.
2. Someone signs in to the game with that address, confirms it and picks a character.
3. They walk to the club's stall, press E and open **Run this stall**.

Changing or removing the address takes the stall away from the old one at once. Addresses are kept in the database and only admins can see them. Don't put them in this repository. An admin can also let an existing player post for a club, on the same tab.

Clubs publish at once to begin with. To check their posts first, tick the approval box on the same tab.

## How it behaves

- Extra sign-ups go on a waitlist. When someone drops out, the next person gets the place and sees it marked as new. A ban gives up the player's places for good.
- The club can close and reopen sign-ups, take someone off the list, let them back, and mark who came. Someone who was taken off can't sign up again until they are let back.
- Only admins pin. If anyone else changes the title, details or link of a pinned post, the pin comes off.
- Turning approval off does not publish club posts that were already waiting. The dashboard says how many are left to approve.
- A cancelled event stays visible, with the reason, to the people who signed up. Notices come down by themselves.
- The panel tells only friends where a player is and which events they are going to. Everyone still sees players who are near them on the live campus. Only the organisers see the full sign-up list. No player sees an email address.
- Events say whether they happen in the game, at the real college, or both.
- Blocking hides both profiles from each other. Someone who was blocked can still find the other player by typing their whole name, or by clicking them on campus, to report them or block them back. The game page drops chat from blocked players.
- What club leads and staff post is listed under **Clubs and posting**, apart from the admin history.
- An approval fails if the post changed after the admin opened it.
- Messages appear only in the game. Nothing is sent by email or phone.

## Changing the lists

The clubs follow the student club and professional chapter menus on cmrtc.ac.in. To add or rename one, change both `src/game/clubs.ts` (the stalls) and `game.groups`.

Edit rows in `game.groups` (college, departments, clubs) and `game.venues` (event places). A venue without x and z is not built in the game yet, so only events at the real college can use it. Give it x and z once it is built.

## The older campus pages

The `/admin` and `/Events` pages from the first version keep their own, separate events. Use `/play/admin` for the game.

## Checking it

`psql "$DATABASE_URL" -f supabase/events_check.sql` and the same with `clubs_check.sql` test the rules and undo everything they did.

## People and profiles

Players open **People** with P, from the menu, or by selecting "on campus" at the top left. It lists who is playing now, and each player can be added as a friend from there. Selecting a name on the leaderboard opens that player's profile.

- LinkedIn, Instagram, GitHub, X and a website are optional. Only usernames are saved, and the game builds the addresses. Players type these themselves and nobody checks them, LinkedIn included: signing in with LinkedIn gives a name but no profile address.
- A player can show their socials and website to friends only.
- No player ever sees another player's sign-in email.

Run `202612280009_socials.sql` after the earlier migrations, before putting this version of the site online. `supabase/socials_check.sql` tests it. The site that was live before keeps working with it.

Admins get an **Admin** link in the game's menu. The dashboard's tabs show how many posts, players and drawings are waiting for them.
