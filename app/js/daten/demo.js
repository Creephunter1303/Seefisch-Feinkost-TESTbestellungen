// Datenquelle für den Prototyp: tut so, als wäre ein Server da. Alles bleibt auf diesem
// Tablet (localStorage). Antworten kommen mit kleiner Verzögerung wie im echten Netz,
// und „Verbindung unterbrechen" lässt sich zum Testen einschalten.

import { Verbindungsfehler, Serverfehler } from './fehler.js';
import { DEMO_KONFIG, beispielBestellungen } from './beispieldaten.js';
import { lesen, schreiben, loeschen } from '../speicher.js';
import { heuteIso, plusTage, wochenstart } from '../datum.js';
import { bestellungPruefen } from '../pruefung.js';
import { findetStatt } from '../logik.js';

const DATEN = 'demo_daten';
const DATEN_VERSION = 3; // erhöhen, wenn sich Märkte/Fahrzeuge der Beispieldaten ändern
const EINSTELLUNGEN = 'demo_einstellungen';
const SONDER = 'demo_sondertermine';
const DEMO_PIN = '1234';

export function demoEinstellungen() {
  return { offline: false, weihnachten: false, paketnummern: false, paketOhnePin: false, tag: null, ...lesen(EINSTELLUNGEN, {}) };
}

export function demoEinstellungenSpeichern(e) { schreiben(EINSTELLUNGEN, e); }

export function demoDatenZuruecksetzen() { loeschen(DATEN); loeschen(SONDER); }

const kopie = (x) => JSON.parse(JSON.stringify(x));

/** Beispiel-Konfiguration mit einem Sondertermin: Hildesheim ist nächste Woche von Samstag auf Freitag vorgezogen. */
function demoKonfig() {
  const k = kopie(DEMO_KONFIG);
  k.paketnummern = !!demoEinstellungen().paketnummern;   // wie der Schalter im Blatt „Einstellungen"
  k.paketPin = !demoEinstellungen().paketOhnePin;         // wie „Paketnummern nur mit PIN"
  const montag = plusTage(wochenstart(heuteIso()), 7);
  k.maerkte.forEach((m) => { m.ausfall = []; m.zusatz = []; m.fahrzeugAm = {}; });
  const m = k.maerkte.find((x) => x.name === 'Hildesheim');
  if (m) { m.ausfall.push(plusTage(montag, 5)); m.zusatz.push(plusTage(montag, 4)); }
  // Vom „Tablet" eingetragene Sondertermine (abweichendes Datum) – wie die Zeilen im Blatt „Sondertermine".
  for (const s of lesen(SONDER, [])) {
    const markt = k.maerkte.find((x) => x.name === s.markt);
    if (!markt || s.tag < heuteIso()) continue;
    if (!markt.zusatz.includes(s.tag)) markt.zusatz.push(s.tag);
    if (s.fahrzeug && s.fahrzeug !== markt.fahrzeug) markt.fahrzeugAm[s.tag] = s.fahrzeug;
  }
  return k;
}

