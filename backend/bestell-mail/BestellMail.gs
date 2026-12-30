/**
 * Bestell-Mails aus Supabase – eigenständiges Google-Skript, unabhängig von Code.gs. Anleitung: docs/bestell-mail-einrichten.md
 *
 * Zeiten, Abholtage und Empfänger stehen wie bisher im Blatt „Bestell-Mails" der Google-Tabelle.
 * Die Bestellungen kommen aus Supabase – ohne Kunde, Telefon und Mitarbeiter (die Datenbank gibt sie hier gar nicht heraus).
 *
 * Skripteigenschaften (Projekteinstellungen, nie hier im Code):
 *   TABELLE           Link zur Google-Tabelle
 *   MAIL_LINK         aus Supabase: select test.mail_link();
 *   ALTE_MAILS_AUS    „ja" erst, wenn der Auslöser „bestellMailsPruefen" im alten Skript gelöscht ist
 *
 * Von Hand starten: testMail (nur an mich), einschalten, ausschalten.
 */

const MAIL_BLATT = 'Bestell-Mails';
const MAIL_ZONE = 'Europe/Berlin';
const MAIL_WARNEN_NACH_MIN = 60;
const MAIL_TAGE = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6 };
const MAIL_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MAIL_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

/** Schickt jede eingestellte Mail einmal sofort – nur an das eigene Konto. Ändert nichts in der Tabelle. */
function testMail() {
  const blatt = blattHolen_();
  const an = Session.getEffectiveUser().getEmail();
  let n = 0;
  for (let zeile = 2; zeile <= blatt.getLastRow(); zeile++) {
    const z = zeileLesen_(blatt, zeile);
    if (!z.aktiv) continue;
    if (z.zeitFehler) { Logger.log('Zeile ' + zeile + ': ' + z.zeitFehler); continue; }
    senden_(z, new Date(), [an], true);
    n++;
  }
  Logger.log(n + ' Test-Mail(s) an ' + an + ' geschickt. Die eingetragenen Empfänger bekommen nichts.');
  return n;
}

function einschalten() {
  if (text_(eigenschaft_('ALTE_MAILS_AUS')).toLowerCase() !== 'ja') {
    throw new Error('Noch nicht eingeschaltet: Erst im alten Skript den Auslöser „bestellMailsPruefen" löschen, dann hier ALTE_MAILS_AUS = ja eintragen. Sonst kommen Mails doppelt.');
  }
  blattHolen_();
  const heute = datumText_(new Date());
  abrufen_(heute, heute); // Schlüssel und Verbindung prüfen, bevor es losgeht
  ausschalten();
  ScriptApp.newTrigger('mailsPruefen').timeBased().everyMinutes(10).create();
  Logger.log('Eingeschaltet: Alle 10 Minuten wird geprüft, ob eine Mail fällig ist.');
}

function ausschalten() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'mailsPruefen').forEach((t) => ScriptApp.deleteTrigger(t));
}

/** Zeitauslöser. Fällig = heute ist der Versand-Tag, die Uhrzeit ist erreicht und heute wurde noch nicht gesendet. */
function mailsPruefen() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return 0;
  try {
    return versenden_(blattHolen_(), new Date());
  } finally {
    lock.releaseLock();
  }
}

function versenden_(blatt, jetzt) {
  let gesendet = 0;
  for (let zeile = 2; zeile <= blatt.getLastRow(); zeile++) {
    const z = zeileLesen_(blatt, zeile);
    if (!z.aktiv || z.versandTag !== jetzt.getDay()) continue;
    const faellig = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate(), z.stunde || 0, z.minute || 0);
    if (jetzt < faellig || (z.zuletzt && z.zuletzt >= faellig)) continue;
    const fehler = z.zeitFehler || z.empfaengerFehler;
    if (fehler) {
      const hinweis = '⚠ ' + kurz_(jetzt) + ' nicht gesendet: ' + fehler;
      if (text_(blatt.getRange(zeile, 8).getValue()) !== hinweis) blatt.getRange(zeile, 8).setValue(hinweis);
      continue;
    }
    let n;
    try {
      n = senden_(z, jetzt, z.empfaenger, false);
    } catch (err) {
      blatt.getRange(zeile, 8).setValue('⚠ ' + uhr_(jetzt) + ' Fehler: ' + err.message + ' (nächster Versuch in 10 Minuten)');
      warnen_(zeile, jetzt, faellig, err.message);
      continue;
    }
    blatt.getRange(zeile, 7, 1, 2).setValues([[jetzt, n + ' Bestellung(en) an ' + z.empfaenger.length + ' Empfänger']]);
    SpreadsheetApp.flush();
    gesendet++;
  }
  return gesendet;
}

