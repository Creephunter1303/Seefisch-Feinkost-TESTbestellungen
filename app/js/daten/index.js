// Datenanbindung. Die Oberfläche spricht nur mit diesem Interface – zieht das Backend
// später um (eigener Server statt Apps Script), wird nur die Datenquelle getauscht.
//
//   laden()                                   → { konfig, bestellungen, tablet? }  (Bestellungen ab heute)
//   neu(felder)                               → { bestellung, warnung? }   felder.id = Bestell-ID vom Tablet
//   aendern(felder)                           → { bestellung, warnung? }
//   stornieren({ id, mitarbeiter })           → { bestellung, warnung? }
//   statusSetzen({ id, status, zeit })        → { bestellung, warnung? }   status: 'abgeholt' | 'offen'
//   paketSetzen({ id, paket, mitarbeiter })   → { bestellung, doppelt? }   paket: 1–999 oder '' (entfernen); Bestellung trägt paketVon
//   pinPruefen(pin)                           → true | false
//   dauerSetzen({ id, an, pin })              → { bestellung, weitere? }   Dauerbestellung ein/aus (Admin-PIN, prüft das Backend);
//                                               weitere = beim Beenden mitbeendete Folgebestellungen. Bestellungen tragen `dauer` (true/false).
//
// konfig = { fahrzeuge: [...], maerkte: [{ name, tage: [0–6], fahrzeug, ausfall: ['JJJJ-MM-TT'], zusatz: [...] }], mitarbeiter: [...] }
//   konfig.paketnummern = Schalter „Paketnummern" aus dem Blatt „Einstellungen" (fehlt bei älterem Backend = aus).
//   konfig.paketPin = „Paketnummern nur mit PIN" (false = alle Tablets dürfen eintragen; fehlt = mit PIN).
//   Bestellungen tragen dann `paket` (Zahl oder ''); doppelt = [{ kunde, markt }] mit derselben Nummer am selben Tag.
//   Bestellungen tragen `sonder` (true = Sonderabholung: `markt` ist ein frei getippter Ort, Datum frei; neu/aendern: `sonder: true` senden).
//   ausfall/zusatz = Sondertermine (können bei älterem Backend fehlen); neu/aendern: `abweichend: true` erlaubt einen Tag außerhalb der Markttage.
// Fehler: Verbindungsfehler (nichts gespeichert, erneut versuchen; Unterart Zugangsfehler = Tablet
// gesperrt) oder Serverfehler (abgelehnt). Neu-Anlage ist idempotent (gleiche Bestell-ID).

import { DemoDaten } from './demo.js';
import { AppsScriptDaten } from './appsscript.js';
import { SupabaseDaten, SUPABASE_ADRESSE, SUPABASE_ADRESSE_ALT } from './supabase.js';
import { TEST } from '../umgebung.js';
import { lesen, schreiben, loeschen } from '../speicher.js';

const VERBINDUNG = 'verbindung';

/** Echte Anbindung, sobald das Tablet über einen Einrichtungs-Link eingerichtet ist – sonst Prototyp. */
export function datenquelleErstellen() {
  const v = lesen(VERBINDUNG);
  // Umzug der Test-Schnittstelle: Schlüssel und Wartendes bleiben, nur die Adresse ändert sich.
  if (TEST && v && SUPABASE_ADRESSE_ALT.test(v.api)) { v.api += '-test'; schreiben(VERBINDUNG, v); }
  if (v && v.api && v.schluessel) return SUPABASE_ADRESSE.test(v.api) ? new SupabaseDaten(v) : new AppsScriptDaten(v);
  return new DemoDaten();
}

const NEU_VERBUNDEN = 'neu_verbunden';

/**
 * Einrichtungs-Link prüfen: …/#api=<Web-App-Adresse>&k=<Schlüssel>. Nimmt den ganzen Link oder
 * nur den Teil hinter „#" an (Leerzeichen/Zeilenumbrüche vom Kopieren werden entfernt).
 * → { api, schluessel } oder { fehler: 'Text für die Anzeige' }
 */
