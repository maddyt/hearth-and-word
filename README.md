# Hearth & Word — Family Holiday Game Portal

An installable (PWA) family game night portal built with **zero external npm dependencies**. Designed for 2–16 players (tailored for your 8-person adult crew!) across two flagship holiday games:

1. **Elf-le** — Daily holiday Wordle + live competitive multiplayer racing (with optional **Snowball Freeze** keyboard sabotage) + solo **Practice vs. Family Bots** mode.
2. **Tinsel-strations** — Drawing + Word Telephone (*Pictionary* meets *Telestrations*). Supports both **Live Multiplayer Rooms** on everyone's phones and **Pass-the-Phone Couch Mode** on a single device, complete with a dramatic step-by-step Reveal Theater, floating reactions, voting, and a persistent Family Gallery.

## Features
- **One-Tap 4-Letter Room Codes** (e.g., `SNOW`, `PINE`, `BELL`) + shareable invite links (`/?room=SNOW`).
- **Custom Family Word Pack** — Add inside-joke 5-letter words for Elf-le and hilarious prompts for Tinsel-strations.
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
