# Voice

Players talk through Cloudflare Realtime. It is free for the first 1,000 GB a month, and the live room stops voice at an estimated 600 GB, counted generously. Nobody's network address is shown to other players, and nothing is recorded.

- `live/voice.js` decides who may hear whom and asks Realtime to pass on exactly those streams. Browsers never talk to Realtime's API themselves.
- `src/game/voice.ts` runs the mic and plays the voices. `VoicePanel.tsx` is the button and the Voice panel.

## Rules

- Mics start off. V or the mic button turns one on, and turning it off releases the microphone.
- **Nearby:** heard within 20 metres on the same floor, louder up close.
- **Team:** up to 10 people who accepted an invitation, anywhere on campus. A team ends when everybody has left the game.
- **Auditorium:** whoever stands on the stage can host when nobody else does. With a host, only the host is heard, until they open all mics. Hosting ends 10 seconds after they leave the room.
- One player hears at most eight voices at once: the host, then the team, then the closest.
- Anyone can mute anyone for themselves. A host can mute someone in the auditorium. An admin can mute someone everywhere for 24 hours, take over the stage and end a session.
- Reconnecting, or 15 seconds with the game hidden, turns the mic off.

## Setting it up

The live room needs `REALTIME_APP_ID` and the secret `REALTIME_APP_SECRET`, from Cloudflare dashboard > Realtime > SFU. Without them the game shows no voice at all. `TURN_KEY_ID` and the secret `TURN_KEY_SECRET` are optional: they help on Wi-Fi that blocks direct sound, and share the same free allowance.

`hall` in `live/voice.js` must equal `hall` in `src/game/plan.ts`. A test checks it. `live/worker.js` imports `voice.js`, so upload both.

On Cloudflare, one call can create the Realtime app and add both values to the live room, so nobody has to copy the secret: `POST /accounts/{id}/calls/apps` returns `uid` and `secret`; upload `worker.js` and `voice.js` together with bindings `REALTIME_APP_ID` (plain text) and `REALTIME_APP_SECRET` (secret text) beside the existing ones. An upload reconnects everyone who is playing.