/** Wie das Backend: abweichender Markttag wird Sondertermin, die Antwort bringt die neue Konfiguration mit. */
function demoSondertermin(f, antwort) {
  const m = demoKonfig().maerkte.find((x) => x.name === f.markt);
  if (!f.abweichend || !m || findetStatt(m, f.datum)) return antwort;
  const fahrzeug = DEMO_KONFIG.fahrzeuge.includes(f.fahrzeug) ? f.fahrzeug : '';
  schreiben(SONDER, lesen(SONDER, []).concat([{ markt: f.markt, tag: f.datum, fahrzeug }]));
  return { ...antwort, konfig: demoKonfig(), sondertermin: true };
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export class DemoDaten {
  constructor() {
    this.istDemo = true;
  }

  /** Beispieldaten passend zu „heute"; selbst angelegte Bestellungen bleiben erhalten. */
  _daten() {
    const e = demoEinstellungen();
    const heute = heuteIso();
    let d = lesen(DATEN, null);
    if (!d || d.version !== DATEN_VERSION || d.erzeugtFuer !== heute || d.weihnachten !== e.weihnachten) {
      const eigene = d && d.version === DATEN_VERSION ? d.bestellungen.filter((b) => b.eigene && b.datum >= heute) : [];
      d = {
        version: DATEN_VERSION,
        erzeugtFuer: heute,
        weihnachten: e.weihnachten,
        bestellungen: beispielBestellungen(DEMO_KONFIG, heute, e.weihnachten).concat(eigene),
      };
      schreiben(DATEN, d);
    }
    return d;
  }

  async _netz() {
    await pause(250 + Math.random() * 450);
    if (demoEinstellungen().offline) throw new Verbindungsfehler('Keine Verbindung zum Server.');
  }

  _finden(d, id) {
    const b = d.bestellungen.find((x) => x.id === id);
    if (!b) throw new Serverfehler('Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.');
    return b;
  }

  async laden() {
    await this._netz();
    const heute = heuteIso();
    const d = this._daten();
    return { konfig: demoKonfig(), bestellungen: kopie(d.bestellungen.filter((b) => b.datum >= heute)) };
  }

  async neu(f) {
    await this._netz();
    const d = this._daten();
    const vorhanden = d.bestellungen.find((b) => b.id === f.id);
    if (vorhanden) return { bestellung: kopie(vorhanden) }; // schon angekommen (erneutes Senden)
    const fehler = bestellungPruefen(f, demoKonfig(), { heute: heuteIso() });
    if (Object.keys(fehler).length) throw new Serverfehler(Object.values(fehler)[0]);
    const b = {
      id: f.id,
      datum: f.datum,
      markt: f.markt,
      kunde: f.kunde.trim(),
      bestellung: f.bestellung.trim(),
      kontakt: (f.kontakt || '').trim(),
      kommentar: (f.kommentar || '').trim(),
      sonder: f.sonder === true,
      status: 'offen',
      erfasstVon: f.mitarbeiter,
      erfasstAm: new Date().toISOString(),
      erfasstUeber: f.tablet || '',
      geaendertVon: '', geaendertAm: '',
      abgeholtAm: '',
      storniertVon: '', storniertAm: '',
      eigene: true,
    };
    d.bestellungen.push(b);
    schreiben(DATEN, d);
    return demoSondertermin(f, { bestellung: kopie(b) });
  }

  async aendern(f) {
    await this._netz();
    const d = this._daten();
    const b = this._finden(d, f.id);
    if (b.status === 'storniert') throw new Serverfehler('Diese Bestellung ist storniert und kann nicht mehr geändert werden.');
    const fehler = bestellungPruefen(f, demoKonfig(), { heute: heuteIso(), bearbeiten: true });
    if (Object.keys(fehler).length) throw new Serverfehler(Object.values(fehler)[0]);
    Object.assign(b, {
      markt: f.markt,
      datum: f.datum,
      kunde: f.kunde.trim(),
      bestellung: f.bestellung.trim(),
      kontakt: (f.kontakt || '').trim(),
      kommentar: (f.kommentar || '').trim(),
      sonder: f.sonder === true,
      geaendertVon: f.mitarbeiter,
      geaendertAm: new Date().toISOString(),
    });
    schreiben(DATEN, d);
    return demoSondertermin(f, { bestellung: kopie(b) });
  }

  async stornieren({ id, mitarbeiter }) {
    await this._netz();
    const d = this._daten();
    const b = this._finden(d, id);
    if (!DEMO_KONFIG.mitarbeiter.includes(mitarbeiter)) throw new Serverfehler('Bitte antippen, wer storniert.');
    if (b.status !== 'storniert') {
      b.status = 'storniert';
      b.storniertVon = mitarbeiter;
      b.storniertAm = new Date().toISOString();
      schreiben(DATEN, d);
    }
    return { bestellung: kopie(b) };
  }

  async statusSetzen({ id, status, zeit }) {
    await this._netz();
    if (status !== 'abgeholt' && status !== 'offen') throw new Serverfehler('Unbekannter Status: ' + status);
    const d = this._daten();
    const b = this._finden(d, id);
    if (b.status === 'storniert' && status === 'abgeholt') {
      throw new Serverfehler('Die Bestellung von ' + b.kunde + ' wurde inzwischen storniert.');
    }
    if (b.status === 'storniert') { b.storniertVon = ''; b.storniertAm = ''; } // Storno aufheben
    b.status = status;
    b.abgeholtAm = status === 'abgeholt' ? (zeit || new Date().toISOString()) : '';
    schreiben(DATEN, d);
    return { bestellung: kopie(b) };
  }

  async paketSetzen({ id, paket, mitarbeiter }) {
    await this._netz();
    if (!demoEinstellungen().paketnummern) throw new Serverfehler('Paketnummern sind gerade ausgeschaltet (Tabelle, Blatt „Einstellungen").');
    const nr = paket === '' || paket === null || paket === undefined ? '' : Number(paket);
    if (nr !== '' && !(Number.isInteger(nr) && nr >= 1 && nr <= 999)) throw new Serverfehler('Paketnummer bitte als Zahl von 1 bis 999.');
    if (!DEMO_KONFIG.mitarbeiter.includes(mitarbeiter)) throw new Serverfehler('Bitte antippen, wer die Paketnummer einträgt.');
    const d = this._daten();
    const b = this._finden(d, id);
    b.paket = nr;
    b.paketVon = nr === '' ? '' : mitarbeiter;
    schreiben(DATEN, d);
    const doppelt = nr === '' ? [] : d.bestellungen
      .filter((x) => x.id !== id && x.datum === b.datum && x.paket === nr && x.status !== 'storniert')
      .map((x) => ({ kunde: x.kunde, markt: x.markt }));
    return { bestellung: kopie(b), doppelt: doppelt.length ? doppelt : undefined };
  }

  /** Prototyp: nur das Merkmal setzen – das nächtliche Kopieren macht erst das echte Backend. */
  async dauerSetzen({ id, an, pin }) {
    await this._netz();
    if (pin !== DEMO_PIN) throw new Serverfehler('Falsche Admin-PIN – Dauerbestellung nicht geändert.');
    const d = this._daten();
    const b = this._finden(d, id);
    b.dauer = an === true;
    schreiben(DATEN, d);
    return { bestellung: kopie(b) };
  }

  async pinPruefen(pin) {
    await this._netz();
    return pin === DEMO_PIN;
  }
}
