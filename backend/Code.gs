/**
 * Seefisch-Feinkost · Bestell-App 2.0 – Backend
 * =============================================
 * Google Apps Script, direkt an die Tabelle „Fisch-Bestellungen" gebunden
 * (Tabelle → Erweiterungen → Apps Script). Reine Daten-Schnittstelle (JSON) für die Tablet-App.
 * Anleitung: docs/backend-einrichten.md
 *
 * Sicherheit: Jede Anfrage braucht den Schlüssel eines Tablets aus dem Blatt „Tablets"
 * (Spalte „Aktiv" ≠ „Nein"). Schlüssel erzeugt das Skript selbst – sie stehen nie im Code.
 */

// ================== Aufbau der Tabelle ==================

const BLATT = {
  bestellungen: 'Bestellungen',
  konfig: 'Konfiguration',
  protokoll: 'Protokoll',
  einstellungen: 'Einstellungen',
  tablets: 'Tablets',
  archiv: 'Archiv',
  mails: 'Bestell-Mails',
  sonder: 'Sondertermine',
};

// Spalten im Blatt „Bestellungen" (1-basiert). A–Q wie in v3, R–W neu.
const SP = {
  ZEIT: 1, MITARBEITER: 2, MARKT: 3, DATUM: 4, KUNDE: 5, BESTELLUNG: 6, KONTAKT: 7, KOMMENTAR: 8,
  EVENT: 9, GERAET: 10, BROWSER: 11, ID: 12, STATUS: 13, GEAENDERT_AM: 14, GEAENDERT_VON: 15,
  STORNO_AM: 16, STORNO_VON: 17, ABGEHOLT_AM: 18, ABGEHOLT_UEBER: 19, ERFASST_UEBER: 20, KALENDER: 21,
  PAKET: 22, PAKET_VON: 23, DAUER: 24, FOLGE: 25, SONDER: 26,
};

const KOPF_BESTELLUNGEN = [
  'Zeitstempel', 'Mitarbeiter', 'Markt', 'Datum', 'Kunde', 'Bestellung', 'Kontakt', 'Kommentar',
  'Kalender-Event-ID', 'Geräte-ID', 'Browser (User-Agent)', 'Bestell-ID', 'Status',
  'Zuletzt geändert am', 'Zuletzt geändert von', 'Storniert am', 'Storniert von',
  'Abgeholt am', 'Abgeholt über (Tablet)', 'Erfasst über (Tablet)', 'Kalender-Abgleich',
  'Paketnummer', 'Paketnummer von', 'Dauerbestellung', 'Folgebestellung', 'Sonderabholung',
];

const KOPF_PROTOKOLL = ['Zeitstempel', 'Bestell-ID', 'Aktion', 'Mitarbeiter', 'Details', 'Geräte-ID', 'Browser (User-Agent)', 'Tablet'];
const KOPF_TABLETS = ['Tablet', 'Schlüssel', 'Aktiv', 'Einrichtungs-Link (auf dem Tablet in Chrome öffnen)', 'Zuletzt gesehen', 'Notiz'];

const EINSTELLUNGEN_STANDARD = [
  ['Kalender-Spiegelung', 'Ja', 'Ja = jede Bestellung zusätzlich als ganztägiger Termin im Kalender. Nein = keine Termine.'],
  ['Kalender-Name', 'Bestellungen', 'Name des Google-Kalenders, in den die Termine kommen.'],
  ['Admin-PIN', '', '4 Ziffern, selbst eintragen. Nötig, um die Standard-Ansicht eines Tablets zu ändern.'],
  ['App-Adresse', 'https://creephunter1303.github.io/Seefisch-Feinkost-bestellungen/', 'Adresse der Tablet-App (nicht ändern).'],
  ['Web-App-Adresse', '', 'Nach dem Bereitstellen des Skripts hier die Adresse einfügen, die auf /exec endet.'],
  ['Paketnummern', 'Nein', 'Ja = Paketnummern auf allen Tablets anzeigen (z. B. Weihnachten). Wer eintragen darf, regelt „Paketnummern nur mit PIN". Nein = ausgeblendet; eingetragene Nummern bleiben erhalten.'],
  ['Paketnummern nur mit PIN', 'Ja', 'Ja = Paketnummern eintragen nur an Tablets, die mit der Admin-PIN freigeschaltet sind. Nein = an allen Tablets ohne PIN.'],
  ['Archivieren nach Tagen', 'Nein', 'Zahl, z. B. 60 = Bestellungen, deren Abholtag länger als 60 Tage zurückliegt, nachts ins Blatt „Archiv" verschieben (hält die App schnell). Nein = nie.'],
];

const STATUS_TEXT = { offen: 'Offen', abgeholt: 'Abgeholt', storniert: 'Storniert' };
const WOCHENTAGE = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6 };
const MAX_VORLAUF_TAGE = 70;              // die App bietet 62 Tage an, etwas Puffer
const MAX_LAENGE = { kunde: 100, bestellung: 1000, kontakt: 100, kommentar: 500 };
// Sonderabholung (ab 0.9.5): Spalte Z „Sonderabholung" = „Ja"; der frei getippte Ort steht dann in der Spalte „Markt".
const SONDER_ORT_MAX = 60;
const SONDER_JA = 'Ja';
const PAKET_MAX = 999;
// Dauerbestellung: Spalte X „Dauerbestellung" = DAUER_TEXT (leer = normale Bestellung), Spalte Y „Folgebestellung" = Bestell-ID
// der Kopie für die Woche darauf (leer = noch nicht angelegt). Kopiert wird nachts (Auslöser nachtsArchivieren).
const DAUER_TEXT = 'jede Woche';
const DAUER_MITARBEITER = 'Dauerbestellung';

// Spalte „Kalender-Abgleich": Termine trägt ein Zeitauslöser jede Minute nach (spart Wartezeit beim Speichern).
const KALENDER_WARTET = 'wartet';
const KALENDER_MAX_VERSUCHE = 5;
// Tablets, Konfiguration und Einstellungen kurz zwischenspeichern; Änderungen von Hand leeren den Speicher sofort (onEdit, beiAenderung).
const CACHE_GRUNDDATEN = 'grunddaten';
const CACHE_SEKUNDEN = 600;
// Blatt „Bestell-Mails": pro Zeile eine Mail mit den offenen Bestellungen, z. B. montags 8:00 für Mo–Sa.
const KOPF_MAILS = ['Versand-Tag', 'Uhrzeit', 'Abholtage von', 'bis', 'Empfänger (mit Komma getrennt)', 'Aktiv', 'Zuletzt gesendet', 'Ergebnis'];
const MAILS_BEISPIEL = [['Mo', '8:00', 'Mo', 'Sa', '', 'Ja'], ['Mi', '8:00', 'Do', 'Sa', '', 'Ja']];
// Blatt „Sondertermine": Markt fällt aus, wird verlegt (beide Spalten) oder findet zusätzlich statt.
// Fahrzeug steht hinter der Notiz, weil das Blatt zuerst ohne diese Spalte ausgeliefert wurde.
const KOPF_SONDER = ['Markt', 'Fällt aus am', 'Findet statt am', 'Notiz', 'Fahrzeug (leer = wie üblich)'];
const TAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TAG_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

// ================== Menü in der Tabelle ==================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Bestell-App')
    .addItem('Einrichten / prüfen', 'einrichten')
    .addItem('Neuen Schlüssel für markiertes Tablet', 'neuerSchluessel')
    .addItem('Kalender jetzt abgleichen', 'kalenderJetztAbgleichen')
    .addItem('Alte Bestellungen jetzt archivieren', 'archivJetzt')
    .addItem('Dauerbestellungen jetzt nachziehen', 'dauerJetzt')
    .addItem('Bestell-Mail testen (markierte Zeile, nur an mich)', 'bestellMailTesten')
    .addToUi();
}

/** Einfacher Auslöser: Wer Tablets, Konfiguration, Einstellungen oder Sondertermine von Hand ändert, leert den Zwischenspeicher. */
function onEdit(e) {
  try {
    const name = e && e.range ? e.range.getSheet().getName() : '';
    if ([BLATT.tablets, BLATT.konfig, BLATT.einstellungen, BLATT.sonder].indexOf(name) !== -1) zwischenspeicherLeeren_();
  } catch (err) { /* unwichtig – der Zwischenspeicher läuft ohnehin nach 10 Minuten ab */ }
}

/**
 * Auslöser „Bei Änderung" (legt „Einrichten / prüfen" an): Zeilen löschen oder einfügen meldet Google NICHT an
 * onEdit – ohne diesen Auslöser blieben z. B. gelöschte Sondertermine oder ein gelöschtes Tablet bis zu
 * 10 Minuten gültig. Änderungen durch das Skript selbst lösen ihn nicht aus.
 */
function beiAenderung() {
  try { zwischenspeicherLeeren_(); } catch (err) { /* läuft ohnehin nach 10 Minuten ab */ }
}

// ================== Web-Schnittstelle ==================

function doGet() {
  return json_({ ok: true, info: 'Seefisch Bestell-App: Die Schnittstelle läuft.' });
}

