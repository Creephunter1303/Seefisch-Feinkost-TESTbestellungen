// Logik-Test für backend/Code.gs ohne Google (Tabelle, Kalender, Zwischenspeicher sind nachgebaut).
// Aufruf auf dem Mac (im Projektordner):
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc \
//     werkzeuge/backend_test/fake.js backend/Code.gs werkzeuge/backend_test/test.js
var FEHLER = 0;
function ok(bed, text) { if (!bed) { FEHLER++; print('✗ ' + text); } else print('✓ ' + text); }
function post(o) { const r = doPost({ postData: { contents: JSON.stringify(Object.assign({ schluessel: 'S'.repeat(20), geraet: 'G-1' }, o)) } }); return JSON.parse(r.text); }
function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function tagMit(wt, ab) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (ab || 0)); while (d.getDay() !== wt) d.setDate(d.getDate() + 1); return d; }

SHEETS['Konfiguration'] = new FakeSheet('Konfiguration', [['Mitarbeiter', '', 'Markt', 'Tage', 'Fahrzeug'], ['Test-Anna', '', 'Celle', 'Mi, Sa', 'Seico'], ['Test-Ben', '', 'Uetze', 'Do', 'Borco']]);
SHEETS['Tablets'] = new FakeSheet('Tablets', [['Tablet', 'Schlüssel', 'Aktiv', 'Link', 'Zuletzt', 'Notiz'], ['Seico', 'S'.repeat(20), 'Ja', '', '', '']]);
SHEETS['Einstellungen'] = new FakeSheet('Einstellungen', [['Einstellung', 'Wert', 'Erklärung'], ['Kalender-Spiegelung', 'Ja', ''], ['Kalender-Name', 'Bestellungen', ''], ['Admin-PIN', 4711, '']]);
SHEETS['Bestellungen'] = new FakeSheet('Bestellungen', [KOPF_BESTELLUNGEN.slice(0, 20)]);

einrichten();
ok(SHEETS['Bestellungen'].d[0][20] === 'Kalender-Abgleich', 'Einrichten ergänzt Spalte U „Kalender-Abgleich"');
ok(TRIGGERS.join() === 'kalenderNachziehen,nachtsArchivieren,bestellMailsPruefen,beiAenderung', 'Einrichten legt alle vier Auslöser an');
einrichten();
ok(TRIGGERS.length === 4, 'Zweites Einrichten legt keine doppelten Auslöser an');
ok(SHEETS['Einstellungen'].d.some((z) => z[0] === 'Archivieren nach Tagen' && z[1] === 'Nein'), 'Einstellung „Archivieren nach Tagen" = Nein angelegt');

let r = post({ aktion: 'laden' });
ok(r.ok && r.zeit && r.zeit.schritte.tablet !== undefined && r.zeit.schritte.lesen !== undefined, 'Laden liefert Messwerte: ' + JSON.stringify(r.zeit));
ok(r.konfig.maerkte.length === 2, 'Laden liefert Konfiguration');

const mi = tagMit(3, 1);
r = post({ aktion: 'neu', id: 'B-AAAAAAAA', mitarbeiter: 'Test-Anna', markt: 'Celle', datum: iso(mi), kunde: 'Kunde 1', bestellung: '1 kg Lachs', kontakt: '01711234567', kommentar: '' });
ok(r.ok && r.bestellung.kunde === 'Kunde 1' && r.bestellung.datum === iso(mi) && r.bestellung.status === 'offen' && !r.warnung, 'Neu: gespeichert, Antwort ohne Kalender-Warnung');
ok(r.bestellung.kontakt === '01711234567', 'Neu: Kontakt mit führender 0 in der Antwort');
ok(r.zeit.schritte.kalender === undefined && r.zeit.schritte.schreiben !== undefined, 'Neu: kein Kalender-Schritt mehr beim Speichern');
const b = SHEETS['Bestellungen'];
ok(b.getLastRow() === 2 && b.d[1][SP.KALENDER - 1] === 'wartet' && b.d[1][SP.EVENT - 1] === '', 'Neu: Zeile mit „wartet", noch kein Termin');
ok(Object.keys(EVENTS).length === 0, 'Neu: Kalender noch nicht angefasst');
const vergleich = JSON.stringify(r.bestellung);
ok(JSON.stringify(zeileZuBestellung_(b.d[1])) === vergleich, 'Neu: Antwort = gelesene Zeile');

r = post({ aktion: 'neu', id: 'B-AAAAAAAA', mitarbeiter: 'Test-Anna', markt: 'Celle', datum: iso(mi), kunde: 'Kunde 1', bestellung: '1 kg Lachs' });
ok(r.ok && b.getLastRow() === 2, 'Neu doppelt gesendet: keine zweite Zeile');

kalenderNachziehen();
ok(Object.keys(EVENTS).length === 1 && b.d[1][SP.KALENDER - 1] === '' && b.d[1][SP.EVENT - 1] === 'ev1', 'Nachziehen: Termin angelegt, Marke geleert');
ok(EVENTS.ev1.t === 'Bestellung: Kunde 1 – Celle', 'Termin-Titel stimmt');
const suchen = KAL_SUCHE;
kalenderNachziehen();
ok(KAL_SUCHE === suchen, 'Nachziehen ohne Arbeit sucht den Kalender gar nicht');

const sa = tagMit(6, 1);
r = post({ aktion: 'aendern', id: 'B-AAAAAAAA', mitarbeiter: 'Test-Ben', markt: 'Celle', datum: iso(sa), kunde: 'Kunde 1b', bestellung: '2 kg Lachs', kontakt: '', kommentar: 'eilig' });
ok(r.ok && r.bestellung.kunde === 'Kunde 1b' && r.bestellung.datum === iso(sa) && r.bestellung.geaendertVon === 'Test-Ben', 'Ändern: Antwort aktuell');
ok(JSON.stringify(zeileZuBestellung_(b.d[1])) === JSON.stringify(r.bestellung), 'Ändern: Antwort = gelesene Zeile');
ok(b.d[1][SP.KALENDER - 1] === 'wartet', 'Ändern: Termin vorgemerkt');
kalenderNachziehen();
ok(EVENTS.ev1.t === 'Bestellung: Kunde 1b – Celle' && iso(EVENTS.ev1.d) === iso(sa), 'Nachziehen: Termin geändert (Titel, Tag)');

