/** Copies the leaderboards to a Google Sheet through sheets/Leaderboard.gs. The server works out every row, so nobody else can add one. */
export const BOARD_SIZE = 50;
export interface SheetBoard { tab: string; /** the last three are of the best run: formation and tactic, or gameplan and coach, then the players */ rows: [name: string, points: number, runs: number, titles: number, first: string, second: string, team: string][] }
/** `url` is the web app's address with its key. Throws when the sheet did not take the rows. */
export async function sendBoards(url: string, boards: SheetBoard[]) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ boards }) }), text = await r.text();
  let ok = false; try { ok = (JSON.parse(text) as { ok?: boolean }).ok === true; } catch { /* a sign-in or error page */ }
  if (!ok) throw new Error(`The leaderboard sheet answered ${r.status}${ok || text.startsWith('<') ? '' : `: ${text.slice(0, 200)}`}`); // never the address: it holds the key
}