function doPost(e) {
  uhrStarten_();
  let antwort;
  try {
    const anfrage = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    antwort = anfrageBearbeiten_(anfrage);
  } catch (err) {
    antwort = { ok: false, fehler: 'Fehler auf dem Server: ' + err.message };
  }
  antwort.zeit = messung_(); // für die Anzeige „Geschwindigkeit" in den App-Einstellungen
  return json_(antwort);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function anfrageBearbeiten_(a) {
  const ss = tabelle_();
  messen_('start');
  const tablet = tabletPruefen_(ss, a.schluessel);
  messen_('tablet');
  if (!tablet) {
    return {
      ok: false,
      code: 'schluessel',
      fehler: 'Dieses Tablet ist nicht (mehr) freigeschaltet. Bitte den Einrichtungs-Link aus der Tabelle (Blatt „Tablets") neu öffnen.',
    };
  }
  try {
    switch (a.aktion) {
      case 'laden': return laden_(ss, tablet, a);
      case 'neu': return neu_(ss, tablet, a);
      case 'aendern': return aendern_(ss, tablet, a);
      case 'stornieren': return stornieren_(ss, tablet, a);
      case 'status': return statusSetzen_(ss, tablet, a);
      case 'paket': return paketSetzen_(ss, tablet, a);
      case 'pin': return pinPruefen_(ss, a);
      case 'dauer': return dauerSetzen_(ss, tablet, a);
      default: return { ok: false, fehler: 'Unbekannte Aktion: ' + a.aktion };
    }
  } catch (err) {
    if (err.ablehnung) return { ok: false, fehler: err.message };
    throw err;
  }
}

/** Fehler, den die App dem Mitarbeiter anzeigt (z. B. „Datum passt nicht zum Markt"). */
function abgelehnt_(text) {
  const e = new Error(text);
  e.ablehnung = true;
  return e;
}

// ================== Aktionen ==================

function laden_(ss, tablet, a) {
  const konfig = konfigFuerApp_(ss);
  messen_('konfig');
  const heute = heuteText_();
  const bestellungen = bestellungenLesen_(ss).filter((b) => b.datum >= heute);
  messen_('lesen');
  const stand = pruefsumme_(JSON.stringify([konfig, bestellungen]));
  const antwort = { ok: true, stand: stand, tablet: { name: tablet.name } };
  // Nichts geändert → nur kurze Antwort (spart Mobilfunk-Daten).
  if (a.stand && a.stand === stand) {
    antwort.unveraendert = true;
    return antwort;
  }
  antwort.konfig = konfig;
  antwort.bestellungen = bestellungen;
  return antwort;
}

function neu_(ss, tablet, a) {
  const id = String(a.id || '').trim();
  if (!/^B-[A-Z0-9]{8}$/.test(id)) throw abgelehnt_('Ungültige Bestell-Nummer – bitte die App neu laden.');
  const konfig = konfigLaden_(ss);
  const p = felderPruefen_(a, konfig);
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  messen_('konfig');

  let neu;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const vorhanden = zeileFinden_(blatt, id);
    messen_('suchen');
    // Schon angekommen (App hat nach Zeitüberschreitung erneut gesendet) → nichts doppelt anlegen.
    if (vorhanden) return { ok: true, bestellung: zeileZuBestellung_(vorhanden.werte) };
    const jetzt = new Date();
    neu = new Array(KOPF_BESTELLUNGEN.length).fill('');
    neu[SP.ZEIT - 1] = jetzt;
    neu[SP.MITARBEITER - 1] = p.mitarbeiter;
    neu[SP.MARKT - 1] = p.markt;
    neu[SP.DATUM - 1] = p.datum;
    neu[SP.KUNDE - 1] = p.kunde;
    neu[SP.BESTELLUNG - 1] = p.bestellung;
    neu[SP.KONTAKT - 1] = p.kontakt;
    neu[SP.KOMMENTAR - 1] = p.kommentar;
    neu[SP.GERAET - 1] = text_(a.geraet, 60);
    neu[SP.ID - 1] = id;
    neu[SP.STATUS - 1] = STATUS_TEXT.offen;
    neu[SP.ERFASST_UEBER - 1] = tablet.name;
    neu[SP.KALENDER - 1] = kalenderMarke_(ss);
    neu[SP.SONDER - 1] = p.sonder ? SONDER_JA : '';
    blatt.appendRow(neu);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  messen_('schreiben');

  protokoll_(ss, id, 'Erstellt', p.mitarbeiter, kurz_(p.kunde, p.markt, p.datum) + (p.sonder ? ' – Sonderabholung' : '') + (p.abweichend ? ' – abweichender Markttag' : ''), a.geraet, tablet.name);
  messen_('protokoll');
  return sonderAntwort_(ss, { ok: true, bestellung: zeileZuBestellung_(neu) }, p, a, tablet, konfig);
}

function aendern_(ss, tablet, a) {
  const id = String(a.id || '').trim();
  const konfig = konfigLaden_(ss);
  const p = felderPruefen_(a, konfig);
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  messen_('konfig');

  let werte, vorher;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = zeileFinden_(blatt, id);
    messen_('suchen');
    if (!t) throw abgelehnt_('Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.');
    if (statusAusText_(t.werte[SP.STATUS - 1]) === 'storniert') {
      throw abgelehnt_('Diese Bestellung ist storniert und kann nicht mehr geändert werden.');
    }
    werte = t.werte;
    vorher = kurz_(werte[SP.KUNDE - 1], werte[SP.MARKT - 1], datumAusZelle_(werte[SP.DATUM - 1]));
    zellenSetzen_(blatt, t.zeile, werte, SP.MARKT, [p.markt, p.datum, p.kunde, p.bestellung, p.kontakt, p.kommentar]);
    // Spalte „Sonderabholung": nur anfassen, wenn nötig (ältere Blätter haben sie noch nicht).
    if (p.sonder) sonderSpalteSichern_(blatt);
    if (blatt.getMaxColumns() >= SP.SONDER) zellenSetzen_(blatt, t.zeile, werte, SP.SONDER, [p.sonder ? SONDER_JA : '']);
    zellenSetzen_(blatt, t.zeile, werte, SP.GEAENDERT_AM, [new Date(), p.mitarbeiter]);
    kalenderVormerken_(ss, blatt, t.zeile, werte);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  messen_('schreiben');

  protokoll_(ss, id, 'Bearbeitet', p.mitarbeiter, 'vorher: ' + vorher + ' | jetzt: ' + kurz_(p.kunde, p.markt, p.datum) + (p.sonder ? ' – Sonderabholung' : '') + (p.abweichend ? ' – abweichender Markttag' : ''), a.geraet, tablet.name);
  messen_('protokoll');
  return sonderAntwort_(ss, { ok: true, bestellung: zeileZuBestellung_(werte) }, p, a, tablet, konfig);
}

function stornieren_(ss, tablet, a) {
  const id = String(a.id || '').trim();
  const mitarbeiter = String(a.mitarbeiter || '').trim();
  if (konfigLaden_(ss).mitarbeiter.indexOf(mitarbeiter) === -1) throw abgelehnt_('Bitte antippen, wer storniert.');
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  messen_('konfig');

  let werte, details;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = zeileFinden_(blatt, id);
    messen_('suchen');
    if (!t) throw abgelehnt_('Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.');
    werte = t.werte;
    if (statusAusText_(werte[SP.STATUS - 1]) === 'storniert') return { ok: true, bestellung: zeileZuBestellung_(werte) };
    details = kurz_(werte[SP.KUNDE - 1], werte[SP.MARKT - 1], datumAusZelle_(werte[SP.DATUM - 1]));
    const jetzt = new Date();
    zellenSetzen_(blatt, t.zeile, werte, SP.STATUS, [STATUS_TEXT.storniert]);
    zellenSetzen_(blatt, t.zeile, werte, SP.GEAENDERT_AM, [jetzt, mitarbeiter, jetzt, mitarbeiter]);
    kalenderVormerken_(ss, blatt, t.zeile, werte);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  messen_('schreiben');

  protokoll_(ss, id, 'Storniert', mitarbeiter, details, a.geraet, tablet.name);
  messen_('protokoll');
  return { ok: true, bestellung: zeileZuBestellung_(werte) };
}

/** Abgeholt / wieder offen / Storno aufheben – kommt ohne Mitarbeiter, das Tablet steht im Protokoll. */
function statusSetzen_(ss, tablet, a) {
  const id = String(a.id || '').trim();
  const neu = String(a.status || '');
  if (neu !== 'abgeholt' && neu !== 'offen') throw abgelehnt_('Unbekannter Status: ' + neu);
  const blatt = blattPflicht_(ss, BLATT.bestellungen);

  let werte, aktion, details;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = zeileFinden_(blatt, id);
    messen_('suchen');
    if (!t) throw abgelehnt_('Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.');
    werte = t.werte;
    const bisher = statusAusText_(werte[SP.STATUS - 1]);
    if (bisher === 'storniert' && neu === 'abgeholt') {
      throw abgelehnt_('Die Bestellung von ' + werte[SP.KUNDE - 1] + ' wurde inzwischen storniert.');
    }
    if (bisher === neu) return { ok: true, bestellung: zeileZuBestellung_(werte) }; // schon so
    details = kurz_(werte[SP.KUNDE - 1], werte[SP.MARKT - 1], datumAusZelle_(werte[SP.DATUM - 1]));

    if (neu === 'abgeholt') {
      zellenSetzen_(blatt, t.zeile, werte, SP.ABGEHOLT_AM, [zeitpunktAusApp_(a.zeit), tablet.name]);
      aktion = 'Abgeholt';
    } else if (bisher === 'storniert') {
      zellenSetzen_(blatt, t.zeile, werte, SP.STORNO_AM, ['', '']);
      aktion = 'Storno aufgehoben';
    } else {
      zellenSetzen_(blatt, t.zeile, werte, SP.ABGEHOLT_AM, ['', '']);
      aktion = 'Abholung rückgängig';
    }
    zellenSetzen_(blatt, t.zeile, werte, SP.STATUS, [STATUS_TEXT[neu]]);
    kalenderVormerken_(ss, blatt, t.zeile, werte);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  messen_('schreiben');

  protokoll_(ss, id, aktion, '', details, a.geraet, tablet.name);
  messen_('protokoll');
  return { ok: true, bestellung: zeileZuBestellung_(werte) };
}

/**
 * Paketnummer setzen oder entfernen (leer) – beim Packen. Wer sie eingetippt hat, ist Pflicht (Spalte „Paketnummer von" + Protokoll).
 * Nur bei eingeschaltetem Schalter „Paketnummern". Gleiche Nummer am selben Abholtag → Hinweis `doppelt`,
 * gespeichert wird trotzdem (die App warnt nur).
 */
function paketSetzen_(ss, tablet, a) {
  if (!paketAn_(einstellungen_(ss))) throw abgelehnt_('Paketnummern sind gerade ausgeschaltet (Tabelle, Blatt „Einstellungen").');
  const id = String(a.id || '').trim();
  const roh = text_(a.paket);
  const nr = roh === '' ? '' : Number(roh);
  if (nr !== '' && !(Number.isInteger(nr) && nr >= 1 && nr <= PAKET_MAX)) throw abgelehnt_('Paketnummer bitte als Zahl von 1 bis ' + PAKET_MAX + '.');
  const mitarbeiter = text_(a.mitarbeiter);
  if (konfigLaden_(ss).mitarbeiter.indexOf(mitarbeiter) === -1) throw abgelehnt_('Bitte antippen, wer die Paketnummer einträgt.');
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  // Spalte fehlt noch (Skript eingefügt, aber „Einrichten / prüfen" nicht ausgeführt) → jetzt anlegen.
  if (blatt.getMaxColumns() < SP.PAKET_VON || !text_(blatt.getRange(1, SP.PAKET_VON).getValue())) kopfSichern_(blatt, KOPF_BESTELLUNGEN);

  let werte, details, vorher;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = zeileFinden_(blatt, id);
    messen_('suchen');
    if (!t) throw abgelehnt_('Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.');
    werte = t.werte;
    vorher = paketAusZelle_(werte[SP.PAKET - 1]);
    details = kurz_(werte[SP.KUNDE - 1], werte[SP.MARKT - 1], datumAusZelle_(werte[SP.DATUM - 1]));
    if (vorher !== nr) {
      zellenSetzen_(blatt, t.zeile, werte, SP.PAKET, [nr, nr === '' ? '' : mitarbeiter]);
      SpreadsheetApp.flush();
    }
  } finally {
    lock.releaseLock();
  }
  messen_('schreiben');

  const bestellung = zeileZuBestellung_(werte);
  const antwort = { ok: true, bestellung: bestellung };
  if (nr !== '') {
    const doppelt = bestellungenLesen_(ss)
      .filter((b) => b.id !== id && b.datum === bestellung.datum && b.paket === nr && b.status !== 'storniert')
      .map((b) => ({ kunde: b.kunde, markt: b.markt }));
    if (doppelt.length) antwort.doppelt = doppelt;
    messen_('lesen');
  }
  if (vorher !== nr) {
    protokoll_(ss, id, nr === '' ? 'Paketnummer entfernt' : 'Paketnummer ' + nr, mitarbeiter, details + (vorher !== '' ? ' (vorher ' + vorher + ')' : ''), a.geraet, tablet.name);
    messen_('protokoll');
  }
  return antwort;
}

// ================== Dauerbestellung ==================

/** Steht in Spalte „Dauerbestellung" etwas mit „Woche" (auch von Hand getippt, z. B. „Jede Woche")? */
function istDauer_(wert) {
  return /woche/i.test(text_(wert));
}

/** Spalte Z „Sonderabholung" fehlt noch (Skript eingefügt, „Einrichten / prüfen" nicht ausgeführt) → jetzt anlegen. */
function sonderSpalteSichern_(blatt) {
  if (blatt.getMaxColumns() < SP.SONDER || !text_(blatt.getRange(1, SP.SONDER).getValue())) kopfSichern_(blatt, KOPF_BESTELLUNGEN);
}

