# Design rules

The game rules below are for the volleyball universe. Blue Lock has its own cast, attributes (1 to 99) and overall; the Look and Navigation rules hold for both.

## Game rules
1. **Cast**: only the characters in `rosters/my-roster.csv` and the coaches in `rosters/my-coaches.csv`. No original character, coach, staff member or invented club name anywhere (data, server, web, tests, README). School names are the sheet's. The one exception is the player a user makes in Create.
2. **Stats**: PWR, JMP, STA, GS, TEC, SPD, on the sheet's 1-5 scale, total out of 30. No serve, height, weight, year, jersey number, "sense" as an extra, or "estimated" labels. Volleyball *skills* the engine works out internally (attack, block...) are fine, computed only from the six stats and position. Outside match stats, never show them as if they were player stats.
   Every ability number on screen is out of 5: the six stats as whole numbers (label the scale once per view, for example "out of 5"), team and squad ratings as one decimal out of 5 (internal 0-100 divided by 20, through ONE helper `outOf5` in ui.tsx). The player total stays the sheet total out of 30. No 0-100 rating anywhere. Match statistics, percentages of boosts, prices and points are not abilities and stay as they are.
3. **Opponents are built by the same rules as the user, in every mode.** A bot goes through the same steps with the same limits: draft picks from the same board, auction bids from the same budget, spins of the same wheel, deals of the same size with the same rerolls. In Create each rival school rebuilds one of its own characters with the same six spins and three rerolls. Every rival carries `built`.
4. **A player's team is always listed** next to his name wherever he can be seen or picked: cards, tables, wheels, lots, line-ups, box scores, the match court's selected player, dialogs.

## Look
Warm near-black page, dark panels, ONE orange accent, a single centred column, centred brand with centred tabs under it, chunky headings, small uppercase labels, plain rows with thin rules, modes as a simple list with today's status. The name stays Sixth Rotation.
Text at least 13px, targets at least 44px, contrast 4.5:1, no looping animation, no sideways page scroll, short pages.

- Tokens (in styles.css): `--bg #100E0C; --panel #1A1714; --panel-2 #24201C; --line #383129; --text #F4EFE8; --muted #ADA295; --accent #F2913D; --accent-ink #160E06; --good #8CC9A0; --bad #EE8D7E`. Team names carry their team's colour (`web/src/team-colors.ts`), text only. Nothing else has a hue. good/bad only for win/loss and errors.
- Accent means: the primary action, the current tab, "you". One primary button per screen. If everything is orange, nothing is.
- Type: Archivo Variable. Headings weight 800, slightly wide, sentence case. Small labels 13px uppercase, letter-spacing .06em, muted. Body 16px.
- Shape: radius 4px on controls and panels, 1px `--line` borders, no shadows, gradients, coloured stripes, dashes, textures or emblems. Panels only when something is a real object (a player, a lot, a match); otherwise rows with rules.
- Headshots: each player has a square headshot slot (radius 4px, object-fit cover, face kept near the top). With no file it shows an original avatar built from his name (web/src/avatar.ts), in neutral tones and never modelled on the character. Never download or link to pictures from other sites, and never show a broken image. No crests or emblems.
- Column: 960px, wide tables and the draft board up to 1240px. Spacing 8/12/16/24/40.
- Words: short. Cut every sentence that a user would not miss. No motto or flavour text.
- Player card (`PlayerCard`) everywhere: name (bold) / position and TEAM on the line under it / total at right / six stats in one row `PWR JMP STA GS TEC SPD` with the number under each label. 5 in bright text, 1-2 muted. Selecting a card opens the same card larger with the full team name, coach and the teammates already in your squad.
- Match court: panel-coloured floor with thin light lines; players are discs with surname under them, yours filled with the accent, opponents outlined; the ball is light. Same choreography as now.

- **You**: your team has the `You` tag and an accent edge wherever teams are listed. On court your half is tinted and your discs are filled; the ball is light.
- **Blue Lock**: same shapes, sizes and layout. Tokens change to navy, electric blue and cyan, with a soft gradient on primary buttons and the page top.

- **Spins**: the strip (`Reel`) and the wheel share one motion in `web/src/modes/roll.ts`: quick start, long slow-down, a touch too far, then rest. A tap ends it, reduced motion has none.
- **Reveals**: new players in Dream Team and Auction are covered for about a second (`Reveal` in ui.tsx), then shown. A tap skips it, reduced motion has none, and it never loops.

## Navigation
Play, Players, Leaderboard, Profile. Home IS Play: the five modes. Players has tabs Players, Teams, Coaches, Boosts, Gameplans. Leaderboard has tabs Leaderboard, Statistics. Staff is removed. Old addresses redirect.
