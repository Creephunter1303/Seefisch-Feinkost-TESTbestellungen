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
ok(TRIGGERS.join() === 'kalenderNachziehen,nachtsArchivieren', 'Einrichten legt beide Zeitauslöser an');
einrichten();
ok(TRIGGERS.length === 2, 'Zweites Einrichten legt keine doppelten Auslöser an');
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
print(FEHLER ? FEHLER + ' FEHLER' : 'ALLES OK');