/** Klappt es eine Stunde lang nicht: einmal am Tag eine Warnung an das eigene Konto. */
function warnen_(zeile, jetzt, faellig, meldung) {
  if (jetzt - faellig < MAIL_WARNEN_NACH_MIN * 60000) return;
  const p = PropertiesService.getScriptProperties();
  const schon = 'GEWARNT_' + zeile;
  if (p.getProperty(schon) === datumText_(jetzt)) return;
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(), name: 'Seefisch Bestellungen', subject: '⚠ Bestell-Mail konnte nicht gesendet werden',
    body: 'Die Bestell-Mail (Blatt „' + MAIL_BLATT + '", Zeile ' + zeile + ') war um ' + uhr_(faellig) + ' fällig.\n\nFehler: ' + meldung +
      '\n\nEs wird bis Mitternacht alle 10 Minuten neu versucht. Bitte so lange in der App nachsehen.',
  });
  p.setProperty(schon, datumText_(jetzt));
}

function zeileLesen_(blatt, zeile) {
  const w = blatt.getRange(zeile, 1, 1, 8).getValues()[0];
  const anzeige = blatt.getRange(zeile, 2).getDisplayValue(); // Uhrzeit so, wie sie in der Zelle steht
  const z = {
    versandTag: tag_(w[0]), von: tag_(w[2]), bis: text_(w[3]) ? tag_(w[3]) : tag_(w[2]),
    empfaenger: text_(w[4]).split(/[\s,;]+/).filter((x) => x),
    aktiv: text_(w[5]).toLowerCase() !== 'nein' && text_(w[0]) !== '',
    zuletzt: w[6] instanceof Date && !isNaN(w[6].getTime()) ? w[6] : null,
  };
  const uhr = /^(\d{1,2})(?:[:.](\d{2}))?/.exec(text_(anzeige));
  if (uhr && Number(uhr[1]) < 24 && Number(uhr[2] || 0) < 60) { z.stunde = Number(uhr[1]); z.minute = Number(uhr[2] || 0); }

  if (z.versandTag === null) z.zeitFehler = 'Versand-Tag unklar (Mo, Di, Mi, Do, Fr, Sa oder So).';
  else if (z.stunde === undefined) z.zeitFehler = 'Uhrzeit unklar (z. B. 8:00).';
  else if (z.von === null || z.bis === null) z.zeitFehler = 'Abholtage „von" / „bis" unklar (Mo, Di, Mi, Do, Fr, Sa oder So).';
  const falsch = z.empfaenger.filter((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  if (!z.empfaenger.length) z.empfaengerFehler = 'Keine Empfänger eingetragen.';
  else if (falsch.length) z.empfaengerFehler = 'Keine gültige Mail-Adresse: ' + falsch.join(', ');
  return z;
}

/** Nächster „von"-Tag (heute zählt mit) bis zum nächsten „bis"-Tag danach. */
function mailZeitraum_(jetzt, von, bis) {
  const start = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  start.setDate(start.getDate() + (von - start.getDay() + 7) % 7);
  const ende = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  ende.setDate(ende.getDate() + (bis - von + 7) % 7);
  return { start: start, ende: ende };
}

/** Holt die offenen Bestellungen. Wirft bei jedem Problem einen Fehler – nie eine leere Liste als „keine Bestellungen". */
function abrufen_(von, bis) {
  const teile = /^(https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/bestellungen(?:-test)?)#mail=([0-9a-f]{48})$/.exec(text_(eigenschaft_('MAIL_LINK')));
  if (!teile) throw new Error('Skripteigenschaft MAIL_LINK fehlt oder ist unvollständig.');
  let antwort;
  try {
    antwort = UrlFetchApp.fetch(teile[1], {
      method: 'post', contentType: 'text/plain;charset=utf-8', muteHttpExceptions: true,
      payload: JSON.stringify({ aktion: 'mail', schluessel: teile[2], von: von, bis: bis }),
    });
  } catch (err) {
    throw new Error('Supabase ist nicht erreichbar.');
  }
  if (antwort.getResponseCode() !== 200) throw new Error('Supabase antwortet nicht richtig (Fehler ' + antwort.getResponseCode() + ').');
  let json;
  try { json = JSON.parse(antwort.getContentText()); } catch (err) { throw new Error('Unerwartete Antwort von Supabase.'); }
  if (!json.ok || !Array.isArray(json.bestellungen)) throw new Error(json.fehler || 'Unerwartete Antwort von Supabase.');
  return json.bestellungen;
}

/** Baut die Mail und verschickt sie; Ergebnis = Zahl der offenen Bestellungen darin. */
function senden_(z, jetzt, an, test) {
  const zr = mailZeitraum_(jetzt, z.von, z.bis);
  const von = datumText_(zr.start);
  const bis = datumText_(zr.ende);
  const liste = abrufen_(von, bis);

  const zeitraum = kurz_(zr.start) + (bis !== von ? ' – ' + kurz_(zr.ende) : '');
  const betreff = (test ? '[Test] ' : '') + 'Offene Bestellungen ' + zeitraum + ': ' + (liste.length || 'keine');
  const text = ['Offene Bestellungen – Abholung ' + lang_(zr.start) + (bis !== von ? ' bis ' + lang_(zr.ende) : ''), ''];
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:640px">',
    '<div style="font-size:22px;font-weight:bold;color:#0B3D66">Offene Bestellungen</div>',
    '<div style="font-size:15px;color:#3F4856;margin:4px 0 16px">Abholung ' + html_(lang_(zr.start)) +
      (bis !== von ? ' bis ' + html_(lang_(zr.ende)) : '') + ' · ' + liste.length + ' Bestellung' + (liste.length === 1 ? '' : 'en') + '</div>',
  ];
  if (!liste.length) {
    html.push('<div style="font-size:16px;padding:12px 0">Keine offenen Bestellungen in diesem Zeitraum.</div>');
    text.push('Keine offenen Bestellungen in diesem Zeitraum.');
  }
  let tag = '';
  liste.forEach((b) => {
    if (b.datum !== tag) {
      tag = b.datum;
      const t = tag.split('-').map(Number);
      const d = new Date(t[0], t[1] - 1, t[2]);
      const anzahl = liste.filter((x) => x.datum === tag).length;
      html.push('<div style="font-size:16px;font-weight:bold;color:#0B3D66;border-bottom:2px solid #0B3D66;padding:18px 0 4px;margin-bottom:4px">' +
        html_(lang_(d)) + ' <span style="font-weight:normal;color:#3F4856;font-size:14px">· ' + anzahl + '</span></div>');
      text.push('', '== ' + lang_(d) + ' ==');
    }
    const neben = [b.sonder ? 'Sonderabholung · ' + b.markt : b.markt, b.paket ? 'Paket ' + b.paket : '', b.dauer ? 'Dauerbestellung' : ''].filter((x) => x);
    html.push('<div style="padding:10px 0;border-bottom:1px solid #D5DCE3">' +
      '<div style="font-size:18px;font-weight:bold;line-height:1.35">' + html_(b.bestellung).replace(/\n/g, '<br>') + '</div>' +
      (b.kommentar ? '<div style="font-size:14px;color:#1F2937;margin-top:3px">💬 ' + html_(b.kommentar).replace(/\n/g, '<br>') + '</div>' : '') +
      '<div style="font-size:13px;color:#6B7280;margin-top:3px">' + neben.map(html_).join(' · ') + '</div></div>');
    text.push('', b.bestellung + (b.kommentar ? '\n  Kommentar: ' + b.kommentar : ''), '  ' + neben.join(' · '));
  });
  const fuss = 'Automatisch aus der Bestell-App · Stand ' + Utilities.formatDate(jetzt, MAIL_ZONE, 'dd.MM. HH:mm') +
    ' · nur offene Bestellungen. Namen und Telefonnummern stehen nur in der App.';
  html.push('<div style="font-size:12px;color:#6B7280;margin-top:20px">' + html_(fuss) + '</div></div>');
  text.push('', '—', fuss);

  MailApp.sendEmail({ to: an.join(','), subject: betreff, body: text.join('\n'), htmlBody: html.join(''), name: 'Seefisch Bestellungen' });
  return liste.length;
}

function blattHolen_() {
  const link = text_(eigenschaft_('TABELLE'));
  if (!link) throw new Error('Skripteigenschaft TABELLE fehlt (Link zur Google-Tabelle).');
  const blatt = SpreadsheetApp.openByUrl(link).getSheetByName(MAIL_BLATT);
  if (!blatt) throw new Error('Blatt „' + MAIL_BLATT + '" fehlt in der Tabelle.');
  return blatt;
}

function eigenschaft_(name) { return PropertiesService.getScriptProperties().getProperty(name); }
function text_(wert) { return String(wert === null || wert === undefined ? '' : wert).trim(); }
function tag_(wert) { const t = MAIL_TAGE[text_(wert).slice(0, 2).toLowerCase()]; return t === undefined ? null : t; }
function datumText_(d) { return Utilities.formatDate(d, MAIL_ZONE, 'yyyy-MM-dd'); }
function uhr_(d) { return Utilities.formatDate(d, MAIL_ZONE, 'HH:mm'); }
function kurz_(d) { return MAIL_KURZ[d.getDay()] + ' ' + Utilities.formatDate(d, MAIL_ZONE, 'dd.MM.'); }
function lang_(d) { return MAIL_LANG[d.getDay()] + ', ' + Utilities.formatDate(d, MAIL_ZONE, 'dd.MM.'); }
function html_(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
