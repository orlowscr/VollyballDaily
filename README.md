# Sixth Rotation

A team-building game with two universes, Volleyball and Blue Lock. Each has the same five modes, its own match engine and an animated match viewer. Switch with the tabs at the top left.

## Run it

Needs Node 24 or newer.

```
npm ci
npm run build
npm start
```

Open http://localhost:8787. Settings are optional: copy `.env.example` to `.env` to change them. The SQLite database is created and migrated on first start.

| Command | What it does |
|---|---|
| `npm run dev` | Development mode with live reload |
| `npm test` | Type check and every test |
| `npm run balance` | Balance simulations (win rates of schools, coaches, plans) |

## Modes

| Mode | How you build your team |
|---|---|
| Draft | A 16-team snake draft from one shared board |
| Auction | Six bidders with the same budget |
| Spin | Pull a team, then spin a wheel of its players |
| Create | Build a player from six spins, one stat at a time, then choose a team |
| Dream Team | Choose one of four for each position, with three rerolls |

In every mode your opponents build their teams by the same rules and limits, and each match page shows how.

**Skip to playoffs** plays your qualifying matches for you, and **Sim playoffs** plays the rest. The bracket stays on the page during the playoffs and after the run. Your own team carries a "You" tag everywhere.

**Friendly match** lets you build both teams yourself, with coach, gameplan, captain and ace, and watch them play over three or five sets. It is never ranked.

In an auction you can name your **highest bid**. The game then bids for you in the smallest steps, so you pay only what it takes, and stops at your amount. This works in Blue Lock too.

Play as many runs as you like. With an account, the first run you **start** each day in each mode counts for the leaderboard. Guest runs are never ranked.

## Blue Lock

Five against five on a small pitch, without goalkeepers. The five modes work as in volleyball, without coaches, with a turn-based auction and a seven-club league in Create. **Friendly match** lets you build both teams yourself, with formation, tactic, name and jersey, and replay a match with the same seed.

- Six attributes, 1 to 99: Shoot, Offense, Speed, Defense, Pass, Dribble. Positions are FWD, MID and DEF. The overall is weighted by position, and a forward is rated as a finisher or as a runner, whichever suits him better.
- Chemistry comes from clubs and from pairs such as Nagi and Reo, and it can be negative, as with Isagi and Kaiser.
- The result comes from attributes, tactics, formation, chemistry and chance. The same seed gives the same match.
- The viewer has play and pause, 1x to 8x, restart, skip and a timeline with the goals marked.
- Players are in `universes/blue-lock/players.json`. Ratings marked as estimated are ours. A nationality that could not be confirmed says so.

## Volleyball players, stats, boosts and coaches

- Six stats, 1 to 5: PWR, JMP, STA, GS, TEC, SPD. The total is out of 30. Nothing else about a player affects a match.
- **Team boosts** at 2, 3, 4 and 5 players from one school, and for six pairs of positions from one school.
- Several bonuses on one skill shrink: the largest counts in full, the next at 60%, and so on, up to 12% in total.
- **Coaches** each have a specialty that changes how the whole squad plays.

To change the cast, edit `rosters/my-roster.csv` and `rosters/my-coaches.csv`, then run `node scripts/import-roster.ts` and restart. Boosts, coach styles and gameplans are in `data/`.

## Headshots

Put a picture named after the character in `headshots/`, for example `Tobio Kageyama.jpg`. Without one, the game shows an original avatar, drawn from the player's name in `web/src/avatar.ts`. Avatars are not meant to look like the characters. That folder is not committed. Only use pictures you have the right to use.

## Deploy

**Cloudflare, from GitHub.** `wrangler.jsonc` describes it: the built pages are static files, and `server/worker.ts` runs the server with its SQLite database in one Durable Object.

1. In the Cloudflare dashboard open Workers & Pages, create an application and import this repository. Name it `sixth-rotation`, build command `npm run build`, deploy command `npx wrangler deploy`. Every push to `main` then updates the site.
2. Add the site's address under Settings, Domains & Routes, as a custom domain.
3. For the leaderboard sheet, follow `sheets/Leaderboard.gs` and save its address as the secret `SHEET_URL`.

The seed secret is made up on first start and kept in the database. `npm run cloudflare` runs this version on your computer.

**Any host with a persistent disk.** One Node process and one SQLite file: `npm ci`, `npm run build`, `npm start`, behind HTTPS. Set:

- `SEED_SECRET` to a long random value. Match results depend on it, so keep it private and do not change it later.
- `COOKIE_SECURE=1`, and `TRUST_PROXY=1` only behind one reverse proxy that you control.
- `DB_PATH` on the persistent disk, and back that file up.
- `GAME_TZ` for the daily reset.
- `SHEET_URL` for the leaderboard sheet, optional.

It has not been deployed to a public host yet. Your own pictures in `headshots/` are only shown by the Node version.

## Leaderboard sheet

With `SHEET_URL` set, the top 50 of today, this week and all time go to a Google Sheet, one tab per game and period. Each row also holds the team of that player's best run, with its formation and tactic (Blue Lock) or gameplan and coach (Haikyuu). Whoever drops out of a top 50 is deleted from it. The server works out every row, so editing the sheet does not change the game.

## Known limits

- One process only: rate limits are held in memory.
- Finished match logs are never deleted, so the database grows.
- There is no password reset or email.
- Spin is pure luck, so a title there is about a 1 in 20 chance.
- Schools with few players on the sheet are weak in Create, above all Kakugawa (four players).

More detail: `docs/ARCHITECTURE.md`.
