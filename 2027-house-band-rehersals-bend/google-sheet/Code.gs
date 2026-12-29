/**
 * Rehearsal Tracker → Google Sheet
 *
 * Setup:
 *  1. Create a Google Sheet, then Extensions > Apps Script. Paste this file in and save.
 *  2. Project Settings > Script Properties: add PASSCODE with a long passcode of your choice.
 *  3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *  4. In the tracker's Settings, enter the web app link (ends in /exec) and the passcode.
 *
 * "Anyone" only means the phone can reach this script. Nothing is read or
 * written without the passcode, and the Sheet itself stays private.
 * Tabs and headings are created automatically.
 */
const LISTS = { songs: 'Songs', leaders: 'Leaders', rooms: 'Rooms', vocals: 'Vocals' };

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const data = JSON.parse(e.postData.contents);
    const passcode = PropertiesService.getScriptProperties().getProperty('PASSCODE');
    if (!passcode) return reply({ ok: false, error: 'PASSCODE is not set in Script Properties' });
    if (data.passcode !== passcode) return reply({ ok: false, error: 'wrong passcode' });

    lock.waitLock(20000);
    if (data.rehearsal) upsert('Rehearsals', 'Rehearsal ID', [data.rehearsal]);
    if (data.songs && data.songs.length) upsert('Songs', 'Song ID', data.songs);
    return reply({ ok: true, lists: syncLists(data.lists || {}, data.added || {}) });
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function getTab(name) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  return book.getSheetByName(name) || book.insertSheet(name);
}

/** Updates the row with the same ID, or adds one. New fields become new columns. */
function upsert(tabName, idField, records) {
  const tab = getTab(tabName);
  let headings = tab.getLastColumn() ? tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0] : [];
  const missing = Object.keys(records[0]).filter(k => !headings.includes(k));
  if (missing.length) {
    tab.getRange(1, headings.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    headings = headings.concat(missing);
    tab.setFrozenRows(1);
  }
  const idCol = headings.indexOf(idField) + 1;
  const count = tab.getLastRow() - 1;
  const ids = count > 0 ? tab.getRange(2, idCol, count, 1).getValues().map(r => String(r[0])) : [];

  records.forEach(rec => {
    let i = ids.indexOf(rec[idField]);
    if (i < 0) i = ids.push(rec[idField]) - 1;
    const range = tab.getRange(i + 2, 1, 1, headings.length);
    // Keep any columns you add yourself, formulas included
    const formulas = range.getFormulas()[0];
    const old = range.getValues()[0].map((v, c) => formulas[c] || safe(v));
    range.setValues([headings.map((h, c) => h in rec ? safe(rec[h]) : missing.includes(h) ? '' : old[c])]);
  });
}

/** Stops typed text such as "=..." from being run as a formula. */
function safe(v) {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && /^[=+@-]/.test(v) ? "'" + v : v;
}

/** The Lists tab feeds the app's choices. Empty columns are filled from the phone the first time. */
function syncLists(fromPhone, added) {
  const tab = getTab('Lists');
  const out = {};
  Object.keys(LISTS).forEach((key, i) => {
    const col = i + 1;
    tab.getRange(1, col).setValue(LISTS[key]).setFontWeight('bold');
    const rows = Math.max(tab.getLastRow() - 1, 1);
    let values = tab.getRange(2, col, rows, 1).getDisplayValues().map(r => r[0].trim()).filter(String);
    if (!values.length && fromPhone[key] && fromPhone[key].length) {
      values = fromPhone[key];
      tab.getRange(2, col, values.length, 1).setValues(values.map(v => [safe(v)]));
    }
    (added[key] || []).filter(v => !values.includes(v)).forEach(v => {
      let row = 2;
      while (tab.getRange(row, col).getDisplayValues()[0][0]) row++;
      tab.getRange(row, col).setValue(safe(v));
      values.push(v);
    });
    out[key] = values;
  });
  return out;
}