r = post({ aktion: 'status', id: 'B-AAAAAAAA', status: 'abgeholt', zeit: new Date().toISOString() });
ok(r.ok && r.bestellung.status === 'abgeholt' && r.bestellung.abgeholtAm, 'Abgeholt: Antwort');
ok(JSON.stringify(zeileZuBestellung_(b.d[1])) === JSON.stringify(r.bestellung), 'Abgeholt: Antwort = gelesene Zeile');
kalenderNachziehen();
ok(EVENTS.ev1.t.indexOf('✓ ') === 0, 'Nachziehen: ✓ im Termin');
r = post({ aktion: 'status', id: 'B-AAAAAAAA', status: 'offen' });
ok(r.ok && r.bestellung.status === 'offen' && !r.bestellung.abgeholtAm, 'Rückgängig: wieder offen');

r = post({ aktion: 'stornieren', id: 'B-AAAAAAAA', mitarbeiter: 'Test-Anna' });
ok(r.ok && r.bestellung.status === 'storniert' && r.bestellung.storniertVon === 'Test-Anna', 'Storno: Antwort');
ok(JSON.stringify(zeileZuBestellung_(b.d[1])) === JSON.stringify(r.bestellung), 'Storno: Antwort = gelesene Zeile');
kalenderNachziehen();
ok(Object.keys(EVENTS).length === 0 && b.d[1][SP.EVENT - 1] === '' && b.d[1][SP.KALENDER - 1] === '', 'Nachziehen: Termin bei Storno gelöscht');
r = post({ aktion: 'status', id: 'B-AAAAAAAA', status: 'offen' });
ok(r.ok && r.bestellung.status === 'offen' && !r.bestellung.storniertVon, 'Storno aufheben');
kalenderNachziehen();
ok(Object.keys(EVENTS).length === 1, 'Nachziehen: Termin nach Storno-Aufheben neu angelegt');

// Kalender fehlt → 5 Versuche, dann Ruhe; Menü versucht erneut
KAL_DA = false; delete PROPS.KALENDER;
r = post({ aktion: 'neu', id: 'B-BBBBBBBB', mitarbeiter: 'Test-Anna', markt: 'Uetze', datum: iso(tagMit(4, 1)), kunde: 'Kunde 2', bestellung: 'x' });
ok(r.ok, 'Neu speichert auch ohne Kalender sofort');
for (let i = 0; i < 7; i++) kalenderNachziehen();
ok(/^Fehler \(5\/5\): Kalender/.test(b.d[2][SP.KALENDER - 1]), 'Kalender fehlt: nach 5 Versuchen „Fehler (5/5)" – ' + b.d[2][SP.KALENDER - 1]);
KAL_DA = true;
kalenderNachziehen();
ok(/^Fehler \(5\/5\)/.test(b.d[2][SP.KALENDER - 1]), 'Aufgegeben: Auslöser versucht es nicht weiter');
kalenderJetztAbgleichen();
ok(b.d[2][SP.KALENDER - 1] === '' && b.d[2][SP.EVENT - 1], 'Menü „Kalender jetzt abgleichen" holt es nach');

// Zwischenspeicher: Tablet sperren
SHEETS['Tablets'].d[1][2] = 'Nein';
r = post({ aktion: 'laden' });
ok(r.ok, 'Ohne onEdit: Sperre wirkt erst nach Ablauf des Zwischenspeichers (erwartet)');
onEdit({ range: SHEETS['Tablets'].getRange(2, 3) });
r = post({ aktion: 'laden' });
ok(!r.ok && r.code === 'schluessel', 'Nach Hand-Änderung (onEdit) sofort gesperrt');
SHEETS['Tablets'].d[1][2] = 'Ja'; onEdit({ range: SHEETS['Tablets'].getRange(2, 3) });

// Kalender-Spiegelung aus
SHEETS['Einstellungen'].d[1][1] = 'Nein'; onEdit({ range: SHEETS['Einstellungen'].getRange(2, 2) });
r = post({ aktion: 'neu', id: 'B-CCCCCCCC', mitarbeiter: 'Test-Anna', markt: 'Celle', datum: iso(mi), kunde: 'Kunde 3', bestellung: 'y' });
ok(r.ok && b.d[3][SP.KALENDER - 1] === '', 'Spiegelung aus: keine Marke');
SHEETS['Einstellungen'].d[1][1] = 'Ja'; onEdit({ range: SHEETS['Einstellungen'].getRange(2, 2) });

// Archiv
function alt(id, tageZurueck, marke) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - tageZurueck); const z = new Array(21).fill(''); z[SP.ID - 1] = id; z[SP.DATUM - 1] = d; z[SP.KUNDE - 1] = id; z[SP.KALENDER - 1] = marke || ''; b.appendRow(z); }
alt('A1', 100); alt('A2', 90); alt('J1', 3); alt('A3', 80); alt('A4', 70, 'wartet'); alt('A5', 61); alt('J2', 59);
const vorher = b.getLastRow();
nachtsArchivieren();
ok(b.getLastRow() === vorher && !SHEETS['Archiv'], 'Archiv aus („Nein"): nichts passiert');
const ez = SHEETS['Einstellungen'].d.findIndex((z) => z[0] === 'Archivieren nach Tagen');
SHEETS['Einstellungen'].d[ez][1] = 60; onEdit({ range: SHEETS['Einstellungen'].getRange(ez + 1, 2) });
nachtsArchivieren();
const rest = b.d.slice(1).map((z) => z[SP.ID - 1]);
ok(rest.join() === 'B-AAAAAAAA,B-BBBBBBBB,B-CCCCCCCC,J1,A4,J2', 'Archiv: richtige Zeilen bleiben – ' + rest.join());
ok(SHEETS['Archiv'].d.slice(1).map((z) => z[SP.ID - 1]).join() === 'A1,A2,A3,A5', 'Archiv: alte Zeilen verschoben – ' + SHEETS['Archiv'].d.slice(1).map((z) => z[SP.ID - 1]).join());
ok(SHEETS['Archiv'].d[0][0] === 'Zeitstempel', 'Archiv hat Überschriften');
r = post({ aktion: 'status', id: 'J2', status: 'abgeholt' });
ok(r.ok, 'Nach dem Archivieren findet die App Bestellungen weiter');
SHEETS['Einstellungen'].d[ez][1] = 5; onEdit({ range: SHEETS['Einstellungen'].getRange(ez + 1, 2) });
ok(archivTage_(einstellungen_(SS)) === 0, 'Archiv unter 14 Tagen gilt als aus');

