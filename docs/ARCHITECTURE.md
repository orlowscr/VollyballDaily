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
| AI squads | `shared/ai.ts` | `pickPlayer`, `fitValue`, `finishTeam`, `autoSquad`, `schoolSquad` |
| Modes | `server/modes/<mode>.ts` | Reducers: state + action -> state. No SQL, no HTTP |
| Opponents | `server/modes/bots.ts` | Decide from the API view only; `buildRival` plays the mode's own steps |
| Persistence | `server/store.ts`, `server/migrations/*.sql` | All SQL |
| Web | `web/` | Displays server state. Never decides an outcome |

Rules: Node 24+ runs the TypeScript directly, so imports keep their `.ts` extension and only erasable syntax is allowed.
All randomness goes through `shared/rng.ts` with a seed derived from `SEED_SECRET`, which clients never receive.
Leaderboard rule: attempts are unlimited; only the first run *started* per mode per game day is ranked. Unranked runs earn no Rally Points.
