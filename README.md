# Sixth Rotation

A volleyball team-building game with five modes, one shared match engine and an animated, point-by-point match viewer.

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
| `node scripts/pack-balance.ts` | Coach and teammate effects on the active roster |
| `npm run roster:check -- file.csv` | Check a roster file without using it |

## Modes

| Mode | How it works |
|---|---|
| Draft | A 16-school snake draft from one shared pool |
| Auction | Six bidders with one budget each, sold live |
| Spin | Pull a school, then spin a wheel for each player and the coach |
| Create | Build a recruit from other characters' attributes, then choose an offer |
| Dream Team | Pick one of four for each position, then a qualifier and nationals |

Play as many runs as you like. With an account, the first run you **start** each day in each mode is the one that counts for the leaderboard. Guest runs are never ranked.

## Teammate boosts and coaches

- **School boosts** have four levels, at 2, 3, 4 and 5 players from one school. Only the highest level reached counts.
- **Pairs** give a bonus for the right two positions from one school, such as a setter with an outside hitter, or two middle blockers.
- Several bonuses on one skill shrink: the largest counts in full, the next at 60%, and so on, up to 12% in total.
- **Coaches** change skills for the whole squad, one position, or the ace, and each has a passive ability and preferred gameplans. The engine uses these in every rally.

All of it is data, in `data/synergies.json`, `data/coaches.json` and `data/coach-styles.json`.

## Use your own roster

1. Put a CSV in `rosters/` (ignored by git). Columns: `Character, School, Pos, Weight, PWR, JMP, STA, GS, TEC, SPD, Total`. It needs at least 16 schools.
2. Optional coaches file: `name,school,specialty`. The specialties are the keys in `data/coach-styles.json`: `tempo, ace, streak, offence, floor, shotmaking, pressure, patience, wall, height, readblock, serving, safeserve, targetserve, complete, freeform`. Schools without a coach in the file get a built-in one.
3. In `.env` set `ROSTER_FILE`, `COACH_FILE` and a separate `DB_PATH`, so that saved runs of the two casts do not mix. Restart.

## Deploy

One Node process and one SQLite file. On any host with a persistent disk: `npm ci`, `npm run build`, `npm start`, behind HTTPS. Set:

- `SEED_SECRET` to a long random value. Match results depend on it, so keep it private and do not change it later.
- `COOKIE_SECURE=1`, and `TRUST_PROXY=1` only behind one reverse proxy that you control.
- `DB_PATH` on the persistent disk, and back that file up.
- `GAME_TZ` for the daily reset.

It has not been deployed to a public host yet. Hosts without a persistent disk will lose accounts and results.

## Known limits

- One process only: rate limits are held in memory.
- Finished match logs are never deleted, so the database grows.
- There is no password reset or email.
- A team built only for technique was about 95% against an even team in an early test. Technique was weakened afterwards but that case has not been measured again (it is the one `todo` test).

More detail: `docs/ARCHITECTURE.md`, `docs/QA.md`, `docs/UI-AUDIT.md`.