r = post({ aktion: 'pin', pin: '4711' });
ok(r.ok && r.richtig, 'PIN-Prüfung über Zwischenspeicher');
r = post({ aktion: 'neu', id: 'B-DDDDDDDD', mitarbeiter: 'Zoe', markt: 'Celle', datum: iso(mi), kunde: 'K', bestellung: 'y' });
ok(!r.ok && /Unbekannter Mitarbeiter/.test(r.fehler) && r.zeit, 'Ablehnung kommt mit Messwerten zurück');
SHEETS['Konfiguration'].d = [['Mitarbeiter']]; onEdit({ range: SHEETS['Konfiguration'].getRange(1, 1) });
r = post({ aktion: 'laden' });
ok(!r.ok && /Konfiguration unvollständig/.test(r.fehler), 'Leere Konfiguration: verständliche Meldung');

// Bestell-Mails
const mb = SHEETS['Bestell-Mails'];
ok(mb && mb.d.length === 3 && mb.d[1].join() === 'Mo,8:00,Mo,Sa,,Ja' && mb.d[2].join() === 'Mi,8:00,Do,Sa,,Ja', 'Einrichten legt „Bestell-Mails" mit zwei Beispielzeilen an');
function um(tag, h, m) { return new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), h, m || 0); }
function plus(tag, n) { const d = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate()); d.setDate(d.getDate() + n); return d; }
const W = tagMit(3, 8); // ein Mittwoch, gut eine Woche voraus
function mz(id, tag, status, ware, kunde, kommentar) { const z = new Array(21).fill(''); z[SP.ID - 1] = id; z[SP.DATUM - 1] = tag; z[SP.STATUS - 1] = status; z[SP.BESTELLUNG - 1] = ware; z[SP.KUNDE - 1] = kunde || 'K'; z[SP.MARKT - 1] = 'Celle'; z[SP.KONTAKT - 1] = '0171 1'; z[SP.KOMMENTAR - 1] = kommentar || ''; b.appendRow(z); }
mz('M1', plus(W, 1), 'Offen', '2 kg Lachs\n1 Aal', 'Kunde <b>X</b>', 'filetiert');
mz('M2', plus(W, 3), 'Offen', 'Krabben');
mz('M3', plus(W, 2), 'Storniert', 'STORNO-WARE');
mz('M4', plus(W, 2), 'Abgeholt', 'ABGEHOLT-WARE');
mz('M5', plus(W, -1), 'Offen', 'VORHER-WARE');
mz('M6', plus(W, 5), 'Offen', 'SPAETER-WARE');

let n = bestellMailsVersenden_(SS, um(W, 9));
ok(n === 0 && MAILS.length === 0 && /Keine Empfänger/.test(mb.d[2][7]) && !mb.d[2][6], 'Ohne Empfänger: keine Mail, Hinweis in „Ergebnis" – ' + mb.d[2][7]);
ok(!mb.d[1][7], 'Montags-Zeile am Mittwoch nicht angefasst');
mb.d[2][4] = 'a@example.org, b@example.org';
bestellMailsVersenden_(SS, um(W, 7, 50));
ok(MAILS.length === 0, 'Vor der Uhrzeit: keine Mail');
bestellMailsVersenden_(SS, um(W, 9));
const m = MAILS[0] || {};
ok(MAILS.length === 1 && m.to === 'a@example.org,b@example.org', 'Fällig: eine Mail an beide Empfänger');
ok(/: 2$/.test(m.subject) && /^Offene Bestellungen Do /.test(m.subject), 'Betreff mit Zeitraum und Anzahl – ' + m.subject);
ok(m.htmlBody.indexOf('2 kg Lachs<br>1 Aal') > -1 && m.htmlBody.indexOf('Krabben') > -1, 'Mail enthält die offenen Bestellungen Do–Sa');
ok(!/STORNO|ABGEHOLT|VORHER|SPAETER/.test(m.htmlBody + m.body), 'Mail ohne Storniertes, Abgeholtes und Tage außerhalb des Zeitraums');
ok(m.htmlBody.indexOf('Kunde &lt;b&gt;X&lt;/b&gt;') > -1 && m.htmlBody.indexOf('<b>X') === -1, 'Eingaben in der Mail nicht als HTML');
ok(m.htmlBody.indexOf('filetiert') > -1 && m.body.indexOf('Kommentar: filetiert') > -1, 'Kommentar in HTML- und Text-Mail');
ok(m.htmlBody.indexOf('Donnerstag') < m.htmlBody.indexOf('Samstag'), 'Nach Abholtag sortiert');
ok(mb.d[2][6] instanceof Date && mb.d[2][7] === '2 Bestellung(en) an 2 Empfänger', '„Zuletzt gesendet" und „Ergebnis" geschrieben');
bestellMailsVersenden_(SS, um(W, 9, 10));
bestellMailsVersenden_(SS, um(W, 23, 50));
ok(MAILS.length === 1, 'Am selben Tag nicht noch einmal');

let zr = mailZeitraum_(um(plus(W, 4), 18), 1, 6);
ok(iso(zr.start) === iso(plus(W, 5)) && iso(zr.ende) === iso(plus(W, 10)), 'Sonntag, Mo–Sa: die ganze nächste Woche');
zr = mailZeitraum_(um(plus(W, 5), 8), 1, 6);
ok(iso(zr.start) === iso(plus(W, 5)) && iso(zr.ende) === iso(plus(W, 10)), 'Montag, Mo–Sa: ab heute bis Samstag');
zr = mailZeitraum_(um(W, 8), 4, 4);
ok(iso(zr.start) === iso(plus(W, 1)) && iso(zr.ende) === iso(plus(W, 1)), 'Nur ein Tag (von = bis)');

