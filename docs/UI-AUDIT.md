# UI audit of the reference site, and what we do instead

Measured on the reference home page and one mode page, 30 Dec 2026, at 1366x850 and 375x812 (signed out).
Usability lessons only. Layout, artwork, wording, colours and type are ours.

## Problems, and the check our build must pass

| # | Observed | Our fix | Pass when | Result (1366x850 and 375x812) |
|---|---|---|---|---|
| 1 | Home is 11.7 screens long on desktop, 18.5 on a phone | Compact mode index. Detail lives on each mode's page | Home is at most 2.5 screens on desktop, 4 on a phone | Pass. Home 1.48 screens desktop, 3.25 phone |
| 2 | On a phone the team-building modes start 3.7 to 15.6 screens down | All five modes come straight after the daily status | All five reachable within 1.5 phone screens | Pass. All five end by 705px of 812 on a phone |
| 3 | 474 of 870 text items are under 13px, some 5 to 7px | 16px body, 13px floor, also inside court and card art | No visible text under 13px | Pass. Smallest text 13px at both sizes, canvas names 13px |
| 4 | 40 of 75 links and buttons are under 44px in one dimension | Real touch sizes | All controls 44px, inline text links excepted | Pass. No control under 44px found on the measured screens |
| 5 | Two rows of navigation plus the logo fill the top quarter of the phone screen | One slim top bar, one bottom bar on phones | Page content starts within 72px of the top | Pass. Content starts at 62px desktop, 54px phone |
| 6 | Angular novelty lettering is used for headings, menus and numbers, and is slow to read | One readable family, with width and weight giving character | Mode names and scores readable at a glance | Pass by eye. One family (Archivo), checked in screenshots |
| 7 | Grey text on translucent dark panels over a dark photo | Solid surfaces | Text contrast 4.5:1, large text 3:1 | Pass. Lowest text contrast 4.65:1 (dark theme), school colours included |
| 8 | Past winners and other people's teams come before the button that starts the mode | Your next action first, community results after | Primary action visible without scrolling on every mode page | Pass. Start button ends at 406 to 478px on a phone, visible on load on desktop |
| 9 | Boxes inside boxes inside boxes | Spacing and court lines divide content | At most one bordered container deep | Pass by eye in screenshots, not measured |
| 10 | Empty stat slots are near-black on black, so an unstarted build looks broken | Empty slots are labelled outlines that say what goes there | Every empty state names the next step | Partly checked. Court slots, attributes, results and champions name what goes there; not every empty state was opened |
| 11 | Reset is given only as midnight in the site's own city | Countdown plus the player's local time | Both shown | Pass. Countdown and local time both on home |
| 12 | 11 animations running at once on an idle home page | Motion only for game events | No looping motion on idle pages | Pass. 0 looping animations on every measured screen |

## Good ideas worth keeping, as principles

1. One obvious place that shows today's progress, streak and what to play next.
2. Playing as a guest straight away, with sign-up offered, not forced.
3. Rules in four short numbered steps, next to the thing they explain.
4. Locked choices are announced before they lock.
5. The build and its stat shape update live as you make choices.
6. Position shown as a short text code with a consistent colour, never colour alone.
7. Community results make the day feel shared. Ours use real data only, or say there is none yet.
8. Counts on section filters.
