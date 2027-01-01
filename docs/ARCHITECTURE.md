# Architecture and module contracts

| Area | Path | Rule |
|---|---|---|
| Data | `data/*.json` | Only place characters, coaches, synergies, plans and tuning numbers live |
| Contracts | `shared/types.ts`, `shared/api.ts` | Change here first; both sides import them |
| Catalogue | `shared/db.ts`, `shared/csv.ts` | `db` is filled once (server: disk, web: `/api/catalog`) |
| Rosters | `shared/roster.ts` | `openSlot`, `canTake`, `teamErrors` are the only legality checks |
| Synergies and bonuses | `shared/synergy.ts` | `prepareTeam` is the only bonus calculator |
| Match engine | `shared/engine.ts` | `simulateMatch(home, away, bestOf, seed)`, pure |
| Tournaments | `shared/tournament.ts` | `createTournament`, `playRound`, `playOut` |
| AI squads | `shared/ai.ts` | `pickPlayer`, `fitValue`, `finishTeam`, `autoSquad`, `schoolSquad`, and `mixedSquad` / `mixedLeague` for Create's random, fair teams |
| Modes | `server/modes/<mode>.ts` | Reducers: state + action -> state. No SQL, no HTTP |
| Opponents | `server/modes/bots.ts` | Decide from the API view only; `buildRival` plays the mode's own steps |
| Online rooms | `server/rooms/engine.ts` | Pure room rules: seats, settings, turns, clocks, bids. `game.ts` is what a game must offer; `haikyuu.ts` and `blue-lock.ts` offer it |
| Room server | `server/rooms/index.ts` | Codes, presence, waiting requests, clean-up. Stores rooms in `rooms`, `room_members`, `room_matches` |
| Room pages | `web/src/online/` | `live.tsx` follows a room, `room.tsx` has the screens, one kit per game |
| Universes | `universes/<id>/` | Data, rules, engine, modes and commentary of one universe. Pure: no SQL, HTTP or DOM |
| Universe server | `server/universe.ts` | Runs any universe's modes under `/api/u/<id>`; stores them in `u_runs` and `u_matches` |
| Universe pages | `web/src/<id>/` | Loaded only when opened. The address prefix `/<id>` picks the universe (`web/src/router.tsx`) |
| Persistence | `server/store.ts`, `server/migrations/*.sql` | All SQL |
| Web | `web/` | Displays server state. Never decides an outcome |

Rules: Node 24+ runs the TypeScript directly, so imports keep their `.ts` extension and only erasable syntax is allowed.
All randomness goes through `shared/rng.ts` with a seed derived from `SEED_SECRET`, which clients never receive.
The Blue Lock engine returns events and position frames; the viewer and the commentary only read them. A stored match carries its id in place of the seed.
To add a universe: a folder in `universes/`, one entry like `BLUE_LOCK` in `server/universe.ts`, pages in `web/src/`, a theme under `html[data-universe=<id>]` and a tab in `web/src/app.tsx`.
Rooms: there is one state per room, on the server. `GET /api/rooms/:code?tag=` waits up to 15 seconds for a change, and every action returns the new state. Contracts are in `shared/online.ts`.
A room view holds only what that person may know: never the coming auction players, another person's Dream Team choices or an unspun result. Clocks are times on the server, settled whenever the room is read. Picks, spins and bids name their turn or lot, so a late or repeated one is refused.
Player stats: `playRound` in each game adds every match to the tournament's `tally` (`shared/leaders.ts`) and notes how both teams played on the fixture. Ranking is by average match rating; players with fewer than half of the most matches come last.

Leaderboard rule: attempts are unlimited; only the first run *started* per mode per game day is ranked. Unranked runs earn no Rally Points.