/** Sonderabholung: Zelle „Ja" (Groß/klein egal). */
function istSonder_(wert) {
  return text_(wert).toLowerCase() === SONDER_JA.toLowerCase();
}

/** Anzeige-Name für Kalender und Mails: „Sonderabholung · Halle" statt nur „Halle". */
function marktAnzeige_(b) {
  return b.sonder ? 'Sonderabholung · ' + b.markt : b.markt;
}

/** Spalten X/Y fehlen noch (Skript eingefügt, „Einrichten / prüfen" nicht ausgeführt) → jetzt anlegen. */
function dauerSpaltenSichern_(blatt) {
  if (blatt.getMaxColumns() < SP.FOLGE || !text_(blatt.getRange(1, SP.FOLGE).getValue())) kopfSichern_(blatt, KOPF_BESTELLUNGEN);
}

/**
 * Dauerbestellung einrichten (an: true) oder beenden – nur mit Admin-PIN (wird hier geprüft, nicht nur in der App).
 * Beenden leert die Spalte auch bei schon angelegten Folgebestellungen (über „Folgebestellung" verkettet),
 * damit die Kette wirklich endet. Angelegte Bestellungen bleiben stehen.
 */
function dauerSetzen_(ss, tablet, a) {
  const pin = String(einstellungen_(ss)['Admin-PIN'] || '').trim();
  if (!pin || String(a.pin || '') !== pin) throw abgelehnt_('Falsche Admin-PIN – Dauerbestellung nicht geändert.');
  const id = String(a.id || '').trim();
  const an = a.an === true;
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  dauerSpaltenSichern_(blatt);
  messen_('konfig');

  let werte, details;
  const weitere = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = zeileFinden_(blatt, id);
    messen_('suchen');
    if (!t) throw abgelehnt_('Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.');
    werte = t.werte;
    if (an && istSonder_(werte[SP.SONDER - 1])) throw abgelehnt_('Eine Sonderabholung kann keine Dauerbestellung sein.');
    details = kurz_(werte[SP.KUNDE - 1], werte[SP.MARKT - 1], datumAusZelle_(werte[SP.DATUM - 1]));
    zellenSetzen_(blatt, t.zeile, werte, SP.DAUER, [an ? DAUER_TEXT : '']);
    if (!an) {
      let folge = text_(werte[SP.FOLGE - 1]);
      for (let i = 0; folge && i < 10; i++) {
        const f = zeileFinden_(blatt, folge);
        if (!f) break;
        if (istDauer_(f.werte[SP.DAUER - 1])) {
          zellenSetzen_(blatt, f.zeile, f.werte, SP.DAUER, ['']);
          weitere.push(zeileZuBestellung_(f.werte));
        }
        folge = text_(f.werte[SP.FOLGE - 1]);
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  messen_('schreiben');

  protokoll_(ss, id, an ? 'Dauerbestellung eingerichtet' : 'Dauerbestellung beendet', 'Admin-PIN', details, a.geraet, tablet.name);
  messen_('protokoll');
  const antwort = { ok: true, bestellung: zeileZuBestellung_(werte) };
  if (weitere.length) antwort.weitere = weitere;
  return antwort;
}

/**
 * Nachts (Auslöser nachtsArchivieren, ca. 3 Uhr): Jede Dauerbestellung, deren Abholtag heute oder früher ist und die
 * noch keine Folgebestellung hat, wird für eine Woche später kopiert – egal ob abgeholt, offen oder storniert.
 * Spalte „Folgebestellung" verhindert doppelte Kopien. → Anzahl neu angelegter Bestellungen.
 */
function dauerNachziehen_(ss) {
  const blatt = ss.getSheetByName(BLATT.bestellungen);
  if (!blatt || blatt.getMaxColumns() < SP.FOLGE) return 0;
  const konfig = konfigLaden_(ss);
  const heute = new Date();
  heute.setHours(0, 0, 0, 0);
  const kalender = kalenderMarke_(ss);
  const neu = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const letzte = blatt.getLastRow();
    if (letzte < 2) return 0;
    const werte = blatt.getRange(2, 1, letzte - 1, breite_(blatt)).getValues();
    const ids = {};
    werte.forEach((z) => { ids[text_(z[SP.ID - 1])] = true; });
    const jetzt = new Date();
    werte.forEach((z, i) => {
      const altId = text_(z[SP.ID - 1]);
      if (!altId || !istDauer_(z[SP.DAUER - 1]) || text_(z[SP.FOLGE - 1]) || istSonder_(z[SP.SONDER - 1])) return;
      const d = datumAusZelle_(z[SP.DATUM - 1]);
      if (!d || d > heute) return;
      const datum = dauerNaechsterTag_(konfig, text_(z[SP.MARKT - 1]), d, heute);
      const id = bestellIdErzeugen_(ids);
      const zeile = new Array(KOPF_BESTELLUNGEN.length).fill('');
      zeile[SP.ZEIT - 1] = jetzt;
      zeile[SP.MITARBEITER - 1] = DAUER_MITARBEITER;
      zeile[SP.MARKT - 1] = z[SP.MARKT - 1];
      zeile[SP.DATUM - 1] = datum;
      zeile[SP.KUNDE - 1] = z[SP.KUNDE - 1];
      zeile[SP.BESTELLUNG - 1] = z[SP.BESTELLUNG - 1];
      zeile[SP.KONTAKT - 1] = z[SP.KONTAKT - 1];
      zeile[SP.KOMMENTAR - 1] = z[SP.KOMMENTAR - 1];
      zeile[SP.ID - 1] = id;
      zeile[SP.STATUS - 1] = STATUS_TEXT.offen;
      zeile[SP.ERFASST_UEBER - 1] = DAUER_MITARBEITER;
      zeile[SP.KALENDER - 1] = kalender;
      zeile[SP.DAUER - 1] = DAUER_TEXT;
      blatt.getRange(i + 2, SP.FOLGE).setValue(id);
      neu.push({ zeile: zeile, altId: altId });
    });
    neu.forEach((n) => blatt.appendRow(n.zeile));
    if (neu.length) SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  neu.forEach((n) => {
    const z = n.zeile;
    protokoll_(ss, z[SP.ID - 1], 'Dauerbestellung angelegt', DAUER_MITARBEITER, kurz_(z[SP.KUNDE - 1], z[SP.MARKT - 1], z[SP.DATUM - 1]) + ' (aus ' + n.altId + ')', '', '');
  });
  return neu.length;
}

/**
 * Abholtag der Kopie: eine Woche später (nie vor heute – falls der Auslöser einmal ausgefallen ist). Fällt der Markt an
 * einem seiner üblichen Wochentage aus (Blatt „Sondertermine"), gleich eine weitere Woche später.
 */
function dauerNaechsterTag_(konfig, markt, d, heute) {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
  while (t < heute) t.setDate(t.getDate() + 7);
  const m = konfig.maerkte.filter((x) => x.name === markt)[0];
  for (let i = 0; m && i < 8 && m.tage.indexOf(t.getDay()) !== -1 && !marktFindetStatt_(m, t); i++) t.setDate(t.getDate() + 7);
  return t;
}

/** Neue Bestell-ID im Format der App (B- + 8 Zeichen), die es in `ids` noch nicht gibt. */
function bestellIdErzeugen_(ids) {
  const zeichen = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do {
    id = 'B-';
    for (let i = 0; i < 8; i++) id += zeichen.charAt(Math.floor(Math.random() * zeichen.length));
  } while (ids[id]);
  ids[id] = true;
  return id;
}

/** Menü: Dauerbestellungen sofort nachziehen (sonst nachts). */
function dauerJetzt() {
  const ss = tabelle_();
  zwischenspeicherLeeren_();
  const n = dauerNachziehen_(ss);
  SpreadsheetApp.getUi().alert(n ? n + ' Dauerbestellung(en) für die Woche darauf angelegt.' : 'Keine Dauerbestellung fällig (Abholtag noch nicht erreicht oder Folgebestellung schon angelegt).');
}

function pinPruefen_(ss, a) {
  const pin = String(einstellungen_(ss)['Admin-PIN'] || '').trim();
  messen_('konfig');
  if (!pin) {
    return { ok: true, richtig: false, hinweis: 'In der Tabelle ist noch keine Admin-PIN hinterlegt (Blatt „Einstellungen").' };
  }
  return { ok: true, richtig: String(a.pin || '') === pin };
}

// ================== Prüfung der Eingaben (wie v3) ==================

function felderPruefen_(f, konfig) {
  const mitarbeiter = text_(f.mitarbeiter);
  const markt = text_(f.markt);
  const datumText = text_(f.datum);
  const kunde = text_(f.kunde);
  const bestellung = text_(f.bestellung);
  const kontakt = text_(f.kontakt);
  const kommentar = text_(f.kommentar);

  const sonder = f.sonder === true;
  if (!mitarbeiter || !markt || !datumText || !kunde || !bestellung) {
    throw abgelehnt_(sonder
      ? 'Bitte alle Pflichtangaben ausfüllen (Ort, Abholtag, Kunde, Bestellung, Mitarbeiter).'
      : 'Bitte alle Pflichtangaben ausfüllen (Markt, Abholtag, Kunde, Bestellung, Mitarbeiter).');
  }
  if (konfig.mitarbeiter.indexOf(mitarbeiter) === -1) throw abgelehnt_('Unbekannter Mitarbeiter: ' + mitarbeiter);
  const m = konfig.maerkte.filter((x) => x.name === markt)[0];
  if (sonder) {
    // Sonderabholung: freier Ort, aber nie so wie ein echter Markt (sonst würde er mit dem Markt verwechselt).
    if (m) throw abgelehnt_('„' + markt + '" ist ein Markt. Für eine Sonderabholung bitte einen anderen Ort eintragen (z. B. „Halle").');
    if (markt.length > SONDER_ORT_MAX) throw abgelehnt_('Der Ort ist zu lang (höchstens ' + SONDER_ORT_MAX + ' Zeichen).');
  } else if (!m) {
    throw abgelehnt_('Unbekannter Markt: ' + markt);
  }

  const teile = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datumText);
  if (!teile) throw abgelehnt_('Ungültiges Datum.');
  const datum = new Date(Number(teile[1]), Number(teile[2]) - 1, Number(teile[3]));
  if (datum.getDate() !== Number(teile[3])) throw abgelehnt_('Ungültiges Datum.');
  // Kein Markttag (auch nicht laut Blatt „Sondertermine"): nur mit ausdrücklicher Bestätigung aus der App.
  const abweichend = !sonder && !marktFindetStatt_(m, datum);
  if (abweichend && f.abweichend !== true) {
    throw abgelehnt_('Das Datum passt nicht zu den Markttagen von „' + markt + '". Findet der Markt ausnahmsweise an dem Tag statt, im Formular „Abweichendes Datum eintragen" nutzen.');
  }
  const heute = new Date();
  heute.setHours(0, 0, 0, 0);
  if (datum < heute) throw abgelehnt_('Das Datum liegt in der Vergangenheit.');
  const spaetestens = new Date(heute.getTime());
  spaetestens.setDate(spaetestens.getDate() + MAX_VORLAUF_TAGE);
  if (datum > spaetestens) throw abgelehnt_('Das Datum liegt zu weit in der Zukunft (höchstens 2 Monate).');

  const werte = { kunde: kunde, bestellung: bestellung, kontakt: kontakt, kommentar: kommentar };
  Object.keys(MAX_LAENGE).forEach((k) => {
    if (werte[k].length > MAX_LAENGE[k]) throw abgelehnt_('„' + k + '" ist zu lang (höchstens ' + MAX_LAENGE[k] + ' Zeichen).');
  });

  return { mitarbeiter: mitarbeiter, markt: markt, datum: datum, kunde: kunde, bestellung: bestellung, kontakt: kontakt, kommentar: kommentar, abweichend: abweichend, sonder: sonder };
}

// ================== Lesen ==================

/** Märkte und Mitarbeiter (aus dem Zwischenspeicher, sonst aus dem Blatt „Konfiguration"). */
function konfigLaden_(ss) {
  const k = grunddaten_(ss).konfig;
  if (k.fehler) throw abgelehnt_(k.fehler);
  return k;
}

/** Konfiguration für die App. Der Schalter „Paketnummern" reist mit – so ändert er die Prüfsumme und alle Tablets merken ihn. */
function konfigFuerApp_(ss) {
  const e = einstellungen_(ss);
  return Object.assign({}, konfigLaden_(ss), { paketnummern: paketAn_(e), paketPin: paketPin_(e) });
}

function konfigLesen_(ss) {
  const blatt = ss.getSheetByName(BLATT.konfig);
  if (!blatt) return { fehler: 'Blatt „' + BLATT.konfig + '" fehlt in der Tabelle.' };
  const werte = blatt.getDataRange().getValues();
  const mitarbeiter = [];
  const maerkte = [];
  const fahrzeuge = [];
  const nurFahrzeug = [];   // Fahrzeug-Spalte ohne Markt/Tage → Reservefahrzeug (z. B. Anhänger zu Weihnachten)
  for (let i = 1; i < werte.length; i++) {
    const name = text_(werte[i][0]);
    if (name) mitarbeiter.push(name);
    const markt = text_(werte[i][2]);
    const tageText = text_(werte[i][3]);
    const fahrzeug = text_(werte[i][4]);
    if (markt && tageText) {
      const tage = tageText.split(',')
        .map((t) => WOCHENTAGE[t.trim().slice(0, 2).toLowerCase()])
        .filter((t) => t !== undefined);
      if (tage.length) {
        maerkte.push({ name: markt, tage: tage, fahrzeug: fahrzeug });
        if (fahrzeug && fahrzeuge.indexOf(fahrzeug) === -1) fahrzeuge.push(fahrzeug);
        continue;
      }
    }
    if (fahrzeug && nurFahrzeug.indexOf(fahrzeug) === -1) nurFahrzeug.push(fahrzeug);
  }
  if (!mitarbeiter.length || !maerkte.length) {
    return { fehler: 'Konfiguration unvollständig: Bitte im Blatt „Konfiguration" Mitarbeiter und Märkte eintragen.' };
  }
  const reserveNamen = nurFahrzeug.filter((f) => fahrzeuge.indexOf(f) === -1);
  sonderEintragen_(maerkte, sonderLesen_(ss, maerkte, fahrzeuge.concat(reserveNamen)).eintraege);
  return { mitarbeiter: mitarbeiter, maerkte: maerkte, fahrzeuge: fahrzeuge, reserve: reserveTage_(maerkte, reserveNamen) };
}

/** Namen der Reservefahrzeuge direkt aus dem Blatt (für „Einrichten / prüfen", auch ohne kommende Termine). */
function reserveNamenLesen_(ss) {
  const blatt = ss.getSheetByName(BLATT.konfig);
  if (!blatt) return [];
  const werte = blatt.getDataRange().getValues();
  const fest = [];
  const nur = [];
  for (let i = 1; i < werte.length; i++) {
    const f = text_(werte[i][4]);
    if (!f) continue;
    const tage = text_(werte[i][3]).split(',').filter((t) => WOCHENTAGE[t.trim().slice(0, 2).toLowerCase()] !== undefined);
    if (text_(werte[i][2]) && tage.length) { if (fest.indexOf(f) === -1) fest.push(f); } else if (nur.indexOf(f) === -1) nur.push(f);
  }
  return nur.filter((f) => fest.indexOf(f) === -1);
}

/**
 * Reservefahrzeuge (in „Konfiguration" ohne Markt/Tage) mit ihren kommenden Sonderterminen:
 * [{ name: 'Anhänger', tage: ['2026-12-19', …] }] – nur solche mit mindestens einem Tag ab heute.
 * Die App zeigt ein Reservefahrzeug in der Auswahl, sobald ein Tag in den nächsten 14 Tagen liegt.
 */
function reserveTage_(maerkte, namen) {
  return namen.map((name) => {
    const tage = [];
    maerkte.forEach((m) => Object.keys(m.fahrzeugAm || {}).forEach((t) => {
      if (m.fahrzeugAm[t] === name && tage.indexOf(t) === -1) tage.push(t);
    }));
    return { name: name, tage: tage.sort() };
  }).filter((r) => r.tage.length);
}

// ================== Sondertermine (Markt fällt aus / verlegt / zusätzlich) ==================

/** Findet der Markt an diesem Tag statt? Zusatztermin schlägt Ausfall, sonst gilt der Wochentag. */
function marktFindetStatt_(m, datum) {
  const t = datumText_(datum);
  if ((m.zusatz || []).indexOf(t) !== -1) return true;
  return m.tage.indexOf(datum.getDay()) !== -1 && (m.ausfall || []).indexOf(t) === -1;
}

/**
 * Hängt an jeden Markt `ausfall` und `zusatz` (Tage als JJJJ-MM-TT, nur ab heute) und `fahrzeugAm`
 * (Tag → Fahrzeug, nur wenn an dem Sondertermin ein anderes Fahrzeug fährt als üblich).
 */
function sonderEintragen_(maerkte, eintraege) {
  const heute = heuteText_();
  maerkte.forEach((m) => { m.ausfall = []; m.zusatz = []; m.fahrzeugAm = {}; });
  eintraege.forEach((e) => {
    const m = maerkte.filter((x) => x.name === e.markt)[0];
    if (e.ausfall && e.ausfall >= heute && m.ausfall.indexOf(e.ausfall) === -1) m.ausfall.push(e.ausfall);
    if (e.zusatz && e.zusatz >= heute) {
      if (m.zusatz.indexOf(e.zusatz) === -1) m.zusatz.push(e.zusatz);
      if (e.fahrzeug && e.fahrzeug !== m.fahrzeug) m.fahrzeugAm[e.zusatz] = e.fahrzeug;
    }
  });
  maerkte.forEach((m) => { m.ausfall.sort(); m.zusatz.sort(); });
}

/** Liest das Blatt „Sondertermine": brauchbare Zeilen als Einträge, alles andere als Warnung (für „Einrichten / prüfen"). */
function sonderLesen_(ss, maerkte, fahrzeuge) {
  const ergebnis = { eintraege: [], warnungen: [] };
  const blatt = ss.getSheetByName(BLATT.sonder);
  if (!blatt || blatt.getLastRow() < 2) return ergebnis;
  const namen = maerkte.map((m) => m.name);
  const werte = blatt.getRange(2, 1, blatt.getLastRow() - 1, KOPF_SONDER.length).getValues();
  werte.forEach((z, i) => {
    const markt = text_(z[0]);
    const leer = (w) => w === '' || w === null || w === undefined;
    if (!markt && leer(z[1]) && leer(z[2])) return;
    const zeile = 'Zeile ' + (i + 2);
    if (namen.indexOf(markt) === -1) { ergebnis.warnungen.push(zeile + ': Markt „' + markt + '" steht nicht im Blatt „' + BLATT.konfig + '".'); return; }
    const aus = leer(z[1]) ? null : sonderDatum_(z[1]);
    const zu = leer(z[2]) ? null : sonderDatum_(z[2]);
    if ((!leer(z[1]) && !aus) || (!leer(z[2]) && !zu)) { ergebnis.warnungen.push(zeile + ': Datum nicht lesbar (bitte als 23.12.2026 eintragen).'); return; }
    if (!aus && !zu) { ergebnis.warnungen.push(zeile + ': kein Datum eingetragen.'); return; }
    let fahrzeug = text_(z[4]);
    if (fahrzeug && fahrzeuge.indexOf(fahrzeug) === -1) {
      ergebnis.warnungen.push(zeile + ': Fahrzeug „' + fahrzeug + '" steht nicht im Blatt „' + BLATT.konfig + '" – es gilt das übliche Fahrzeug.');
      fahrzeug = '';
    }
    ergebnis.eintraege.push({ markt: markt, ausfall: aus ? datumText_(aus) : '', zusatz: zu ? datumText_(zu) : '', fahrzeug: fahrzeug });
  });
  return ergebnis;
}

/** Datum aus einer Zelle: echtes Datum, „2026-12-23" oder Text „23.12.2026" / „23.12.26". */
function sonderDatum_(roh) {
  const d = datumAusZelle_(roh);
  if (d) return d;
  const t = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(text_(roh));
  if (!t) return null;
  const jahr = Number(t[3]) < 100 ? 2000 + Number(t[3]) : Number(t[3]);
  const datum = new Date(jahr, Number(t[2]) - 1, Number(t[1]));
  return datum.getDate() === Number(t[1]) && datum.getMonth() === Number(t[2]) - 1 ? datum : null;
}

/**
 * Bestellung für einen Tag außerhalb der Markttage (am Tablet ausdrücklich bestätigt): Der Tag wird als
 * Sondertermin ins Blatt geschrieben – mit dem Fahrzeug, auf das das Tablet eingestellt ist. So pflegt sich die
 * Liste selbst, und alle Tablets bieten den Tag danach an. Die Antwort bringt die neue Konfiguration gleich mit.
 */
function sonderAntwort_(ss, antwort, p, a, tablet, konfig) {
  if (!p.abweichend) return antwort;
  try {
    const fahrzeug = konfig.fahrzeuge.indexOf(text_(a.fahrzeug)) !== -1 ? text_(a.fahrzeug) : '';
    let blatt = ss.getSheetByName(BLATT.sonder);
    if (!blatt) blatt = ss.insertSheet(BLATT.sonder);
    kopfSichern_(blatt, KOPF_SONDER);
    const notiz = 'vom Tablet „' + tablet.name + '" eingetragen (' + p.mitarbeiter + ', ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy') + ')';
    blatt.appendRow([p.markt, '', p.datum, notiz, fahrzeug]);
    zwischenspeicherLeeren_();
    antwort.konfig = konfigFuerApp_(ss);
    antwort.sondertermin = true;
    messen_('sondertermin');
  } catch (err) {
    Logger.log('Sondertermin konnte nicht eingetragen werden: ' + err.message);
  }
  return antwort;
}

