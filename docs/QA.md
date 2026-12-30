# QA report, phase 1

Scope: data, importer, synergies, rosters, engine, commentary, tournaments. `server/` and `web/` were not tested.
Run everything with `npm test`. The suite takes about 36 s on a 16-thread machine. All seeds are fixed.

## Results

92 tests: 78 pass, 13 fail, 1 todo. Every failing test points at an open bug below; none was adjusted to pass.

| File | Tests | Fail | Covers |
|---|---|---|---|
| `tests/database.test.ts` | 20 | 8 | Catalogue counts and values, totals, staff and coaches kept out, `validateCatalog`, importer |
| `tests/roster.test.ts` | 12 | 1 | `openSlot`, `canTake` under hostile drafts (6, 16 and 20 teams), `lineupErrors`, `teamErrors`, `swapSub`, AI drafting |
| `tests/synergy.test.ts` | 8 | 0 | Every synergy reachable and effective, tiers, stacking and cap recomputed, coach passives |
| `tests/engine.test.ts` | 15 | 2 | Score re-derived from rallies, serving, rotation, libero, touches, box score, determinism, mirrors, custom players, rally cap |
| `tests/engine-balance.test.ts` | 11 | 0, 1 todo | Side symmetry, stat effects, height and weight, fatigue, upsets |
| `tests/commentary.test.ts` | 9 | 1 | Over 5,000 rallies: wording matches events, no placeholders |
| `tests/tournament.test.ts` | 17 | 1 | All six formats: counts, placements, tables re-derived, brackets, best-of rules, `playOut`, JSON round trip |

What held up: scoring, rotation, box scores, the shared-pool rule (216 hostile drafts, no team stranded), all synergies (none unreachable), all six tournament formats.

## Open bugs

| # | Severity | Where | Problem | Suggested fix |
|---|---|---|---|---|
| 1 | High | `shared/engine.ts:144,164,168` | A bench player almost never plays: 5 substitutions in 1,600 team-sets. Energy recovers faster than it is spent, so the `< 82` trigger is hardly ever reached. | Lower recovery. See "Trial" below. |
| 2 | High | `shared/ai.ts:63` | `schoolSquad` with a custom S, OH, OPP or MB gives the bench place to a second player of that position, so the team loses its libero. | Skip a position whose starting slots are full until the libero is placed. |
| 3 | Medium | `shared/engine.ts:168,174` | `PlayerLine.energy` is read after the between-set rest is added, so starters finish five sets showing 100. | Skip the rest after the last set. |
| 4 | Medium | `shared/csv.ts` `parseCsv` | An unclosed quote swallows all following rows into one cell with no error. | Report an error if the file ends inside quotes. |
| 5 | Medium | `shared/csv.ts` `importRoster`, `max`/`mult` | One typo (44 for 4) in a 1-5 roster turns scaling off for everybody, with no warning. | Decide the scale from the median, then reject outliers. |
| 6 | Medium | `shared/csv.ts` `importRoster`, `total` | A summed total on a 1-5 or 1-10 roster is kept as is: 18 instead of 72. | If total exceeds the scale maximum, use the mean. |
| 7 | Low | `shared/csv.ts` `importRoster`, `num` | Height -5, weight 0, year 1.5 and total -9 are accepted. | Range-check and report. |
| 8 | Low | `shared/csv.ts` `slug` | Names without Latin letters get the id `""`; the second one fails as a duplicate. | Fall back to school and number. |
| 9 | Low | `shared/csv.ts` `importRoster`, `line` | Line numbers are wrong after blank lines or multi-line cells. | Carry the source line from `parseCsv`. |
| 10 | Low | `shared/csv.ts` `parseCsv` | CR-only files give zero players and no error. | Treat a lone CR as a line break. |
| 11 | Low | `shared/commentary.ts` `describe` | `$$`, `$&` or `{q}` in a custom name is garbled. | One `replace` with a function. |
| 12 | Low | `shared/roster.ts` `lineupErrors` | A record without a valid position (a manager) is accepted at SUB. No normal path was found that puts one there. | Check the position of the substitute. |
| 13 | Low | `shared/tournament.ts` `createTournament` | `auction6` accepts fewer than four teams, which cannot fill the semi-finals. | Require at least four. |

## Balance

### Method

Duels use identical squads with one thing changed, alternating sides. Win rates for 5,000 matches have a standard error of about 0.7 points.
`scripts/balance.ts 0.6` has smaller samples (540 per coach, about 60 to 90 for rare characters), so its extremes are partly noise.

### Overall (`balance.ts 0.6`)

Average set 45.8 points, 45.6% of matches go to three sets, kill rate 46.4%, aces 6.6%, serve errors 9.9%. Favourites win 53% at a rating gap under 2, 67% at 2-4, 77% at 4-6. A mirror match is 50.5% for the home side (6,000 matches).

### Stats