MAIL_KAPUTT = true;
bestellMailsVersenden_(SS, um(plus(W, 7), 9));
ok(MAILS.length === 1 && /Fehler beim Senden/.test(mb.d[2][7]) && iso(mb.d[2][6]) === iso(W), 'Senden scheitert: Hinweis, „Zuletzt gesendet" bleibt');
MAIL_KAPUTT = false;
bestellMailsVersenden_(SS, um(plus(W, 7), 9, 10));
ok(MAILS.length === 2 && /^Offene Bestellungen .*: keine$/.test(MAILS[1].subject), 'Nächster Versuch klappt; Woche ohne Bestellungen → „keine" – ' + MAILS[1].subject);

AKTIV_BLATT = 'Bestell-Mails'; AKTIV_ZEILE = 3;
const vorTest = mb.d[2][6];
bestellMailTesten();
ok(MAILS.length === 3 && MAILS[2].to === 'ich@example.org' && /^\[Test\]/.test(MAILS[2].subject) && mb.d[2][6] === vorTest, 'Test-Mail nur an mich, „Zuletzt gesendet" unverändert');
AKTIV_ZEILE = 0;

mb.d[2][5] = 'Nein';
bestellMailsVersenden_(SS, um(plus(W, 14), 9));
ok(MAILS.length === 3, 'Aktiv = Nein: keine Mail');
mb.d[2][5] = 'Ja'; mb.d[2][4] = 'a@example.org, kaputt';
bestellMailsVersenden_(SS, um(plus(W, 14), 9));
ok(MAILS.length === 3 && /kaputt/.test(mb.d[2][7]), 'Ungültige Adresse: keine Mail, Hinweis nennt sie');