/** Blatt „Sondertermine" anlegen, Auswahlliste der Märkte und Datumsformat setzen, Einträge prüfen. */
function sonderBlattSichern_(ss, konfig) {
  let blatt = ss.getSheetByName(BLATT.sonder);
  if (!blatt) blatt = ss.insertSheet(BLATT.sonder);
  kopfSichern_(blatt, KOPF_SONDER);
  blatt.getRange('B2:C').setNumberFormat('ddd dd.mm.yyyy');
  const konfigBlatt = ss.getSheetByName(BLATT.konfig);
  blatt.getRange('A2:A').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(konfigBlatt.getRange('C2:C'), true).setAllowInvalid(true).build());
  blatt.getRange('B2:C').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireDate().setAllowInvalid(true).setHelpText('Datum, z. B. 23.12.2026').build());

  blatt.getRange('E2:E').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(konfigBlatt.getRange('E2:E'), true).setAllowInvalid(true).build());

  const s = sonderLesen_(ss, konfig.maerkte, konfig.fahrzeuge.concat(reserveNamenLesen_(ss)));
  const heute = heuteText_();
  const kommend = s.eintraege.filter((e) => (e.ausfall && e.ausfall >= heute) || (e.zusatz && e.zusatz >= heute)).length;
  return ['Sondertermine: ' + (kommend ? kommend + ' kommende(r) Eintrag/Einträge ✓' : 'keine kommenden – Ausnahmen im Blatt „' + BLATT.sonder + '" eintragen (Markt fällt aus / findet an anderem Tag statt).')]
    .concat(s.warnungen.map((w) => '⚠ Sondertermine, ' + w)).join('\n');
}

