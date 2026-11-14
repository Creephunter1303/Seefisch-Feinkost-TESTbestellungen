// Nachbau der Google-Dienste für werkzeuge/backend_test/test.js – Aufruf siehe dort.
// Minimaler Nachbau der Google-Dienste – nur was Code.gs benutzt.
var LOG = [];
function colNr(b) { return b.charCodeAt(0) - 64; }
function FakeSheet(name, rows) {
  this.name = name; this.d = rows || []; this.maxRows = 1000; this.maxCols = 26; this.frozen = 0;
}
FakeSheet.prototype = {
  getName() { return this.name; },
  getLastRow() { for (let i = this.d.length; i > 0; i--) if (this.d[i - 1] && this.d[i - 1].some((v) => v !== '' && v !== null && v !== undefined)) return i; return 0; },
  getLastColumn() { return this.d.reduce((m, r) => Math.max(m, r.length), 0); },
  getMaxRows() { return Math.max(this.maxRows, this.d.length); },
  getMaxColumns() { return this.maxCols; },
  insertColumnsAfter(a, n) { this.maxCols += n; },
  insertRowsAfter(a, n) { this.maxRows += n; },
  getFrozenRows() { return this.frozen; }, setFrozenRows(n) { this.frozen = n; },
  cell(r, c) { while (this.d.length < r) this.d.push([]); const row = this.d[r - 1]; while (row.length < c) row.push(''); return row; },
  getRange(r, c, nr, nc) {
    if (typeof r === 'string') {
      const m = /^([A-Z])(\d+)(?::([A-Z])(\d*))?$/.exec(r);
      return new FakeRange(this, Number(m[2]), colNr(m[1]), m[3] ? 1000 : 1, 1);
    }
    if (r + (nr || 1) - 1 > this.getMaxRows()) throw new Error('Bereich außerhalb des Blatts');
    if (c + (nc || 1) - 1 > this.maxCols) throw new Error('Spalten außerhalb des Blatts');
    return new FakeRange(this, r, c, nr || 1, nc || 1);
  },
  getDataRange() { return new FakeRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); },
  appendRow(v) { const r = this.getLastRow() + 1; const row = this.cell(r, v.length); v.forEach((x, i) => { row[i] = x; }); },
  deleteRows(r, n) { this.d.splice(r - 1, n); },
  getActiveRange() { return AKTIV_ZEILE ? new FakeRange(this, AKTIV_ZEILE, 1, 1, 1) : null; },
};
var AKTIV_ZEILE = 0; var AKTIV_BLATT = '';
function FakeRange(s, r, c, nr, nc) { this.s = s; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
FakeRange.prototype = {
  getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) { const rr = this.s.d[this.r + i - 1]; const v = rr ? rr[this.c + j - 1] : undefined; row.push(v === undefined ? '' : v); } out.push(row); } return out; },
  getValue() { return this.getValues()[0][0]; },
  setValues(v) { if (v.length !== this.nr || v[0].length !== this.nc) throw new Error('Größe passt nicht: ' + v.length + 'x' + v[0].length + ' statt ' + this.nr + 'x' + this.nc); v.forEach((row, i) => row.forEach((x, j) => { this.s.cell(this.r + i, this.c + j)[this.c + j - 1] = x; })); return this; },
  setValue(x) { this.s.cell(this.r, this.c)[this.c - 1] = x; return this; },
  setNumberFormat() { return this; }, setFontWeight() { return this; },
  getRow() { return this.r; }, getSheet() { return this.s; },
  getFormula() { return ''; }, setFormula() { return this; }, getDisplayValue() { return String(this.getValue()); },
  setDataValidation() { return this; },
  createTextFinder(t) { const rg = this; return { matchEntireCell() { return this; }, matchCase() { return this; },
    findNext() { const v = rg.getValues(); for (let i = 0; i < v.length; i++) if (String(v[i][0]) === t) return new FakeRange(rg.s, rg.r + i, rg.c, 1, 1); return null; } }; },
};
var SHEETS = {};
var SS = {
  getSheetByName(n) { return SHEETS[n] || null; },
  insertSheet(n) { SHEETS[n] = new FakeSheet(n, []); return SHEETS[n]; },
  getActiveSheet() { return SHEETS[AKTIV_BLATT]; },
  getId() { return 'TEST-ID'; }, getRangeByName() { return {}; }, setNamedRange() {},
};
var FLUSHES = 0;
function FakeRegel() { const r = { requireValueInList() { return r; }, requireValueInRange() { return r; }, requireDate() { return r; }, setHelpText() { return r; }, setAllowInvalid() { return r; }, build() { return {}; } }; return r; }
var SpreadsheetApp = { getActiveSpreadsheet() { return SS; }, openById() { return SS; }, flush() { FLUSHES++; }, newDataValidation: FakeRegel,
  getUi() { return { alert(a, b) { LOG.push('ALERT ' + a + ' ' + (b || '')); }, ButtonSet: { OK: 1 }, createMenu() { return { addItem() { return this; }, addToUi() {} }; } }; } };
