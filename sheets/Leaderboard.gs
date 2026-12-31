/**
 * Sixth Rotation leaderboards in a Google Sheet.
 * One tab per game and period (today, this week, all time), never more than 50 rows each.
 * Whoever drops out of the top 50 is deleted from the sheet on the next update.
 * The game's server sends the rows. Editing the sheet does not change the game.
 *
 * Setup (one time):
 *  1. Make a new, empty Google Sheet. Open Extensions > Apps Script.
 *  2. Replace the contents of Code.gs with this file and save.
 *  3. Deploy > New deployment > type "Web app".
 *     Execute as: Me. Who has access: Anyone. Deploy and authorize.
 *  4. Choose "showAddress" in the function menu and press Run. Copy the address from the log.
 *  5. Give that address to the game as the secret SHEET_URL. Keep it private: it holds the key.
 *
 * Changing this file later: Deploy > Manage deployments > edit > Version: New version.
 */
const TOP = 50;
const TABS = ['Haikyuu today', 'Haikyuu this week', 'Haikyuu all time', 'Blue Lock today', 'Blue Lock this week', 'Blue Lock all time'];
// The last three describe the team of the player's best run.
const HEAD = ['Rank', 'Player', 'Points', 'Ranked runs', 'Titles', 'Updated'];
const TEAM = { Haikyuu: ['Gameplan', 'Coach', 'Team'], Blue: ['Formation', 'Tactic', 'Team'] };

function key() {
  const store = PropertiesService.getScriptProperties();
  let k = store.getProperty('KEY');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); store.setProperty('KEY', k); }
  return k;
}
function showAddress() {
  Logger.log(ScriptApp.getService().getUrl() + '?key=' + key());
}

function doPost(e) {
  try {
    if (!e.parameter || e.parameter.key !== key()) return reply({ ok: false, error: 'Wrong key.' });
    const boards = JSON.parse(e.postData.contents).boards;
    if (!Array.isArray(boards)) return reply({ ok: false, error: 'No boards.' });
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try { boards.forEach(function (b) { if (TABS.indexOf(b.tab) >= 0 && Array.isArray(b.rows)) write(b.tab, b.rows); }); } finally { lock.releaseLock(); }
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}
function doGet() { return reply({ ok: true, message: 'Sixth Rotation leaderboard is running.' }); }

function write(tab, list) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), now = new Date();
  const sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
  const head = HEAD.concat(TEAM[tab.split(' ')[0]]);
  const rows = list.slice(0, TOP).map(function (r, i) { return [i + 1, clean(r[0]), Number(r[1]) || 0, Number(r[2]) || 0, Number(r[3]) || 0, now, clean(r[4]), clean(r[5]), clean(r[6], 600)]; });
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (rows.length) {
    sh.getRange(2, 7, rows.length, 1).setNumberFormat('@'); // plain text, or 1-1-3 becomes a date
    sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  }
  const last = sh.getLastRow(), keep = rows.length + 1;
  if (last > keep) sh.getRange(keep + 1, 1, last - keep, sh.getLastColumn()).clearContent();
}
// Stop text that starts with = + - @ from being read as a formula.
function clean(v, max) {
  const s = String(v == null ? '' : v).slice(0, max || 40);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function reply(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