/**
 * Tablets, Konfiguration und Einstellungen in einem Rutsch – aus dem Zwischenspeicher (spart pro Anfrage
 * drei Blätter lesen). Hand-Änderungen an diesen Blättern leeren ihn sofort (onEdit), sonst nach 10 Minuten.
 */
function grunddaten_(ss) {
  const cache = CacheService.getScriptCache();
  const roh = cache.get(CACHE_GRUNDDATEN);
  if (roh) {
    try { return JSON.parse(roh); } catch (err) { /* neu lesen */ }
  }
  const g = { konfig: konfigLesen_(ss), einstellungen: einstellungenLesen_(ss), tablets: tabletsLesen_(ss) };
  try { cache.put(CACHE_GRUNDDATEN, JSON.stringify(g), CACHE_SEKUNDEN); } catch (err) { /* zu groß o. Ä. – dann eben ohne */ }
  return g;
}

function zwischenspeicherLeeren_() {
  CacheService.getScriptCache().remove(CACHE_GRUNDDATEN);
}

function bestellungenLesen_(ss) {
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  const letzte = blatt.getLastRow();
  if (letzte < 2) return [];
  const werte = blatt.getRange(2, 1, letzte - 1, breite_(blatt)).getValues();
  return werte
    .filter((z) => text_(z[SP.ID - 1]))
    .map(zeileZuBestellung_)
    .filter((b) => b.datum);
}

function zeileZuBestellung_(z) {
  const datum = datumAusZelle_(z[SP.DATUM - 1]);
  return {
    id: text_(z[SP.ID - 1]),
    datum: datum ? datumText_(datum) : '',
    markt: text_(z[SP.MARKT - 1]),
    kunde: text_(z[SP.KUNDE - 1]),
    bestellung: text_(z[SP.BESTELLUNG - 1]),
    kontakt: text_(z[SP.KONTAKT - 1]),
    kommentar: text_(z[SP.KOMMENTAR - 1]),
    status: statusAusText_(z[SP.STATUS - 1]),
    erfasstVon: text_(z[SP.MITARBEITER - 1]),
    erfasstAm: zeitText_(z[SP.ZEIT - 1]),
    erfasstUeber: text_(z[SP.ERFASST_UEBER - 1]),
    geaendertVon: text_(z[SP.GEAENDERT_VON - 1]),
    geaendertAm: zeitText_(z[SP.GEAENDERT_AM - 1]),
    abgeholtAm: zeitText_(z[SP.ABGEHOLT_AM - 1]),
    storniertVon: text_(z[SP.STORNO_VON - 1]),
    storniertAm: zeitText_(z[SP.STORNO_AM - 1]),
    paket: paketAusZelle_(z[SP.PAKET - 1]),
    paketVon: text_(z[SP.PAKET_VON - 1]),
    dauer: istDauer_(z[SP.DAUER - 1]),
    folge: text_(z[SP.FOLGE - 1]),
    sonder: istSonder_(z[SP.SONDER - 1]),
  };
}

/** Paketnummer aus der Zelle: ganze Zahl 1–999, sonst leer (auch bei Tippfehlern von Hand). */
function paketAusZelle_(wert) {
  const n = Number(text_(wert));
  return Number.isInteger(n) && n >= 1 && n <= PAKET_MAX ? n : '';
}

/**
 * So viele Spalten lesen, wie das Blatt hat (höchstens alle bekannten). Neue Spalten (z. B. „Paketnummer")
 * legt erst „Einrichten / prüfen" an – bis dahin darf das Lesen nicht scheitern.
 */
function breite_(blatt) {
  return Math.min(KOPF_BESTELLUNGEN.length, blatt.getMaxColumns());
}

/** Sucht die Zeile mit der Bestell-ID (Zeilennummern taugen nicht – die Tabelle kann sortiert werden). */
function zeileFinden_(blatt, id) {
  const letzte = blatt.getLastRow();
  if (!id || letzte < 2) return null;
  // Google sucht selbst – schneller, als die ganze Spalte ins Skript zu holen.
  const treffer = blatt.getRange(2, SP.ID, letzte - 1, 1).createTextFinder(id).matchEntireCell(true).matchCase(true).findNext();
  if (!treffer) return null;
  const zeile = treffer.getRow();
  return { zeile: zeile, werte: blatt.getRange(zeile, 1, 1, breite_(blatt)).getValues()[0] };
}

/** Schreibt nebeneinanderliegende Zellen ab Spalte `spalte` und hält die gelesene Zeile `werte` auf demselben Stand. */
function zellenSetzen_(blatt, zeile, werte, spalte, neu) {
  blatt.getRange(zeile, spalte, 1, neu.length).setValues([neu]);
  neu.forEach((w, i) => { werte[spalte - 1 + i] = w; });
}

function statusAusText_(wert) {
  const t = text_(wert).toLowerCase();
  if (t === 'abgeholt') return 'abgeholt';
  if (t === 'storniert') return 'storniert';
  return 'offen'; // auch der alte v3-Wert „Aktiv"
}

function einstellungen_(ss) {
  return grunddaten_(ss).einstellungen;
}

function einstellungenLesen_(ss) {
  const blatt = ss.getSheetByName(BLATT.einstellungen);
  const e = {};
  if (!blatt) return e;
  blatt.getDataRange().getValues().forEach((z) => { if (text_(z[0])) e[text_(z[0])] = z[1]; });
  return e;
}

// ================== Tablets und Schlüssel ==================

function tabletPruefen_(ss, schluessel) {
  const s = text_(schluessel);
  if (s.length < 16) return null;
  const t = grunddaten_(ss).tablets.filter((x) => x.schluessel === s)[0];
  if (!t || !t.aktiv) return null; // unbekannt oder gesperrt
  zuletztGesehen_(ss, t.zeile);
  return { name: t.name, zeile: t.zeile };
}

function tabletsLesen_(ss) {
  const blatt = ss.getSheetByName(BLATT.tablets);
  if (!blatt) return [];
  const werte = blatt.getDataRange().getValues();
  const liste = [];
  for (let i = 1; i < werte.length; i++) {
    const schluessel = text_(werte[i][1]);
    if (!schluessel) continue;
    liste.push({
      name: text_(werte[i][0]) || 'Tablet ' + i,
      schluessel: schluessel,
      aktiv: text_(werte[i][2]).toLowerCase() !== 'nein',
      zeile: i + 1,
    });
  }
  return liste;
}

/** „Zuletzt gesehen" höchstens alle 10 Minuten schreiben – gemerkt im Zwischenspeicher, nicht im Blatt. */
function zuletztGesehen_(ss, zeile) {
  const cache = CacheService.getScriptCache();
  const merker = 'gesehen_' + zeile;
  if (cache.get(merker)) return;
  try {
    ss.getSheetByName(BLATT.tablets).getRange(zeile, 5).setValue(new Date());
    cache.put(merker, '1', 600);
  } catch (err) { /* unwichtig */ }
}

/** Langer Zufallsschlüssel (64 Zeichen). Entsteht hier im Skript – läuft nie durch Chat oder Repo. */
function schluesselErzeugen_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function neuerSchluessel() {
  const ui = SpreadsheetApp.getUi();
  const blatt = SpreadsheetApp.getActiveSheet();
  if (blatt.getName() !== BLATT.tablets) {
    ui.alert('Bitte zuerst im Blatt „Tablets" in die Zeile des Tablets klicken, dann erneut wählen.');
    return;
  }
  const zeile = blatt.getActiveRange().getRow();
  const name = text_(blatt.getRange(zeile, 1).getValue());
  if (zeile < 2 || !name) {
    ui.alert('Bitte in die Zeile eines Tablets klicken (nicht in die Überschrift).');
    return;
  }
  const antwort = ui.alert(
    'Neuer Schlüssel für „' + name + '"?',
    'Der bisherige Einrichtungs-Link funktioniert danach sofort nicht mehr. Das Tablet muss mit dem neuen Link (Spalte D) neu eingerichtet werden.',
    ui.ButtonSet.YES_NO);
  if (antwort !== ui.Button.YES) return;
  blatt.getRange(zeile, 2).setValue(schluesselErzeugen_());
  zwischenspeicherLeeren_();
  linkFormelSichern_(blatt.getRange(zeile, 4), zeile);
  ui.alert('Erledigt. Den neuen Einrichtungs-Link für „' + name + '" findest du in Spalte D.');
}

// ================== Kalender ==================
// Beim Speichern wird der Termin nur vorgemerkt (Spalte „Kalender-Abgleich" = „wartet"). Der Zeitauslöser
// „kalenderNachziehen" (jede Minute, angelegt von „Einrichten / prüfen") trägt ihn dann ein. So wartet
// das Tablet nicht auf den Kalender – der ist beim Speichern der langsamste Schritt.

function kalenderAn_(e) {
  return text_(e['Kalender-Spiegelung'] || 'Ja').toLowerCase() !== 'nein';
}

/** Wert für „Kalender-Abgleich" einer neuen oder geänderten Zeile ('' = Spiegelung aus). */
function paketAn_(e) {
  return text_(e['Paketnummern'] || 'Nein').toLowerCase() === 'ja';
}

/** „Paketnummern nur mit PIN": fehlt die Zeile oder steht dort etwas anderes als Nein → mit PIN (wie bisher). */
function paketPin_(e) {
  return text_(e['Paketnummern nur mit PIN'] || 'Ja').toLowerCase() !== 'nein';
}

function kalenderMarke_(ss) {
  return kalenderAn_(einstellungen_(ss)) ? KALENDER_WARTET : '';
}

function kalenderVormerken_(ss, blatt, zeile, werte) {
  const marke = kalenderMarke_(ss);
  if (marke) zellenSetzen_(blatt, zeile, werte, SP.KALENDER, [marke]);
}

