# Hearth & Word — Family Holiday Game Portal

An installable (PWA) family game night portal built with **zero external npm dependencies**. Designed for 2–16 players (tailored for your 8-person adult crew!) across six holiday games:

1. **Elf-le** — Daily holiday Wordle + live competitive multiplayer racing (with optional **Snowball Freeze** keyboard sabotage) + solo **Practice vs. Family Bots** mode.
2. **Tinsel-strations** — Drawing + Word Telephone (*Pictionary* meets *Telestrations*). Play in **live rooms** on everyone’s phones, **share one phone** around the couch, or **try it solo** in a minute, complete with a dramatic step-by-step Reveal Theater, floating reactions, voting, and a persistent Family Gallery.
3. **No Te Enojes** — The “don’t get mad” dice race for 2–8, plus watchers, played by Spanish *parchís* rules with one die: out on a 5, barriers, safe squares, and 20 more for a capture. Play in **live rooms**, **share one phone**, or **play the computer**, which also covers for anyone who drops out. Quick or classic length, and a rules sheet on the table. Rules live in `public/js/enojes-rules.js`.
4. **Santa-gories** — Same-letter categories for 2–16: one letter, six categories, and only answers nobody else wrote score. The table votes out anything it doesn’t believe. Play in **live rooms**, or **try it solo** against the clock. Categories and rules live in `public/js/cats-rules.js`.
5. **Nog-gle** — Letter grid word race for 2–16: everyone gets the same 16 letters and two minutes to swipe out the most words. Afterwards, tap any word to see where it was. Play in **live rooms**, or **try it solo**. Rules live in `public/js/grid-rules.js`, boards are dealt in `grid-board.js`, and the word list is `words/words.txt`.
6. **Texas Holly’em** — Regular no-limit Texas Hold’em with pretend chips for 2–9, plus watchers. Play in **live rooms**, or **play the computer**, which also takes over for anyone who leaves. Blinds go up every 4 or 8 hands, or never, and the host can end the game after any hand. First-timers get a one-line tip on the table and a rules sheet they can open mid-hand. Rules live in `public/js/poker-rules.js`.

## Features
- **One-Tap 4-Letter Room Codes** (e.g., `SNOW`, `PINE`, `BELL`) + shareable invite links (`/?room=SNOW`).
- **Custom Family Word Pack** — Add inside-joke 5-letter words for Elf-le and hilarious prompts for Tinsel-strations.
- **Waiting Room Carols** — Christmas songs play in the lobby until the game starts: automatically on the host’s phone, one tap for everyone else. Recordings by Kevin MacLeod ([incompetech.com](https://incompetech.com)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the song list is `public/js/tracks.js`.
- **Holiday Trophy Shelf** — Persistent leaderboard tracking Daily streaks, Elf-le race wins, and Tinsel-strations awards (`data/store.json`).
- **Installable App (PWA)** — Open on iPhone Safari → *Share → Add to Home Screen*, or Android Chrome → *Install App*.

## Run Locally (Same Wi-Fi Party Night)
```bash
node server.js
```
The terminal prints both a `http://localhost:3000` link and your `http://<your-ip>:3000` Wi-Fi URL so all 8 family members can join on their phones right away.

## Host Online (So Remote Family Can Play)
Because there are **zero npm dependencies**, you can deploy the folder directly to **Render**, **Railway**, **Fly.io**, or **Replit**:
- **Start command:** `node server.js`
- **Port:** automatically uses `process.env.PORT || 3000`
- Optional: attach a persistent disk at `/app/data` so your Family Word Pack, Gallery, and Leaderboard persist across restarts.