Gain in win rate for +10 on the whole team, 2,000 matches each: tec 77%, spd 73%, pwr 68%, jmp 67%, sta 61%, srv 56%, height (+10 cm) 58%, weight (+10 kg) 51%.
Per typical spread between players, height and weight matter less than all six stats, as intended.

**B1 (the todo test):** with equal stat sums, a team with 100 in one stat and 62 elsewhere against an even 68.3 wins 95% with tec, 67% spd, 62% pwr, 57% jmp, 18% sta, 16% srv. Technique is too strong; stamina and serve are weak. These are extreme teams that real rosters do not reach.

### Gameplans (libero squads, 5,000 matches each against the other seven)

Reception 55.9, technical 55.1, wall 54.6, balanced 46.7, power 46.2, aggressive 45.8, fast 44.9, serve 43.7. No plan dominates, but three are clearly better. In the script's random squads, few of which have a libero, the range is narrower (47.1 to 53.0).

### Coaches

| Test | Best | Worst |
|---|---|---|
| Own preferred plans, 5,000 each | Ferro 55.7, Quayle 55.1, Nacht 53.2 | Briar 47.0, Stoke 47.4, Krohn 48.3 |
| Everybody on Balanced, 5,000 each | Domingo 56.6, Montclair 54.9 | Tevez 45.2, Briar 45.6, Nacht 45.7 |

Calloway's 42.6% in the script did not repeat (48.8% with 5,000).
Passives with their real value, against the same coach without it: comeback 56.7%, adapt 57.6%, lateSet 56-57%, frontrunner 55.5-57.5%, steadyServe 54.7%, freshLegs 52-54%, planFit 52-53%, chemistry 52%, underdog 50.5% (within noise), timeoutReset 49.8% (Nacht, within noise) and 52.1% (Briar).
The passive test uses amplified values for most passives, and only checks that planFit and timeoutReset are not harmful.

### Libero

A libero beats a bench player of similar standing 66-72% of the time. AI squads undervalue this: `autoSquad` signed a libero in 34 of 400 squads, and AI teams in a 16-team snake draft in 145 of 320. A player who always takes a libero has a standing edge.

### Trial of a fix for bug 1

Run on a scratch copy, not in the repository. 1,600 matches, school squads with their libero against the same six starters with a strong OH on the bench.

| Recovery per rally / rest between sets | Libero wins | Substitutions per bench team-set | Final energy |
|---|---|---|---|
| .22 / 14 (now) | 68.5% | 0.04 | 99.9 |
| .05 / 6 | 62.8% | 0.63 | 89.7 |
| 0 / 5 | 59.6% | 0.76 | 82.2 |

The .05 / 6 setting makes the bench useful. It also raises the value of stamina, so the balance report must be repeated after the change.

### Characters

Each player replaced one starter in 16 school squads, against the median player of the same position (640 matches each, standard error 2 points, no synergies involving them).

| Position | Best | Worst |
|---|---|---|
| S | Isolde Marchetti 68.0 | Fenn Oduya 34.1 |
| OH | Aurelio Santoval 74.8, Kaelo Mbeki-Stone 69.2 | Piers Dunnock 30.6 |
| OPP | Magnus Threlkeld 63.9 | Soren Pyre 30.8 |
| MB | Atlas Monteverde 62.0 | Eli Montrose 44.1 |
| LI | Yara Delphine 60.0 | Teodor Lynn 43.9 |

The order mostly follows the ratings. Santoval is the only one who stands out as a must-pick. The low win rates of Leif Garrow (32%) and Viktor Stroud (38%) in the script come from about 75 matches each and were not confirmed.

### Schools

Suncourt wins 85% of its round robin; Dunmere wins 30%. Expected for a favourite, but steep for a mode in which the user picks a school.

## Notes

- A best-of-three decider is played to 25; only the fifth set of a best of five goes to 15.
- `momentum` can be `-0`, which JSON stores as `0`. Compare stored matches as JSON, not with a strict deep equal.
- `TeamReport.planFit` is documented as 0..1.2 but reaches 1.35 with a planFit coach.

---

# Follow-up after phase 1 (lead)

Bugs 1 to 13 are fixed. Latest full run: 118 tests (92 shared, 26 server), 117 pass, 0 fail, 1 todo. `npm test` runs the typecheck and all test files in parallel.

Retune: technique weighs less; serve and stamina weigh more; energy recovers more slowly; AI squads value a libero. The balance numbers above this line predate it.

| Measure (`scripts/balance.ts`) | Now |
|---|---|
| Gameplans, identical squads | 46.0% to 55.7% |
| Coaches, identical squads | 45.2% to 54.8% |
| Libero against an equal bench hitter | 63% to 71% |
| School squads, round robin | 31% to 78% |

Still open: a team built only on technique is stronger than an even one (the todo test, not measured again in detail). A libero remains the best seventh pick in most squads.