/** Bisherige Fehlversuche laut „Kalender-Abgleich"; null = nichts zu tun (erledigt oder aufgegeben). */
function kalenderVersuche_(wert, auchAufgegebene) {
  const t = text_(wert);
  if (t === KALENDER_WARTET) return 0;
  const m = /^Fehler \((\d+)\//.exec(t);
  if (!m) return null;
  if (auchAufgegebene) return 0;
  return Number(m[1]) < KALENDER_MAX_VERSUCHE ? Number(m[1]) : null;
}

/** Zeitauslöser (jede Minute): vorgemerkte Termine eintragen. */
function kalenderNachziehen() {
  kalenderAbarbeiten_(false);
}

/** Menü: sofort abgleichen – auch Zeilen, bei denen es schon mehrmals nicht geklappt hat. */
function kalenderJetztAbgleichen() {
  const text = kalenderAbarbeiten_(true);
  SpreadsheetApp.getUi().alert('Kalender abgleichen', text, SpreadsheetApp.getUi().ButtonSet.OK);
}

function kalenderAbarbeiten_(auchAufgegebene) {
  const ss = tabelle_();
  const e = einstellungen_(ss);
  if (!kalenderAn_(e)) return 'Die Kalender-Spiegelung ist aus (Blatt „Einstellungen").';
  const blatt = ss.getSheetByName(BLATT.bestellungen);
  const n = blatt ? blatt.getLastRow() - 1 : 0;
  if (n < 1) return 'Nichts zu tun.';
  const marken = blatt.getRange(2, SP.KALENDER, n, 1).getValues();
  if (!marken.some((z) => kalenderVersuche_(z[0], auchAufgegebene) !== null)) return 'Nichts zu tun – alle Termine sind eingetragen.';
  const ids = blatt.getRange(2, SP.ID, n, 1).getValues();
  const offen = [];
  marken.forEach((z, i) => {
    if (kalenderVersuche_(z[0], auchAufgegebene) !== null && text_(ids[i][0])) offen.push(text_(ids[i][0]));
  });

  let kalender = null;
  let kalenderFehler = '';
  try { kalender = kalender_(e); } catch (err) { kalenderFehler = err.message; }
  const start = Date.now();
  let erledigt = 0;
  let fehler = 0;
  const lock = LockService.getScriptLock();
  for (let i = 0; i < offen.length; i++) {
    if (Date.now() - start > 4 * 60 * 1000) break; // Rest beim nächsten Lauf
    if (!lock.tryLock(10000)) break;               // App schreibt gerade viel – nächste Minute weiter
    try {
      // Unter der Sperre neu lesen: Die Zeile kann inzwischen verschoben oder erneut geändert sein.
      const t = zeileFinden_(blatt, offen[i]);
      if (!t) continue;
      const versuche = kalenderVersuche_(t.werte[SP.KALENDER - 1], auchAufgegebene);
      if (versuche === null) continue;
      let meldung = kalenderFehler;
      if (kalender) {
        try { kalenderAbgleichen_(kalender, blatt, t.zeile, t.werte); } catch (err) { meldung = err.message; }
      }
      blatt.getRange(t.zeile, SP.KALENDER).setValue(
        meldung ? 'Fehler (' + (versuche + 1) + '/' + KALENDER_MAX_VERSUCHE + '): ' + text_(meldung, 200) : '');
      SpreadsheetApp.flush();
      if (meldung) fehler++; else erledigt++;
    } finally {
      lock.releaseLock();
    }
  }
  const rest = offen.length - erledigt - fehler;
  return erledigt + ' Termin(e) eingetragen' + (fehler ? ', ' + fehler + ' mit Fehler (siehe Spalte „Kalender-Abgleich")' : '') +
    (rest ? ', ' + rest + ' folgen beim nächsten Lauf' : '') + '.';
}

/** Termin passend zur Zeile: anlegen, ändern (✓ bei Abgeholt), bei Storno löschen. Fehler werden geworfen. */
function kalenderAbgleichen_(kalender, blatt, zeile, z) {
  const b = zeileZuBestellung_(z);
  const eventId = text_(z[SP.EVENT - 1]);
  let termin = null;
  if (eventId && eventId.indexOf('KALENDER-FEHLER') !== 0) {
    try { termin = kalender.getEventById(eventId); } catch (err) { termin = null; }
  }
  if (b.status === 'storniert') {
    if (termin) termin.deleteEvent();
    if (eventId) blatt.getRange(zeile, SP.EVENT).setValue('');
    return;
  }
  const datum = datumAusZelle_(z[SP.DATUM - 1]);
  if (!datum) throw new Error('Zeile ohne gültiges Datum');
  const titel = (b.status === 'abgeholt' ? '✓ ' : '') + 'Bestellung: ' + b.kunde + ' – ' + marktAnzeige_(b);
  const beschreibung = [
    (b.sonder ? 'Sonderabholung, Ort: ' : 'Markt: ') + b.markt,
    'Kunde: ' + b.kunde,
    'Bestellung:\n' + b.bestellung,
    b.kontakt && 'Kontakt: ' + b.kontakt,
    b.kommentar && 'Kommentar: ' + b.kommentar,
    'Aufgenommen von: ' + b.erfasstVon,
    'Status: ' + STATUS_TEXT[b.status],
    'Bestell-Nr.: ' + b.id,
  ].filter(Boolean).join('\n');
  if (termin) {
    termin.setTitle(titel);
    termin.setDescription(beschreibung);
    termin.setAllDayDate(datum);
  } else {
    termin = kalender.createAllDayEvent(titel, datum, { description: beschreibung });
    blatt.getRange(zeile, SP.EVENT).setValue(termin.getId());
  }
}

/** Kalender über seine gemerkte Kennung öffnen (schnell); nur beim ersten Mal oder nach Umbenennen per Name suchen. */
function kalender_(e) {
  const name = text_(e['Kalender-Name']) || 'Bestellungen';
  const props = PropertiesService.getScriptProperties();
  let merk = null;
  try { merk = JSON.parse(props.getProperty('KALENDER') || 'null'); } catch (err) { merk = null; }
  if (merk && merk.name === name) {
    const k = CalendarApp.getCalendarById(merk.id);
    if (k) return k;
  }
  const liste = CalendarApp.getCalendarsByName(name);
  if (!liste.length) throw new Error('Kalender „' + name + '" nicht gefunden');
  props.setProperty('KALENDER', JSON.stringify({ name: name, id: liste[0].getId() }));
  return liste[0];
}

// ================== Archiv ==================

/**
 * Zeitauslöser (nachts um 3): zuerst Dauerbestellungen für die Woche darauf anlegen, dann alte Bestellungen
 * verschieben – Archiv nur, wenn in den Einstellungen eingeschaltet.
 */
function nachtsArchivieren() {
  const ss = tabelle_();
  try { dauerNachziehen_(ss); } catch (err) { Logger.log('Dauerbestellungen: ' + err.message); }
  const tage = archivTage_(einstellungen_(ss));
  if (tage) archivieren_(ss, tage);
}

/** Menü: sofort archivieren. */
function archivJetzt() {
  const ui = SpreadsheetApp.getUi();
  const ss = tabelle_();
  zwischenspeicherLeeren_();
  const tage = archivTage_(einstellungen_(ss));
  if (!tage) {
    ui.alert('Bitte erst im Blatt „Einstellungen" bei „Archivieren nach Tagen" eine Zahl eintragen (z. B. 60, mindestens 14).');
    return;
  }
  const n = archivieren_(ss, tage);
  ui.alert(n ? n + ' Bestellung(en) ins Blatt „Archiv" verschoben.' : 'Keine Bestellung, deren Abholtag älter als ' + tage + ' Tage ist.');
}

/** „Archivieren nach Tagen": Zahl ab 14, sonst 0 = aus (damit nie etwas Aktuelles verschwindet). */
function archivTage_(e) {
  const n = Number(text_(e['Archivieren nach Tagen']).replace(',', '.'));
  return n >= 14 ? Math.floor(n) : 0;
}

/**
 * Verschiebt Zeilen, deren Abholtag länger als `tage` zurückliegt, ans Ende des Blatts „Archiv"
 * (gleiche Spalten). Weniger Zeilen in „Bestellungen" = schnelleres Laden in der App.
 */
function archivieren_(ss, tage) {
  const blatt = blattPflicht_(ss, BLATT.bestellungen);
  const grenze = new Date();
  grenze.setHours(0, 0, 0, 0);
  grenze.setDate(grenze.getDate() - tage);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const letzte = blatt.getLastRow();
    if (letzte < 2) return 0;
    const werte = blatt.getRange(2, 1, letzte - 1, breite_(blatt)).getValues();
    const alt = [];
    werte.forEach((z, i) => {
      const d = datumAusZelle_(z[SP.DATUM - 1]);
      // Termin noch nicht im Kalender → bleibt, bis der Abgleich durch ist.
      if (d && d < grenze && kalenderVersuche_(z[SP.KALENDER - 1], false) === null) alt.push(i);
    });
    if (!alt.length) return 0;

    const archiv = ss.getSheetByName(BLATT.archiv) || ss.insertSheet(BLATT.archiv);
    kopfSichern_(archiv, KOPF_BESTELLUNGEN);
    formateSetzen_(archiv);
    const ziel = archiv.getLastRow() + 1;
    const fehlt = ziel + alt.length - 1 - archiv.getMaxRows();
    if (fehlt > 0) archiv.insertRowsAfter(archiv.getMaxRows(), fehlt);
    const n = werte[0].length;
    archiv.getRange(ziel, 1, alt.length, n).setValues(alt.map((i) => werte[i]));
    SpreadsheetApp.flush();

    // Google lässt nicht alle Zeilen unter der Überschrift löschen → notfalls eine leere anhängen.
    if (letzte === blatt.getMaxRows()) blatt.insertRowsAfter(letzte, 1);
    // Von unten nach oben löschen, zusammenhängende Zeilen in einem Schritt.
    for (let j = alt.length - 1; j >= 0;) {
      let k = j;
      while (k > 0 && alt[k - 1] === alt[k] - 1) k--;
      blatt.deleteRows(alt[k] + 2, j - k + 1);
      j = k - 1;
    }
    SpreadsheetApp.flush();
    protokoll_(ss, '', 'Archiviert', '', alt.length + ' Bestellung(en) mit Abholtag vor ' + Utilities.formatDate(grenze, Session.getScriptTimeZone(), 'dd.MM.yyyy'), '', '');
    return alt.length;
  } finally {
    lock.releaseLock();
  }
}

// ================== Bestell-Mails ==================

/** Zeitauslöser (alle 10 Minuten): fällige Zeilen im Blatt „Bestell-Mails" verschicken. */
function bestellMailsPruefen() {
  bestellMailsVersenden_(tabelle_(), new Date());
}

/** Menü: Mail der markierten Zeile sofort an das eigene Konto (ändert „Zuletzt gesendet" nicht). */
function bestellMailTesten() {
  const ui = SpreadsheetApp.getUi();
  const ss = tabelle_();
  const blatt = ss.getActiveSheet();
  const zelle = blatt.getActiveRange();
  if (blatt.getName() !== BLATT.mails || !zelle || zelle.getRow() < 2) {
    ui.alert('Bitte im Blatt „' + BLATT.mails + '" in die Zeile der Mail klicken, die du testen willst.');
    return;
  }
  const z = mailZeileLesen_(blatt, zelle.getRow());
  if (z.fehler) { ui.alert('⚠ ' + z.fehler); return; }
  const an = Session.getEffectiveUser().getEmail();
  const n = bestellMailSenden_(ss, z, new Date(), [an], true);
  ui.alert('Test-Mail an ' + an + ' geschickt (' + n + ' offene Bestellung(en)). Die eingetragenen Empfänger bekommen nichts.');
}

/** Alle Zeilen prüfen; fällig = heute ist der Versand-Tag, die Uhrzeit ist erreicht und heute wurde noch nicht gesendet. */
function bestellMailsVersenden_(ss, jetzt) {
  const blatt = ss.getSheetByName(BLATT.mails);
  if (!blatt || blatt.getLastRow() < 2) return 0;
  let gesendet = 0;
  for (let zeile = 2; zeile <= blatt.getLastRow(); zeile++) {
    const z = mailZeileLesen_(blatt, zeile);
    if (!z.aktiv || z.versandTag !== jetzt.getDay()) continue;
    const faellig = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate(), z.stunde || 0, z.minute || 0);
    if (jetzt < faellig || (z.zuletzt && z.zuletzt >= faellig)) continue;
    if (z.fehler) {
      // Nicht senden, nur Hinweis – wird der Fehler am selben Tag behoben, geht die Mail noch raus.
      const hinweis = '⚠ ' + tagKurz_(jetzt) + ' nicht gesendet: ' + z.fehler;
      if (text_(blatt.getRange(zeile, 8).getValue()) !== hinweis) blatt.getRange(zeile, 8).setValue(hinweis);
      continue;
    }
    try {
      const n = bestellMailSenden_(ss, z, jetzt, z.empfaenger, false);
      blatt.getRange(zeile, 7, 1, 2).setValues([[jetzt, n + ' Bestellung(en) an ' + z.empfaenger.length + ' Empfänger']]);
      gesendet++;
    } catch (err) {
      blatt.getRange(zeile, 8).setValue('⚠ Fehler beim Senden: ' + err.message + ' (nächster Versuch in 10 Minuten)');
    }
    SpreadsheetApp.flush();
  }
  return gesendet;
}