export function linkPruefen(text) {
  const roh = String(text || '').replace(/\s+/g, '');
  const teil = roh.includes('#') ? roh.slice(roh.indexOf('#') + 1) : roh;
  if (!teil.includes('api=')) {
    return { fehler: 'Das ist kein Einrichtungs-Link. Bitte den ganzen Link aus der Tabelle kopieren (Blatt „Tablets", Spalte D).' };
  }
  const p = new URLSearchParams(teil);
  const api = p.get('api') || '';
  const schluessel = p.get('k') || '';
  // Nur echte Google-Apps-Script-Adressen annehmen (kein Umleiten auf fremde Server).
  const google = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(api);
  // Supabase vorerst nur in der Testversion – die echte App lehnt solche Links ab.
  const supabase = TEST && SUPABASE_ADRESSE.test(api);
  // Nur beim Testen am Mac: Test-Server auf localhost erlauben.
  const lokal = ['localhost', '127.0.0.1'].includes(location.hostname) && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(api);
  if (!(google || supabase || lokal)) return { fehler: TEST
    ? 'Die Adresse im Link gehört weder zum Google-Skript noch zu Supabase. Bitte den ganzen Link neu kopieren.'
    : 'Die Adresse im Link ist keine Google-Apps-Script-Adresse. Bitte den Link neu aus der Tabelle kopieren.' };
  if (schluessel.length < 16) return { fehler: 'Der Schlüssel im Link ist unvollständig. Bitte den ganzen Link neu aus der Tabelle kopieren.' };
  return { api, schluessel };
}

/** Anderer Schlüssel = Wartendes wird verworfen. Dann vorher fragen, nie still. → null = weitermachen, sonst Fehlertext. */
function wartendesPruefen({ schluessel }) {
  const bisher = lesen(VERBINDUNG);
  const n = bisher && bisher.schluessel !== schluessel ? lesen('warteschlange', []).length : 0;
  if (!n) return null;
  const text = n === 1 ? '1 Änderung ist' : n + ' Änderungen sind';
  return window.confirm(text + ' noch nicht gesendet. Beim Wechsel der Verbindung geht das verloren.\n\nTrotzdem neu verbinden?')
    ? null : text + ' noch nicht gesendet. Bitte erst senden lassen, dann den Link noch einmal öffnen.';
}

function verbindungSpeichern({ api, schluessel }) {
  // Neues Tablet bzw. neuer Schlüssel: Daten aus dem Prototyp oder vom alten Stand verwerfen.
  // Gleicher Schlüssel, nur neue Web-App-Adresse (neue Bereitstellung): Wartendes behalten.
  const bisher = lesen(VERBINDUNG);
  if (!bisher || bisher.schluessel !== schluessel) {
    ['letzter_stand', 'warteschlange', 'entwurf', 'ansicht_temp', 'demo_daten'].forEach(loeschen);
  }
  schreiben(VERBINDUNG, { api, schluessel, seit: new Date().toISOString() });
  schreiben(NEU_VERBUNDEN, true);
}

/**
 * Einrichtungs-Link aus der Adresszeile auswerten. Der Teil hinter „#" wird nie an GitHub
 * übertragen. Danach verschwindet er aus der Adresszeile, damit der Schlüssel nicht in
 * Lesezeichen oder Verlauf landet. → null (kein Link oder übernommen), sonst Fehlertext für die Anzeige.
 */
export function einrichtungAusLink() {
  if (!location.hash.includes('api=')) return null;
  const v = linkPruefen(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  const fehler = v.fehler || wartendesPruefen(v);
  if (fehler) return fehler;
  verbindungSpeichern(v);
  return null;
}

/**
 * Eingefügter Einrichtungs-Link (für die App vom iPhone-Home-Bildschirm: Die hat einen eigenen
 * Speicher und bekommt den Link aus Safari nicht mit). → null bei Erfolg, sonst Fehlertext.
 */
export function einrichtungAusText(text) {
  const v = linkPruefen(text);
  const fehler = v.fehler || wartendesPruefen(v);
  if (fehler) return fehler;
  verbindungSpeichern(v);
  return null;
}

/** Gerade erst verbunden (Link geöffnet oder eingefügt)? Meldet das nur einmal. */
export function neuVerbunden() {
  const ja = lesen(NEU_VERBUNDEN) === true;
  loeschen(NEU_VERBUNDEN);
  return ja;
}

/** Tablet abmelden (zurück zum Prototyp mit Beispieldaten). */
export function verbindungTrennen() {
  ['verbindung', 'letzter_stand', 'warteschlange', 'entwurf', 'ansicht_temp'].forEach(loeschen);
}