// ---------- Sondertermine ----------
const st = SHEETS['Sondertermine'];
SHEETS['Konfiguration'].d = [['Mitarbeiter', '', 'Markt', 'Tage', 'Fahrzeug'], ['Test-Anna', '', 'Celle', 'Mi, Sa', 'Seico'], ['Test-Ben', '', 'Uetze', 'Do', 'Borco']];
ok(st && st.d[0].join() === KOPF_SONDER.join(), 'Einrichten legt das Blatt „Sondertermine" mit Kopfzeile an');
const doAus = tagMit(4, 8);                       // Uetze (Do) fällt aus …
const miStatt = plus(doAus, -1);                  // … und findet am Mittwoch davor statt
const frFrei = plus(doAus, 1);                    // Freitag: weder Markttag noch Sondertermin
st.appendRow(['Uetze', doAus, miStatt, 'vorgezogen']);
st.appendRow(['Celle', '', iso(plus(doAus, 8)), 'Zusatzmarkt (Text-Datum)']);
st.appendRow(['Gibtsnicht', doAus, '', '']);
st.appendRow(['Uetze', 'Quatsch', '', '']);
onEdit({ range: { getSheet() { return st; } } });
ok(!CACHE.grunddaten, 'Änderung im Blatt „Sondertermine" leert den Zwischenspeicher');
r = post({ aktion: 'laden' });
const uetze = r.konfig.maerkte.filter((m) => m.name === 'Uetze')[0];
const celle = r.konfig.maerkte.filter((m) => m.name === 'Celle')[0];
ok(uetze.ausfall.join() === iso(doAus) && uetze.zusatz.join() === iso(miStatt), 'Laden: Uetze mit Ausfall und Ersatztag');
ok(celle.zusatz.join() === iso(plus(doAus, 8)) && celle.ausfall.length === 0, 'Laden: Zusatztermin aus Text-Datum');
const best = (id, markt, tag, mehr) => post(Object.assign({ aktion: 'neu', id: id, mitarbeiter: 'Test-Anna', markt: markt, datum: iso(tag), kunde: 'Sonder', bestellung: '1 Aal' }, mehr || {}));
r = best('B-SONDER01', 'Uetze', doAus);
ok(!r.ok && /Markttagen/.test(r.fehler), 'Ausfalltag wird abgelehnt');
r = best('B-SONDER02', 'Uetze', miStatt);
ok(r.ok && r.bestellung.datum === iso(miStatt), 'Ersatztag wird angenommen');
r = best('B-SONDER03', 'Uetze', frFrei);
ok(!r.ok && /Abweichendes Datum/.test(r.fehler), 'Fremder Tag ohne Bestätigung: abgelehnt, Hinweis auf „Abweichendes Datum"');
r = best('B-SONDER03', 'Uetze', frFrei, { abweichend: true, fahrzeug: 'Seico' });
ok(r.ok && r.bestellung.datum === iso(frFrei), 'Fremder Tag mit Bestätigung: gespeichert');
const prot = SHEETS['Protokoll'].d;
ok(/abweichender Markttag/.test(prot[prot.length - 1][4]) && !/abweichend/.test(prot[prot.length - 2][4]), 'Protokoll vermerkt nur den abweichenden Markttag');
const neuZeile = st.d[st.getLastRow() - 1];
ok(neuZeile[0] === 'Uetze' && neuZeile[1] === '' && iso(neuZeile[2]) === iso(frFrei) && /vom Tablet „Seico" eingetragen \(Test-Anna/.test(neuZeile[3]) && neuZeile[4] === 'Seico', 'Tablet trägt den Tag als Sondertermin mit seinem Fahrzeug ein');
const uetzeNeu = r.konfig && r.konfig.maerkte.filter((m) => m.name === 'Uetze')[0];
ok(r.sondertermin && uetzeNeu && uetzeNeu.zusatz.indexOf(iso(frFrei)) !== -1 && uetzeNeu.fahrzeugAm[iso(frFrei)] === 'Seico', 'Antwort bringt die neue Konfiguration mit (Fahrzeug Seico statt Borco)');
const zeilenVorher = st.getLastRow();
r = best('B-SONDER05', 'Uetze', frFrei);
ok(r.ok && !r.sondertermin && st.getLastRow() === zeilenVorher, 'Danach ist der Tag ein normaler Termin: ohne Bestätigung, keine zweite Zeile');
r = best('B-SONDER06', 'Celle', plus(frFrei, 14), { abweichend: true, fahrzeug: 'Gibtsnicht' });
ok(r.ok && st.d[st.getLastRow() - 1][4] === '' && JSON.stringify(r.konfig.maerkte.filter((m) => m.name === 'Celle')[0].fahrzeugAm) === '{}', 'Unbekanntes Fahrzeug vom Tablet: Sondertermin ohne Fahrzeug (übliches gilt)');
r = post({ aktion: 'aendern', id: 'B-SONDER05', mitarbeiter: 'Test-Ben', markt: 'Uetze', datum: iso(plus(frFrei, 21)), kunde: 'Sonder', bestellung: '2 Aale' });
ok(!r.ok, 'Ändern auf fremden Tag ohne Bestätigung: abgelehnt');
r = post({ aktion: 'aendern', id: 'B-SONDER05', mitarbeiter: 'Test-Ben', markt: 'Uetze', datum: iso(plus(frFrei, 21)), kunde: 'Sonder', bestellung: '2 Aale', abweichend: true, fahrzeug: 'Borco' });
ok(r.ok && r.sondertermin && r.bestellung.bestellung === '2 Aale' && JSON.stringify(r.konfig.maerkte.filter((m) => m.name === 'Uetze')[0].fahrzeugAm[iso(plus(frFrei, 21))]) === undefined, 'Ändern auf fremden Tag mit Bestätigung: gespeichert, Sondertermin mit üblichem Fahrzeug');
st.appendRow(['Celle', '', plus(frFrei, 28), '', 'Quatschwagen']);
r = best('B-SONDER04', 'Uetze', miStatt, { abweichend: true });
ok(r.ok && !/abweichend/.test(prot[prot.length - 1][4]), 'Bestätigung an echtem Markttag: kein Vermerk');
const d1 = sonderDatum_('23.12.2026'); const d2 = sonderDatum_('3.1.27');
ok(d1 && iso(d1) === '2026-12-23' && d2 && iso(d2) === '2027-01-03' && sonderDatum_('31.02.2026') === null, 'Datum als Text wird gelesen, unmögliches abgelehnt');
LOG.length = 0;
einrichten();
const meld = LOG.join('\n');
ok(/Sondertermine: 6 kommende/.test(meld) && /Gibtsnicht/.test(meld) && /Zeile 5: Datum nicht lesbar/.test(meld) && /Quatschwagen/.test(meld), 'Einrichten meldet Anzahl und fehlerhafte Zeilen – ' + (/Sondertermine: [^\n]*/.exec(meld) || [''])[0]);
ok(st.d[0][4] === KOPF_SONDER[4], 'Spalte „Fahrzeug" wird im Blatt ergänzt');
// Zeilen gelöscht: Google meldet das nicht an onEdit – erst der Auslöser „Bei Änderung" räumt auf.
r = post({ aktion: 'laden' });
ok(r.konfig.maerkte.some((m) => m.zusatz.length), 'Vor dem Löschen: Sondertermine in der Konfiguration');
st.d.length = 1;
r = post({ aktion: 'laden' });
ok(r.konfig.maerkte.some((m) => m.zusatz.length), 'Zeilen gelöscht, ohne Auslöser: Zwischenspeicher liefert noch den alten Stand (erwartet)');
beiAenderung();
r = post({ aktion: 'laden' });
ok(r.konfig.maerkte.every((m) => !m.zusatz.length && !m.ausfall.length), 'Nach „Bei Änderung": gelöschte Sondertermine sind sofort weg');

// Reservefahrzeug (z. B. Anhänger): in „Konfiguration" nur in der Fahrzeug-Spalte, ohne Markt/Tage.
SHEETS['Konfiguration'].d.push(['', '', '', '', 'Anhänger']);
beiAenderung();
r = post({ aktion: 'laden' });
ok(r.konfig.fahrzeuge.indexOf('Anhänger') === -1 && r.konfig.reserve.length === 0, 'Reservefahrzeug ohne Sondertermin: nicht in der Auswahl, keine Tage');
const anhTag1 = plus(doAus, 2);   // Samstag: Celle, sonst Seico
const anhTag2 = plus(doAus, 5);
st.appendRow(['Celle', '', anhTag1, 'Weihnachten', 'Anhänger']);
st.appendRow(['Uetze', '', anhTag2, 'Weihnachten', 'Anhänger']);
const gestern = new Date(); gestern.setDate(gestern.getDate() - 2);
st.appendRow(['Uetze', '', gestern, 'vorbei', 'Anhänger']);
beiAenderung();
r = post({ aktion: 'laden' });
const celleA = r.konfig.maerkte.filter((m) => m.name === 'Celle')[0];
ok(celleA.fahrzeugAm[iso(anhTag1)] === 'Anhänger', 'Sondertermin mit Reservefahrzeug: Markt gehört an dem Tag zum Anhänger');
ok(r.konfig.reserve.length === 1 && r.konfig.reserve[0].name === 'Anhänger' && r.konfig.reserve[0].tage.join() === [iso(anhTag1), iso(anhTag2)].join(), 'konfig.reserve: Anhänger mit seinen kommenden Tagen (vergangene fehlen)');
ok(r.konfig.fahrzeuge.indexOf('Anhänger') === -1, 'Anhänger bleibt aus der festen Fahrzeugliste (Standard-Ansicht)');
LOG.length = 0;
einrichten();
const meldA = LOG.join('\n');
ok(/Reservefahrzeug „Anhänger": \d\d\.\d\d\., \d\d\.\d\d\./.test(meldA) && !/Anhänger" steht nicht/.test(meldA), 'Einrichten listet den Anhänger mit Tagen, keine Warnung');
SHEETS['Konfiguration'].d.pop();
st.d.length = 1;
beiAenderung();

// Paketnummern (Weihnachten): Schalter im Blatt „Einstellungen", Spalte V „Paketnummer".
ok(SHEETS['Bestellungen'].d[0][SP.PAKET - 1] === 'Paketnummer' && SHEETS['Bestellungen'].d[0][SP.PAKET_VON - 1] === 'Paketnummer von', 'Einrichten ergänzt Spalten V/W „Paketnummer", „Paketnummer von"');
const einstZeile = SHEETS['Einstellungen'].d.filter((z) => z[0] === 'Paketnummern')[0];
ok(einstZeile && einstZeile[1] === 'Nein', 'Einstellung „Paketnummern" = Nein angelegt');
r = post({ aktion: 'laden' });
ok(r.konfig.paketnummern === false, 'Laden: Paketnummern aus');
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER02', paket: 12 });
ok(!r.ok && /ausgeschaltet/.test(r.fehler), 'Paket bei ausgeschaltetem Schalter: abgelehnt');
const standAus = post({ aktion: 'laden' }).stand;
einstZeile[1] = 'Ja';
zwischenspeicherLeeren_();
r = post({ aktion: 'laden', stand: standAus });
ok(!r.unveraendert && r.konfig.paketnummern === true, 'Schalter an: neuer Stand, alle Tablets merken es');
const pinZeile = SHEETS['Einstellungen'].d.filter((z) => z[0] === 'Paketnummern nur mit PIN')[0];
ok(pinZeile && pinZeile[1] === 'Ja' && r.konfig.paketPin === true, 'Einstellung „Paketnummern nur mit PIN" = Ja angelegt, konfig.paketPin = true');
const standPin = r.stand;
pinZeile[1] = 'Nein';
zwischenspeicherLeeren_();
r = post({ aktion: 'laden', stand: standPin });
ok(!r.unveraendert && r.konfig.paketPin === false, 'PIN-Pflicht aus: neuer Stand, konfig.paketPin = false');
pinZeile[1] = 'Ja';
zwischenspeicherLeeren_();
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER02', paket: '12' });
const zSonder2 = b.d.filter((z) => z[SP.ID - 1] === 'B-SONDER02')[0];
ok(r.ok && r.bestellung.paket === 12 && zSonder2[SP.PAKET - 1] === 12 && !r.doppelt, 'Paket 12 gespeichert');
ok(/^Paketnummer 12$/.test(prot[prot.length - 1][2]) && prot[prot.length - 1][3] === 'Test-Ben' && prot[prot.length - 1][7] === 'Seico', 'Protokoll: „Paketnummer 12", mit Mitarbeiter und Tablet');
ok(zSonder2[SP.PAKET_VON - 1] === 'Test-Ben' && r.bestellung.paketVon === 'Test-Ben', 'Spalte „Paketnummer von" = Test-Ben');
r = post({ aktion: 'paket', id: 'B-SONDER02', paket: 12 });
ok(!r.ok && /wer die Paketnummer/.test(r.fehler), 'Ohne Mitarbeiter: abgelehnt');
r = post({ aktion: 'paket', id: 'B-SONDER02', paket: 12, mitarbeiter: 'Fremder' });
ok(!r.ok, 'Unbekannter Mitarbeiter: abgelehnt');
const protLaenge = prot.length;
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER02', paket: 12 });
ok(r.ok && prot.length === protLaenge, 'Gleiche Nummer erneut: kein neuer Protokolleintrag');
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER04', paket: 12 });
ok(r.ok && r.doppelt && r.doppelt.length === 1 && r.doppelt[0].kunde === 'Sonder', 'Gleiche Nummer am selben Tag: gespeichert, Hinweis „doppelt"');
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER04', paket: 13 });
ok(r.ok && !r.doppelt && /vorher 12/.test(prot[prot.length - 1][4]), 'Andere Nummer: kein Hinweis, Protokoll nennt die alte');
['0', '1000', '3.5', 'abc'].forEach((x) => {
  r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER04', paket: x });
  ok(!r.ok && /1 bis 999/.test(r.fehler), 'Ungültige Paketnummer „' + x + '": abgelehnt');
});
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER04', paket: '' });
ok(r.ok && r.bestellung.paket === '' && r.bestellung.paketVon === '' && prot[prot.length - 1][2] === 'Paketnummer entfernt' && prot[prot.length - 1][3] === 'Test-Ben', 'Paketnummer entfernt, Protokoll nennt wer');
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-GIBTSNIX', paket: 5 });
ok(!r.ok && /nicht gefunden/.test(r.fehler), 'Unbekannte Bestellung: abgelehnt');
r = post({ aktion: 'laden' });
ok(r.bestellungen.filter((x) => x.id === 'B-SONDER02')[0].paket === 12, 'Laden liefert die Paketnummer');
zSonder2[SP.PAKET - 1] = 'zwölf';
ok(zeileZuBestellung_(zSonder2).paket === '', 'Tippfehler von Hand in der Spalte: als leer gelesen');
// Dauerbestellung: Spalten X/Y, Aktion „dauer" nur mit Admin-PIN, nachts Kopie für die Woche darauf.
ok(SHEETS['Bestellungen'].d[0][SP.DAUER - 1] === 'Dauerbestellung' && SHEETS['Bestellungen'].d[0][SP.FOLGE - 1] === 'Folgebestellung', 'Einrichten ergänzt Spalten X/Y „Dauerbestellung", „Folgebestellung"');
const miD = tagMit(3, 1);
r = post({ aktion: 'neu', id: 'B-DAUER001', mitarbeiter: 'Test-Anna', markt: 'Celle', datum: iso(miD), kunde: 'Dauerkunde', bestellung: '1 kg Matjes', kontakt: '0170', kommentar: 'immer' });
ok(r.ok && r.bestellung.dauer === false && r.bestellung.folge === '', 'Neue Bestellung: keine Dauerbestellung');
r = post({ aktion: 'dauer', id: 'B-DAUER001', an: true, pin: '1234' });
ok(!r.ok && /Admin-PIN/.test(r.fehler), 'Dauer mit falscher PIN: abgelehnt');
r = post({ aktion: 'dauer', id: 'B-DAUER001', an: true });
ok(!r.ok, 'Dauer ohne PIN: abgelehnt');
r = post({ aktion: 'dauer', id: 'B-DAUER001', an: true, pin: '4711' });
const zD = () => b.d.filter((z) => z[SP.ID - 1] === 'B-DAUER001')[0];
ok(r.ok && r.bestellung.dauer === true && zD()[SP.DAUER - 1] === 'jede Woche', 'Dauer mit PIN eingerichtet, Spalte X = „jede Woche"');
ok(prot[prot.length - 1][2] === 'Dauerbestellung eingerichtet', 'Protokoll: Dauerbestellung eingerichtet');
ok(dauerNachziehen_(SS) === 0, 'Abholtag in der Zukunft: noch nichts kopiert');
const heuteD = new Date(); heuteD.setHours(0, 0, 0, 0);
zD()[SP.DATUM - 1] = new Date(heuteD.getTime());
const zeilenVorD = b.getLastRow();
ok(dauerNachziehen_(SS) === 1 && b.getLastRow() === zeilenVorD + 1, 'Abholtag heute: eine Kopie angelegt (Status egal)');
const kopie = b.d[b.getLastRow() - 1];
const erwartet = dauerNaechsterTag_(konfigLaden_(SS), 'Celle', heuteD, heuteD);
ok(/^B-[A-Z0-9]{8}$/.test(kopie[SP.ID - 1]) && zD()[SP.FOLGE - 1] === kopie[SP.ID - 1], 'Kopie hat eigene Bestell-ID, alte Zeile verweist darauf (Spalte Y)');
ok(iso(kopie[SP.DATUM - 1]) === iso(erwartet) && (erwartet - heuteD) >= 7 * 86400000 - 3600000, 'Kopie eine Woche später: ' + iso(kopie[SP.DATUM - 1]));
ok(kopie[SP.KUNDE - 1] === 'Dauerkunde' && kopie[SP.BESTELLUNG - 1] === '1 kg Matjes' && kopie[SP.KONTAKT - 1] === '0170' && kopie[SP.KOMMENTAR - 1] === 'immer', 'Kopie übernimmt Kunde, Ware, Kontakt, Kommentar');
ok(kopie[SP.STATUS - 1] === 'Offen' && kopie[SP.MITARBEITER - 1] === 'Dauerbestellung' && kopie[SP.DAUER - 1] === 'jede Woche' && kopie[SP.KALENDER - 1] === 'wartet' && kopie[SP.PAKET - 1] === '', 'Kopie: offen, Mitarbeiter „Dauerbestellung", wieder Dauer, Kalender vorgemerkt, ohne Paket');
ok(prot[prot.length - 1][2] === 'Dauerbestellung angelegt' && /aus B-DAUER001/.test(prot[prot.length - 1][4]), 'Protokoll: Dauerbestellung angelegt (aus …)');
ok(dauerNachziehen_(SS) === 0, 'Zweiter Lauf: keine doppelte Kopie');
zD()[SP.STATUS - 1] = 'Abgeholt';
ok(dauerNachziehen_(SS) === 0, 'Abgeholt danach: trotzdem keine zweite Kopie');
r = post({ aktion: 'laden' });
ok(r.bestellungen.some((x) => x.id === kopie[SP.ID - 1] && x.dauer === true), 'Laden liefert die Kopie mit dauer: true');
// Ausfall am üblichen Markttag → eine Woche weiter; ausgefallener Auslöser → nie vor heute.
const mo = new Date(heuteD.getTime()); mo.setDate(mo.getDate() + 7);
const kAus = { maerkte: [{ name: 'X', tage: [heuteD.getDay()], ausfall: [datumText_(mo)], zusatz: [] }] };
ok(iso(dauerNaechsterTag_(kAus, 'X', heuteD, heuteD)) === iso(new Date(heuteD.getFullYear(), heuteD.getMonth(), heuteD.getDate() + 14)), 'Markt fällt nächste Woche aus: zwei Wochen später');
const altD = new Date(heuteD.getFullYear(), heuteD.getMonth(), heuteD.getDate() - 20);
ok(dauerNaechsterTag_(kAus, 'Y', altD, heuteD) >= heuteD, 'Alte Dauerbestellung (Auslöser ausgefallen): Kopie nicht in der Vergangenheit');
// Beenden an der alten Zeile beendet die ganze Kette.
r = post({ aktion: 'dauer', id: 'B-DAUER001', an: false, pin: '4711' });
ok(r.ok && r.bestellung.dauer === false && r.weitere && r.weitere.length === 1 && r.weitere[0].dauer === false && kopie[SP.DAUER - 1] === '', 'Beenden: alte Zeile und Folgebestellung ohne Dauer, Bestellungen bleiben');
ok(prot[prot.length - 1][2] === 'Dauerbestellung beendet', 'Protokoll: Dauerbestellung beendet');
kopie[SP.DATUM - 1] = new Date(heuteD.getTime());
nachtsArchivieren();
ok(b.getLastRow() === zeilenVorD + 1, 'Nach dem Beenden: Nachtlauf kopiert nichts mehr');
kopie[SP.DAUER - 1] = 'Jede Woche';
nachtsArchivieren();
ok(b.getLastRow() === zeilenVorD + 2 && kopie[SP.FOLGE - 1], 'Von Hand „Jede Woche" eingetragen: Nachtlauf kopiert');

// Sonderabholung (ab 0.9.5): freier Ort statt Markt, freies Datum (auch Sonntag/Montag), Markierung in Spalte Z.
ok(SHEETS['Bestellungen'].d[0][SP.SONDER - 1] === 'Sonderabholung', 'Einrichten ergänzt Spalte Z „Sonderabholung"');
const sonTag = tagMit(0, 1);
const sonZeilenVor = b.getLastRow();
const sonSonderVor = SHEETS['Sondertermine'] ? SHEETS['Sondertermine'].getLastRow() : 0;
r = post({ aktion: 'neu', id: 'B-HALLE001', mitarbeiter: 'Test-Anna', markt: 'Halle', datum: iso(sonTag), kunde: 'Freund', bestellung: '1 Lachs', sonder: true });
const sonZeile = b.d.filter((z) => z[SP.ID - 1] === 'B-HALLE001')[0];
ok(r.ok && r.bestellung.sonder === true && r.bestellung.markt === 'Halle' && r.bestellung.datum === iso(sonTag) && sonZeile && sonZeile[SP.SONDER - 1] === 'Ja',
  'Sonderabholung: Ort „Halle" am Sonntag gespeichert, Spalte Z = Ja – ' + JSON.stringify(r).slice(0, 160));
ok(!r.sondertermin && (SHEETS['Sondertermine'] ? SHEETS['Sondertermine'].getLastRow() : 0) === sonSonderVor, 'Sonderabholung legt keinen Sondertermin an');
r = post({ aktion: 'laden' });
ok(r.bestellungen.some((x) => x.id === 'B-HALLE001' && x.sonder === true) && !r.konfig.maerkte.some((m) => m.name === 'Halle'), 'Laden: Bestellung mit sonder: true, „Halle" ist kein Markt');
ok(r.bestellungen.filter((x) => x.id !== 'B-HALLE001').every((x) => x.sonder === false), 'Normale Bestellungen: sonder = false');
r = post({ aktion: 'neu', id: 'B-HALLE002', mitarbeiter: 'Test-Anna', markt: 'Halle', datum: iso(sonTag), kunde: 'Freund', bestellung: 'x' });
ok(!r.ok && /Unbekannter Markt/.test(r.fehler), 'Ort ohne Markierung „Sonderabholung": abgelehnt (kein Markt)');
r = post({ aktion: 'neu', id: 'B-HALLE003', mitarbeiter: 'Test-Anna', markt: 'Celle', datum: iso(sonTag), kunde: 'Freund', bestellung: 'x', sonder: true });
ok(!r.ok && /ist ein Markt/.test(r.fehler), 'Sonderabholung mit dem Namen eines Markts: abgelehnt – ' + r.fehler);
const gestern2 = new Date(); gestern2.setDate(gestern2.getDate() - 2);
r = post({ aktion: 'neu', id: 'B-HALLE004', mitarbeiter: 'Test-Anna', markt: 'Halle', datum: iso(gestern2), kunde: 'Freund', bestellung: 'x', sonder: true });
ok(!r.ok && /Vergangenheit/.test(r.fehler), 'Sonderabholung in der Vergangenheit: abgelehnt');
r = post({ aktion: 'neu', id: 'B-HALLE005', mitarbeiter: 'Test-Anna', markt: 'H'.repeat(61), datum: iso(sonTag), kunde: 'Freund', bestellung: 'x', sonder: true });
ok(!r.ok && /zu lang/.test(r.fehler), 'Ort über 60 Zeichen: abgelehnt');
ok(b.getLastRow() === sonZeilenVor + 1, 'Abgelehnte Sonderabholungen legen keine Zeile an');
kalenderNachziehen();
ok(sonZeile[SP.EVENT - 1] && EVENTS[sonZeile[SP.EVENT - 1]].t === 'Bestellung: Freund – Sonderabholung · Halle', 'Kalender: Titel „Sonderabholung · Halle" – ' + (EVENTS[sonZeile[SP.EVENT - 1]] || {}).t);
ok(/Sonderabholung, Ort: Halle/.test(EVENTS[sonZeile[SP.EVENT - 1]].desc || EVENTS[sonZeile[SP.EVENT - 1]].description || ''), 'Kalender: Beschreibung nennt den Ort');
const sonVorTag = new Date(sonTag.getTime()); sonVorTag.setDate(sonVorTag.getDate() - 1);
const zSon = { von: 0, bis: 0 };
MAILS.length = 0;
const nSon = bestellMailSenden_(SS, zSon, sonVorTag, ['x@example.org'], true);
ok(nSon >= 1 && MAILS.length === 1 && MAILS[0].htmlBody.indexOf('Sonderabholung · Halle') > -1 && MAILS[0].body.indexOf('Sonderabholung · Halle') > -1, 'Bestell-Mail: Sonderabholung mit Ort');
r = post({ aktion: 'dauer', id: 'B-HALLE001', an: true, pin: '4711' });
ok(!r.ok && /Sonderabholung/.test(r.fehler), 'Dauerbestellung für eine Sonderabholung: abgelehnt');
r = post({ aktion: 'aendern', id: 'B-HALLE001', mitarbeiter: 'Test-Ben', markt: 'Halle', datum: iso(tagMit(1, 1)), kunde: 'Freund', bestellung: '2 Lachs', sonder: true });
ok(r.ok && r.bestellung.sonder === true && r.bestellung.datum === iso(tagMit(1, 1)) && sonZeile[SP.SONDER - 1] === 'Ja', 'Ändern: Sonderabholung auf Montag verlegt, bleibt Sonderabholung');
r = post({ aktion: 'aendern', id: 'B-HALLE001', mitarbeiter: 'Test-Ben', markt: 'Celle', datum: iso(tagMit(3, 1)), kunde: 'Freund', bestellung: '2 Lachs' });
ok(r.ok && r.bestellung.sonder === false && r.bestellung.markt === 'Celle' && sonZeile[SP.SONDER - 1] === '', 'Ändern: zurück zu einem normalen Markt, Markierung weg');
r = post({ aktion: 'aendern', id: 'B-HALLE001', mitarbeiter: 'Test-Ben', markt: 'Halle', datum: iso(sonTag), kunde: 'Freund', bestellung: '2 Lachs', sonder: true });
ok(r.ok && r.bestellung.sonder === true, 'Ändern: wieder Sonderabholung');
sonZeile[SP.DAUER - 1] = 'jede Woche';
sonZeile[SP.DATUM - 1] = new Date();
const sonVorN = b.getLastRow();
dauerNachziehen_(SS);
ok(b.getLastRow() === sonVorN, 'Nachtlauf kopiert eine Sonderabholung nie als Dauerbestellung');
sonZeile[SP.DAUER - 1] = '';

// Altes Blatt mit nur 21 Spalten (Skript eingefügt, „Einrichten / prüfen" noch nicht ausgeführt)
const alt21 = new FakeSheet('Bestellungen', b.d.map((z) => z.slice(0, 21)));
alt21.maxCols = 21;
SHEETS['Bestellungen'] = alt21;
r = post({ aktion: 'laden' });
ok(r.ok && r.bestellungen.length > 0, 'Blatt mit 21 Spalten: Laden klappt trotzdem');
r = post({ aktion: 'paket', mitarbeiter: 'Test-Ben', id: 'B-SONDER02', paket: 7 });
ok(r.ok && alt21.d[0][SP.PAKET_VON - 1] === 'Paketnummer von' && r.bestellung.paket === 7 && r.bestellung.paketVon === 'Test-Ben', 'Blatt mit 21 Spalten: Paket legt die Spalten selbst an');

print(FEHLER ? FEHLER + ' FEHLER' : 'ALLES OK');