function mailZeileLesen_(blatt, zeile) {
  const w = blatt.getRange(zeile, 1, 1, KOPF_MAILS.length).getValues()[0];
  const anzeige = blatt.getRange(zeile, 2).getDisplayValue(); // Uhrzeit so, wie sie in der Zelle steht
  const z = {
    versandTag: wochentagAusText_(w[0]),
    von: wochentagAusText_(w[2]),
    bis: text_(w[3]) ? wochentagAusText_(w[3]) : wochentagAusText_(w[2]),
    empfaenger: text_(w[4]).split(/[\s,;]+/).filter((x) => x),
    aktiv: text_(w[5]).toLowerCase() !== 'nein' && text_(w[0]) !== '',
    zuletzt: w[6] instanceof Date && !isNaN(w[6].getTime()) ? w[6] : null,
  };
  const uhr = /^(\d{1,2})(?:[:.](\d{2}))?/.exec(text_(anzeige));
  if (uhr && Number(uhr[1]) < 24 && Number(uhr[2] || 0) < 60) { z.stunde = Number(uhr[1]); z.minute = Number(uhr[2] || 0); }

  if (z.versandTag === null) z.fehler = 'Versand-Tag unklar (Mo, Di, Mi, Do, Fr, Sa oder So).';
  else if (z.stunde === undefined) z.fehler = 'Uhrzeit unklar (z. B. 8:00).';
  else if (z.von === null || z.bis === null) z.fehler = 'Abholtage „von" / „bis" unklar (Mo, Di, Mi, Do, Fr, Sa oder So).';
  else if (!z.empfaenger.length) z.fehler = 'Keine Empfänger eingetragen.';
  else {
    const falsch = z.empfaenger.filter((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (falsch.length) z.fehler = 'Keine gültige Mail-Adresse: ' + falsch.join(', ');
  }
  return z;
}

function wochentagAusText_(wert) {
  const t = WOCHENTAGE[text_(wert).slice(0, 2).toLowerCase()];
  return t === undefined ? null : t;
}

/**
 * Zeitraum ab dem Versandtag: der nächste „von"-Tag (heute zählt mit) bis zum nächsten „bis"-Tag danach.
 * Beispiele: Mo verschickt, Mo–Sa → heute bis Samstag; So verschickt, Mo–Sa → die ganze nächste Woche.
 */
function mailZeitraum_(jetzt, von, bis) {
  const start = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
  start.setDate(start.getDate() + (von - start.getDay() + 7) % 7);
  const ende = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  ende.setDate(ende.getDate() + (bis - von + 7) % 7);
  return { start: start, ende: ende };
}

/** Baut die Mail und verschickt sie; Ergebnis = Zahl der offenen Bestellungen darin. */
function bestellMailSenden_(ss, z, jetzt, an, test) {
  const zr = mailZeitraum_(jetzt, z.von, z.bis);
  const von = datumText_(zr.start);
  const bis = datumText_(zr.ende);
  const liste = bestellungenLesen_(ss)
    .filter((b) => b.status === 'offen' && b.datum >= von && b.datum <= bis)
    .sort((a, b) => (a.datum + a.markt + a.kunde).localeCompare(b.datum + b.markt + b.kunde));

  const zeitraum = tagKurz_(zr.start) + (bis !== von ? ' – ' + tagKurz_(zr.ende) : '');
  const betreff = (test ? '[Test] ' : '') + 'Offene Bestellungen ' + zeitraum + ': ' + (liste.length || 'keine');
  const stand = Utilities.formatDate(jetzt, Session.getScriptTimeZone(), 'dd.MM. HH:mm');

  const text = [];
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:640px">',
    '<div style="font-size:22px;font-weight:bold;color:#0B3D66">Offene Bestellungen</div>',
    '<div style="font-size:15px;color:#3F4856;margin:4px 0 16px">Abholung ' + mailHtml_(tagLang_(zr.start)) +
      (bis !== von ? ' bis ' + mailHtml_(tagLang_(zr.ende)) : '') + ' · ' + liste.length + ' Bestellung' + (liste.length === 1 ? '' : 'en') + '</div>',
  ];
  text.push('Offene Bestellungen – Abholung ' + tagLang_(zr.start) + (bis !== von ? ' bis ' + tagLang_(zr.ende) : ''), '');
  if (!liste.length) {
    html.push('<div style="font-size:16px;padding:12px 0">Keine offenen Bestellungen in diesem Zeitraum.</div>');
    text.push('Keine offenen Bestellungen in diesem Zeitraum.');
  }
  let tag = '';
  liste.forEach((b) => {
    if (b.datum !== tag) {
      tag = b.datum;
      const d = datumAusZelle_(b.datum);
      const anzahl = liste.filter((x) => x.datum === tag).length;
      html.push('<div style="font-size:16px;font-weight:bold;color:#0B3D66;border-bottom:2px solid #0B3D66;padding:18px 0 4px;margin-bottom:4px">' +
        mailHtml_(tagLang_(d)) + ' <span style="font-weight:normal;color:#3F4856;font-size:14px">· ' + anzahl + '</span></div>');
      text.push('', '== ' + tagLang_(d) + ' ==');
    }
    const neben = [b.kunde, marktAnzeige_(b), b.kontakt].filter((x) => x);
    html.push('<div style="padding:10px 0;border-bottom:1px solid #D5DCE3">' +
      '<div style="font-size:18px;font-weight:bold;line-height:1.35">' + mailHtml_(b.bestellung).replace(/\n/g, '<br>') + '</div>' +
      (b.kommentar ? '<div style="font-size:14px;color:#1F2937;margin-top:3px">💬 ' + mailHtml_(b.kommentar).replace(/\n/g, '<br>') + '</div>' : '') +
      '<div style="font-size:13px;color:#6B7280;margin-top:3px">' + neben.map(mailHtml_).join(' · ') + '</div></div>');
    text.push('', b.bestellung + (b.kommentar ? '\n  Kommentar: ' + b.kommentar : ''), '  ' + neben.join(' · '));
  });
  html.push('<div style="font-size:12px;color:#6B7280;margin-top:20px">Automatisch aus der Tabelle „Fisch-Bestellungen" · Stand ' + stand +
    ' · nur offene Bestellungen (nicht abgeholt, nicht storniert). Versand und Empfänger stellst du im Blatt „' + BLATT.mails + '" ein.</div></div>');
  text.push('', '—', 'Automatisch aus der Tabelle „Fisch-Bestellungen" · Stand ' + stand);

  MailApp.sendEmail({ to: an.join(','), subject: betreff, body: text.join('\n'), htmlBody: html.join(''), name: 'Seefisch Bestellungen' });
  return liste.length;
}

function tagKurz_(d) { return TAG_KURZ[d.getDay()] + ' ' + Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd.MM.'); }
function tagLang_(d) { return TAG_LANG[d.getDay()] + ', ' + Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd.MM.'); }

/** Texte aus der Tabelle nie ungeprüft als HTML in die Mail. */
function mailHtml_(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Blatt „Bestell-Mails" anlegen (mit zwei Beispielzeilen ohne Empfänger) und Auswahllisten setzen. */
function mailsBlattSichern_(ss) {
  let blatt = ss.getSheetByName(BLATT.mails);
  const neu = !blatt;
  if (neu) blatt = ss.insertSheet(BLATT.mails);
  kopfSichern_(blatt, KOPF_MAILS);
  if (neu) MAILS_BEISPIEL.forEach((z) => blatt.appendRow(z));
  blatt.getRange('B2:B').setNumberFormat('@');
  blatt.getRange('G2:G').setNumberFormat('dd.mm.yyyy hh:mm');
  const tage = SpreadsheetApp.newDataValidation().requireValueInList(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], true).setAllowInvalid(true).build();
  ['A2:A', 'C2:C', 'D2:D'].forEach((b) => blatt.getRange(b).setDataValidation(tage));
  blatt.getRange('F2:F').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Ja', 'Nein'], true).build());

  let bereit = 0;
  for (let zeile = 2; zeile <= blatt.getLastRow(); zeile++) {
    const z = mailZeileLesen_(blatt, zeile);
    if (z.aktiv && !z.fehler) bereit++;
  }
  return 'Bestell-Mails: ' + (bereit ? bereit + ' Mail(s) eingestellt ✓' : 'noch keine mit Empfänger – im Blatt „' + BLATT.mails + '" eintragen.') +
    ' (heute noch ' + MailApp.getRemainingDailyQuota() + ' Mails möglich)';
}

// ================== Protokoll ==================

function protokoll_(ss, id, aktion, mitarbeiter, details, geraet, tablet) {
  try {
    const blatt = ss.getSheetByName(BLATT.protokoll) || ss.insertSheet(BLATT.protokoll);
    blatt.appendRow([new Date(), id, aktion, mitarbeiter || '', details || '', text_(geraet, 60), '', tablet || '']);
  } catch (err) {
    Logger.log('Protokoll konnte nicht geschrieben werden: ' + err.message);
  }
}

// ================== Einrichten (Menü „Bestell-App → Einrichten / prüfen") ==================

/**
 * Bringt die Tabelle in Form – gefahrlos mehrfach ausführbar: legt fehlende Blätter, Spalten
 * und Einstellungen an, erzeugt fehlende Tablet-Schlüssel und prüft den Kalender.
 * Bestehende Daten werden nicht verändert.
 */
function einrichten() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('TABELLE_ID', ss.getId());
  zwischenspeicherLeeren_();
  const meldungen = [];

  // Bestellungen + Protokoll: fehlende Spaltenüberschriften ergänzen, Formate setzen
  const bestellungen = ss.getSheetByName(BLATT.bestellungen) || ss.insertSheet(BLATT.bestellungen);
  kopfSichern_(bestellungen, KOPF_BESTELLUNGEN);
  formateSetzen_(bestellungen);
  kopfSichern_(ss.getSheetByName(BLATT.protokoll) || ss.insertSheet(BLATT.protokoll), KOPF_PROTOKOLL);

  // Konfiguration
  const konfig = ss.getSheetByName(BLATT.konfig);
  if (!konfig) throw new Error('Blatt „Konfiguration" fehlt.');
  if (!text_(konfig.getRange('E1').getValue())) konfig.getRange('E1').setValue('Fahrzeug').setFontWeight('bold');
  const k = konfigLaden_(ss);
  meldungen.push('Konfiguration: ' + k.mitarbeiter.length + ' Mitarbeiter, ' + k.maerkte.length + ' Märkte, Fahrzeuge: ' + (k.fahrzeuge.join(', ') || '–'));
  reserveNamenLesen_(ss).forEach((name) => {
    const r = (k.reserve || []).filter((x) => x.name === name)[0];
    meldungen.push('Reservefahrzeug „' + name + '": ' + (r
      ? r.tage.map((t) => t.slice(8, 10) + '.' + t.slice(5, 7) + '.').join(', ') + ' (erscheint 14 Tage vorher in der Auswahl)'
      : 'keine kommenden Sondertermine – erscheint nicht in der Auswahl'));
  });

  // Einstellungen: fehlende Zeilen mit Standardwert anlegen
  let einst = ss.getSheetByName(BLATT.einstellungen);
  if (!einst) {
    einst = ss.insertSheet(BLATT.einstellungen);
    einst.getRange(1, 1, 1, 3).setValues([['Einstellung', 'Wert', 'Erklärung']]).setFontWeight('bold');
  }
  const vorhanden = einst.getDataRange().getValues().map((z) => text_(z[0]));
  EINSTELLUNGEN_STANDARD.forEach((zeile) => { if (vorhanden.indexOf(zeile[0]) === -1) einst.appendRow(zeile); });
  benannterBereich_(ss, einst, 'APP_ADRESSE', 'App-Adresse');
  benannterBereich_(ss, einst, 'WEBAPP_ADRESSE', 'Web-App-Adresse');
  const e = einstellungen_(ss);

  // Tablets: je Fahrzeug + Firma eine Zeile, fehlende Schlüssel und Link-Formeln ergänzen
  let tablets = ss.getSheetByName(BLATT.tablets);
  if (!tablets) tablets = ss.insertSheet(BLATT.tablets);
  kopfSichern_(tablets, KOPF_TABLETS);
  if (tablets.getLastRow() < 2) k.fahrzeuge.concat(['Firma']).forEach((n) => tablets.appendRow([n, '', 'Ja']));
  const werte = tablets.getRange(1, 1, tablets.getLastRow(), 4).getValues();
  let neueSchluessel = 0;
  for (let i = 1; i < werte.length; i++) {
    if (!text_(werte[i][0])) continue;
    const z = i + 1;
    if (!text_(werte[i][1])) { tablets.getRange(z, 2).setValue(schluesselErzeugen_()); neueSchluessel++; }
    if (!text_(werte[i][2])) tablets.getRange(z, 3).setValue('Ja');
    linkFormelSichern_(tablets.getRange(z, 4), z);
  }
  meldungen.push('Tablets: ' + (werte.length - 1) + ' Zeilen, ' + neueSchluessel + ' neue Schlüssel erzeugt.');

  // Kalender prüfen
  if (text_(e['Kalender-Spiegelung'] || 'Ja').toLowerCase() === 'nein') {
    meldungen.push('Kalender-Spiegelung: aus.');
  } else {
    try {
      meldungen.push('Kalender: „' + kalender_(e).getName() + '" gefunden ✓');
    } catch (err) {
      meldungen.push('⚠ ' + err.message + ' – bitte den Namen im Blatt „Einstellungen" prüfen.');
    }
  }

  // Web-App-Adresse
  const webapp = text_(e['Web-App-Adresse']);
  if (!webapp) meldungen.push('⚠ Noch keine Web-App-Adresse im Blatt „Einstellungen" – erst nach dem Bereitstellen eintragen, dann erscheinen die Einrichtungs-Links.');
  else if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(webapp)) meldungen.push('⚠ Die Web-App-Adresse muss mit https://script.google.com/ beginnen und auf /exec enden.');
  else meldungen.push('Web-App-Adresse eingetragen ✓ – die Einrichtungs-Links stehen im Blatt „Tablets", Spalte D.');

  if (!text_(e['Admin-PIN'])) meldungen.push('⚠ Noch keine Admin-PIN im Blatt „Einstellungen".');

  meldungen.push(sonderBlattSichern_(ss, k));
  meldungen.push(mailsBlattSichern_(ss));
  meldungen.push(ausloeserSichern_(ss));
  const tage = archivTage_(e);
  meldungen.push(tage ? 'Archiv: Bestellungen älter als ' + tage + ' Tage wandern nachts ins Blatt „Archiv".' : 'Archiv: aus.');
  meldungen.push('Sonderabholung (Spalte Z „' + KOPF_BESTELLUNGEN[SP.SONDER - 1] + '"): freier Ort, den die Tablets beim Anlegen einer Bestellung eintippen – erscheint mit Kalendertermin und in den Bestell-Mails.');
  meldungen.push('Dauerbestellungen (Spalte X „' + KOPF_BESTELLUNGEN[SP.DAUER - 1] + '" = „' + DAUER_TEXT + '"): werden nachts um 3 für die Woche darauf kopiert.');
  zwischenspeicherLeeren_();

  const text = meldungen.join('\n');
  Logger.log(text);
  try { SpreadsheetApp.getUi().alert('Bestell-App – Einrichtung', text, SpreadsheetApp.getUi().ButtonSet.OK); } catch (err) { /* ohne Oberfläche */ }
}

/** Auslöser anlegen, falls sie fehlen: Kalender jede Minute nachziehen, nachts archivieren, Bestell-Mails alle 10 Minuten prüfen, Zwischenspeicher bei jeder Hand-Änderung leeren. */
function ausloeserSichern_(ss) {
  const vorhanden = ScriptApp.getProjectTriggers().map((t) => t.getHandlerFunction());
  const neu = [];
  if (vorhanden.indexOf('kalenderNachziehen') === -1) {
    ScriptApp.newTrigger('kalenderNachziehen').timeBased().everyMinutes(1).create();
    neu.push('Kalender jede Minute');
  }
  if (vorhanden.indexOf('nachtsArchivieren') === -1) {
    ScriptApp.newTrigger('nachtsArchivieren').timeBased().atHour(3).everyDays(1).create();
    neu.push('Archiv nachts');
  }
  if (vorhanden.indexOf('bestellMailsPruefen') === -1) {
    ScriptApp.newTrigger('bestellMailsPruefen').timeBased().everyMinutes(10).create();
    neu.push('Bestell-Mails alle 10 Minuten');
  }
  if (vorhanden.indexOf('beiAenderung') === -1) {
    ScriptApp.newTrigger('beiAenderung').forSpreadsheet(ss).onChange().create();
    neu.push('Änderungen von Hand (auch gelöschte Zeilen) gelten sofort');
  }
  return 'Zeitauslöser: ' + (neu.length ? neu.join(', ') + ' neu angelegt ✓' : 'vorhanden ✓');
}

/** Datums- und Textformate für „Bestellungen" und „Archiv". Text, damit z. B. 0171… oder +49… nicht zur Zahl wird. */
function formateSetzen_(blatt) {
  blatt.getRange('D2:D').setNumberFormat('dd.mm.yyyy');
  ['A', 'N', 'P', 'R'].forEach((s) => blatt.getRange(s + '2:' + s).setNumberFormat('dd.mm.yyyy hh:mm'));
  ['C', 'E', 'F', 'G', 'H'].forEach((s) => blatt.getRange(s + '2:' + s).setNumberFormat('@'));
}

function kopfSichern_(blatt, kopf) {
  if (blatt.getMaxColumns() < kopf.length) blatt.insertColumnsAfter(blatt.getMaxColumns(), kopf.length - blatt.getMaxColumns());
  const bisher = blatt.getRange(1, 1, 1, kopf.length).getValues()[0];
  kopf.forEach((name, i) => { if (!text_(bisher[i])) blatt.getRange(1, i + 1).setValue(name).setFontWeight('bold'); });
  if (blatt.getFrozenRows() < 1) blatt.setFrozenRows(1);
}

/**
 * Link-Formel in Spalte D anlegen oder reparieren (fehlt sie oder zeigt sie einen Fehler wie
 * „#ERROR!"). Je nach Tabellen-Sprache trennt Google mit „," oder „;" – darum beide probieren.
 */
function linkFormelSichern_(zelle, z) {
  if (zelle.getFormula() && !/^#/.test(zelle.getDisplayValue())) return;
  const formel = '=IF(OR(B' + z + '="",C' + z + '="Nein",WEBAPP_ADRESSE=""),"",APP_ADRESSE&"#api="&ENCODEURL(WEBAPP_ADRESSE)&"&k="&ENCODEURL(B' + z + '))';
  zelle.setFormula(formel);
  SpreadsheetApp.flush();
  if (/^#/.test(zelle.getDisplayValue())) zelle.setFormula(formel.replace(/,/g, ';'));
}

function benannterBereich_(ss, blatt, name, beschriftung) {
  if (ss.getRangeByName(name)) return;
  const zeilen = blatt.getDataRange().getValues();
  for (let i = 0; i < zeilen.length; i++) {
    if (text_(zeilen[i][0]) === beschriftung) { ss.setNamedRange(name, blatt.getRange(i + 1, 2)); return; }
  }
}

// ================== Messung (Anzeige „Geschwindigkeit" in den App-Einstellungen) ==================

let UHR_ = null;

function uhrStarten_() {
  UHR_ = { start: Date.now(), letzte: Date.now(), schritte: {} };
}

/** Zeit seit dem letzten Schritt unter `name` verbuchen. */
function messen_(name) {
  if (!UHR_) return;
  const jetzt = Date.now();
  UHR_.schritte[name] = (UHR_.schritte[name] || 0) + (jetzt - UHR_.letzte);
  UHR_.letzte = jetzt;
}

function messung_() {
  return UHR_ ? { server: Date.now() - UHR_.start, schritte: UHR_.schritte } : null;
}

// ================== Helfer ==================

function tabelle_() {
  const aktiv = SpreadsheetApp.getActiveSpreadsheet();
  if (aktiv) return aktiv;
  const id = PropertiesService.getScriptProperties().getProperty('TABELLE_ID');
  if (!id) throw new Error('Tabelle unbekannt – bitte einmal „Bestell-App → Einrichten / prüfen" ausführen.');
  return SpreadsheetApp.openById(id);
}

function blattPflicht_(ss, name) {
  const blatt = ss.getSheetByName(name);
  if (!blatt) throw abgelehnt_('Blatt „' + name + '" fehlt in der Tabelle.');
  return blatt;
}

/** Zellwert als bereinigter Text (Zeilenumbrüche innen bleiben erhalten). */
function text_(wert, max) {
  const t = String(wert === null || wert === undefined ? '' : wert).trim();
  return max ? t.slice(0, max) : t;
}

function datumAusZelle_(roh) {
  if (roh instanceof Date && !isNaN(roh.getTime())) return new Date(roh.getFullYear(), roh.getMonth(), roh.getDate());
  const t = /^(\d{4})-(\d{2})-(\d{2})/.exec(text_(roh));
  return t ? new Date(Number(t[1]), Number(t[2]) - 1, Number(t[3])) : null;
}

function datumText_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function heuteText_() { return datumText_(new Date()); }
function zeitText_(wert) { return wert instanceof Date && !isNaN(wert.getTime()) ? wert.toISOString() : ''; }

function kurz_(kunde, markt, datum) {
  const d = datum instanceof Date ? Utilities.formatDate(datum, Session.getScriptTimeZone(), 'dd.MM.yyyy') : '?';
  return text_(kunde) + ' – ' + text_(markt) + ' – ' + d;
}

/** Zeitpunkt des Tipps auf dem Tablet übernehmen, wenn plausibel (z. B. nach Funkloch), sonst jetzt. */
function zeitpunktAusApp_(wert) {
  const d = new Date(wert);
  const jetzt = new Date();
  if (isNaN(d.getTime()) || d > new Date(jetzt.getTime() + 5 * 60000) || jetzt - d > 7 * 86400000) return jetzt;
  return d;
}

function pruefsumme_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text, Utilities.Charset.UTF_8)
    .map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}