var CACHE = {};
var CacheService = { getScriptCache() { return { get(k) { return CACHE[k] || null; }, put(k, v) { CACHE[k] = v; }, remove(k) { delete CACHE[k]; } }; } };
var LockService = { getScriptLock() { return { waitLock() {}, tryLock() { return true; }, releaseLock() {} }; } };
var PROPS = {};
var PropertiesService = { getScriptProperties() { return { getProperty(k) { return PROPS[k] || null; }, setProperty(k, v) { PROPS[k] = v; } }; } };
var EVENTS = {}; var EV_NR = 0; var KAL_DA = true; var KAL_SUCHE = 0;
function FakeEvent(id, t, d, o) { this.id = id; this.t = t; this.d = d; this.desc = o.description; }
FakeEvent.prototype = { getId() { return this.id; }, setTitle(t) { this.t = t; }, setDescription(x) { this.desc = x; }, setAllDayDate(d) { this.d = d; }, deleteEvent() { delete EVENTS[this.id]; } };
var KAL = { getId() { return 'kal-1'; }, getName() { return 'Bestellungen'; },
  getEventById(id) { return EVENTS[id] || null; },
  createAllDayEvent(t, d, o) { const id = 'ev' + (++EV_NR); EVENTS[id] = new FakeEvent(id, t, d, o); return EVENTS[id]; } };
var CalendarApp = { getCalendarsByName(n) { KAL_SUCHE++; return KAL_DA && n === 'Bestellungen' ? [KAL] : []; }, getCalendarById(id) { return KAL_DA && id === 'kal-1' ? KAL : null; } };
function pad(n) { return (n < 10 ? '0' : '') + n; }
var Utilities = {
  formatDate(d, tz, f) { return f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())); },
  computeDigest(a, t) { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return [h & 255, (h >> 8) & 255, (h >> 16) & 255]; },
  DigestAlgorithm: { MD5: 1 }, Charset: { UTF_8: 1 },
};
var Session = { getScriptTimeZone() { return 'Europe/Berlin'; }, getEffectiveUser() { return { getEmail() { return 'ich@example.org'; } }; } };
var MAILS = [];
var MAIL_KAPUTT = false;
var MailApp = { sendEmail(o) { if (MAIL_KAPUTT) throw new Error('Kontingent erschöpft'); MAILS.push(o); }, getRemainingDailyQuota() { return 100; } };
var ContentService = { createTextOutput(t) { return { text: t, setMimeType() { return this; } }; }, MimeType: { JSON: 1 } };
var Logger = { log(x) { LOG.push(x); } };
var TRIGGERS = [];
var ScriptApp = { getProjectTriggers() { return TRIGGERS.map((n) => ({ getHandlerFunction() { return n; } })); },
  newTrigger(n) { const b = { timeBased() { return b; }, everyMinutes() { return b; }, atHour() { return b; }, everyDays() { return b; }, forSpreadsheet() { return b; }, onChange() { return b; }, create() { TRIGGERS.push(n); } }; return b; } };
