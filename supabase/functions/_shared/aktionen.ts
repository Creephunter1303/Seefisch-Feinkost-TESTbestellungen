// Die Aktionen der Schnittstelle – gleiche Namen, Antwortfelder und Fehlertexte wie backend/Code.gs.
// Im Protokoll stehen nie Kundennamen, Kontakte oder frei getippte Orte.

import {
  Ablehnung, datumDeutsch, type Felder, felderPruefen, heuteInDeutschland, type Konfig, konfigBauen,
  PAKET_MAX, type Rohdaten, sha256, text, zeitpunktAusApp,
} from './regeln.ts';

// deno-lint-ignore no-explicit-any
export type Zeile = Record<string, any>;
export interface Db {
  abfrage(sql: string, werte?: unknown[]): Promise<Zeile[]>;
  /** Alles oder nichts. Innerhalb nur das übergebene `tx` benutzen. */
  transaktion<T>(tun: (tx: Db) => Promise<T>): Promise<T>;
}
/** In den Abfragen steht „bereich.tabelle" – hier wird daraus live.tabelle oder test."TEST_tabelle". Funktionen (direkt mit Klammer) ohne Vorsatz. */
export type Bereich = 'test' | 'live';
const VORSATZ: Record<Bereich, string> = { test: 'TEST_', live: '' };
export const imBereich = (sql: string, bereich: Bereich) =>
  sql.replace(/\bbereich\.(\w+)(\(?)/g, (_, name, klammer) => klammer ? `${bereich}.${name}(` : `${bereich}."${VORSATZ[bereich]}${name}"`);
export type Anfrage = Record<string, unknown>;
export type Antwort = Record<string, unknown> & { ok: boolean };
interface Tablet { id: number; name: string }
interface Kontext { db: Db; a: Anfrage; tablet: Tablet; heute: string; messen: (schritt: string) => void }

const SPALTEN = `id, datum::text as datum, markt, kunde, bestellung, kontakt, kommentar, status, erfasst_von, erfasst_am,
  erfasst_ueber, geaendert_von, geaendert_am, abgeholt_am, storniert_von, storniert_am, paket, paket_von, dauer, folge, sonder`;
const NICHT_GEFUNDEN = 'Diese Bestellung wurde nicht gefunden. Bitte die Übersicht aktualisieren.';

const AKTIONEN: Record<string, (k: Kontext) => Promise<Antwort>> = {
  laden, neu, aendern, stornieren, status: statusSetzen, paket: paketSetzen, pin: pinPruefen, dauer: dauerSetzen,
};

export async function bearbeiten(db: Db, a: Anfrage, heute = heuteInDeutschland()): Promise<Antwort> {
  const start = performance.now();
  let letzte = start;
  const schritte: Record<string, number> = {};
  const messen = (schritt: string) => {
    const jetzt = performance.now();
    schritte[schritt] = (schritte[schritt] ?? 0) + Math.round(jetzt - letzte);
    letzte = jetzt;
  };
  const antwort = a.aktion === 'mail' ? await mailListe(db, a) : await ausfuehren();
  return { ...antwort, zeit: { server: Math.round(performance.now() - start), schritte } };

  async function ausfuehren(): Promise<Antwort> {
    const tablet = await tabletPruefen(db, a.schluessel);
    messen('tablet');
    if (!tablet) {
      return {
        ok: false, code: 'schluessel',
        fehler: 'Dieses Tablet ist nicht (mehr) freigeschaltet. Bitte einen neuen Einrichtungs-Link öffnen.',
      };
    }
    const name = String(a.aktion ?? '');
    if (!Object.hasOwn(AKTIONEN, name)) return { ok: false, fehler: 'Unbekannte Aktion: ' + name.slice(0, 40) };
    try {
      return await AKTIONEN[name]({ db, a, tablet, heute, messen });
    } catch (e) {
      if (e instanceof Ablehnung) return { ok: false, fehler: e.message };
      throw e;
    }
  }
}

/** Für das Google-Mail-Skript: eigener Schlüssel statt Tablet. Was darin steht, bestimmt allein die Datenbank – ohne Personendaten. */
async function mailListe(db: Db, a: Anfrage): Promise<Antwort> {
  const [von, bis] = [text(a.von), text(a.bis)];
  const tag = (d: string) => /^20\d\d-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  if (!tag(von) || !tag(bis) || bis < von || Date.parse(bis) - Date.parse(von) > 14 * 864e5) return { ok: false, fehler: 'Ungültiger Zeitraum.' };
  const [z] = await db.abfrage('select bereich.mail_bestellungen($1::text, $2::date, $3::date) as liste', [text(a.schluessel, 200), von, bis]);
  if (!z?.liste) return { ok: false, code: 'schluessel', fehler: 'Der Mail-Schlüssel gilt nicht (mehr). Bitte einen neuen Mail-Link eintragen.' };
  return { ok: true, bestellungen: z.liste };
}

async function tabletPruefen(db: Db, schluessel: unknown): Promise<Tablet | null> {
  const s = text(schluessel);
  if (s.length < 16 || s.length > 200) return null;
  const [t] = await db.abfrage(
    `select id, name, coalesce(zuletzt_gesehen < now() - interval '10 minutes', true) as merken
     from bereich.tablets where schluessel_hash = $1 and aktiv`, [await sha256(s)]);
  if (!t) return null;
  if (t.merken) await db.abfrage('update bereich.tablets set zuletzt_gesehen = now() where id = $1', [t.id]);
  return { id: Number(t.id), name: t.name };
}

async function konfigLaden(db: Db, heute: string): Promise<Konfig> {
  const [mitarbeiter, maerkte, fahrzeuge, sondertermine, einstellungen] = await Promise.all([
    db.abfrage('select name from bereich.mitarbeiter where aktiv order by reihenfolge, name'),
    db.abfrage('select name, tage, fahrzeug from bereich.maerkte where aktiv order by reihenfolge, name'),
    db.abfrage('select name from bereich.fahrzeuge order by name'),
    db.abfrage(`select markt, faellt_aus_am::text as ausfall, findet_statt_am::text as zusatz, fahrzeug from bereich.sondertermine
      where faellt_aus_am >= $1::date or findet_statt_am >= $1::date order by id`, [heute]),
    db.abfrage('select paketnummern, paketnummern_nur_mit_pin from bereich.einstellungen'),
  ]);
  return konfigBauen({ mitarbeiter, maerkte, fahrzeuge, sondertermine, einstellungen: einstellungen[0] } as Rohdaten, heute);
}

const zeitText = (z: unknown) => (z ? new Date(z as string).toISOString() : '');

function alsBestellung(z: Zeile) {
  return {
    id: z.id, datum: z.datum, markt: z.markt, kunde: z.kunde, bestellung: z.bestellung, kontakt: z.kontakt,
    kommentar: z.kommentar, status: z.status, erfasstVon: z.erfasst_von, erfasstAm: zeitText(z.erfasst_am),
    erfasstUeber: z.erfasst_ueber, geaendertVon: z.geaendert_von, geaendertAm: zeitText(z.geaendert_am),
    abgeholtAm: zeitText(z.abgeholt_am), storniertVon: z.storniert_von, storniertAm: zeitText(z.storniert_am),
    paket: z.paket ?? '', paketVon: z.paket_von, dauer: z.dauer, folge: z.folge, sonder: z.sonder,
  };
}

/** Bestellung lesen und bis zum Ende der Transaktion festhalten (zwei Tablets gleichzeitig). */
async function holen(tx: Db, id: unknown): Promise<Zeile> {
  const [z] = await tx.abfrage(`select ${SPALTEN} from bereich.bestellungen where id = $1 for update`, [text(id)]);
  if (!z) throw new Ablehnung(NICHT_GEFUNDEN);
  return z;
}

async function setzen(tx: Db, id: string, felder: Zeile): Promise<Zeile> {
  const namen = Object.keys(felder); // feste Spaltennamen aus diesem Modul, nie aus der Anfrage
  const [z] = await tx.abfrage(
    `update bereich.bestellungen set ${namen.map((n, i) => `${n} = $${i + 2}`).join(', ')} where id = $1 returning ${SPALTEN}`,
    [id, ...namen.map((n) => felder[n])]);
  return z;
}

/** Bestellung in Kurzform ohne Personenbezug. */
const kurz = (z: { markt: string; datum: string; sonder: boolean }) =>
  (z.sonder ? 'Sonderabholung' : z.markt) + ' – ' + datumDeutsch(z.datum);

async function protokoll(tx: Db, k: Kontext, id: string, aktion: string, mitarbeiter: string, details: string) {
  await tx.abfrage(
    'insert into bereich.protokoll (bestell_id, aktion, mitarbeiter, details, geraet, tablet) values ($1, $2, $3, $4, $5, $6)',
    [id, aktion, mitarbeiter, details, text(k.a.geraet, 60), k.tablet.name]);
}

async function laden({ db, a, tablet, heute, messen }: Kontext): Promise<Antwort> {
  const [konfig, zeilen] = await Promise.all([
    konfigLaden(db, heute),
    db.abfrage(`select ${SPALTEN} from bereich.bestellungen where datum >= $1::date order by nr`, [heute]),
  ]);
  messen('lesen');
  const bestellungen = zeilen.map(alsBestellung);
  const stand = await sha256(JSON.stringify([konfig, bestellungen]));
  const antwort = { ok: true, stand, tablet: { name: tablet.name } };
  if (a.stand && a.stand === stand) return { ...antwort, unveraendert: true };
  return { ...antwort, konfig, bestellungen };
}

/** Bestätigter Tag außerhalb der Markttage → als Sondertermin eintragen, damit ihn alle Tablets anbieten. */
async function sonderterminEintragen(tx: Db, k: Kontext, p: Felder, konfig: Konfig) {
  if (!p.abweichend) return {};
  const fahrzeug = konfig.fahrzeuge.includes(text(k.a.fahrzeug)) ? text(k.a.fahrzeug) : null;
  await tx.abfrage('insert into bereich.sondertermine (markt, findet_statt_am, fahrzeug, notiz) values ($1, $2::date, $3, $4)',
    [p.markt, p.datum, fahrzeug, `vom Tablet „${k.tablet.name}" eingetragen (${p.mitarbeiter}, ${datumDeutsch(k.heute)})`]);
  return { konfig: await konfigLaden(tx, k.heute), sondertermin: true };
}

async function neu(k: Kontext): Promise<Antwort> {
  const { db, a, tablet, heute, messen } = k;
  const id = text(a.id);
  if (!/^B-[A-Z0-9]{8}$/.test(id)) throw new Ablehnung('Ungültige Bestell-Nummer – bitte die App neu laden.');
  const konfig = await konfigLaden(db, heute);
  const p = felderPruefen(a, konfig, heute);
  messen('konfig');
  const antwort = await db.transaktion(async (tx) => {
    const [z] = await tx.abfrage(
      `insert into bereich.bestellungen (id, datum, markt, kunde, bestellung, kontakt, kommentar, erfasst_von, erfasst_ueber, sonder, geraet)
       values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11) on conflict (id) do nothing returning ${SPALTEN}`,
      [id, p.datum, p.markt, p.kunde, p.bestellung, p.kontakt, p.kommentar, p.mitarbeiter, tablet.name, p.sonder, text(a.geraet, 60)]);
    // Schon angekommen (App hat nach Zeitüberschreitung erneut gesendet) → nichts doppelt anlegen.
    if (!z) return { ok: true, bestellung: alsBestellung(await holen(tx, id)) };
    await protokoll(tx, k, id, 'Erstellt', p.mitarbeiter, kurz(p) + (p.abweichend ? ' – abweichender Markttag' : ''));
    return { ok: true, bestellung: alsBestellung(z), ...await sonderterminEintragen(tx, k, p, konfig) };
  });
  messen('schreiben');
  return antwort;
}

async function aendern(k: Kontext): Promise<Antwort> {
  const { db, a, heute, messen } = k;
  const konfig = await konfigLaden(db, heute);
  const p = felderPruefen(a, konfig, heute);
  messen('konfig');
  const antwort = await db.transaktion(async (tx) => {
    const alt = await holen(tx, a.id);
    if (alt.status === 'storniert') throw new Ablehnung('Diese Bestellung ist storniert und kann nicht mehr geändert werden.');
    const z = await setzen(tx, alt.id, {
      markt: p.markt, datum: p.datum, kunde: p.kunde, bestellung: p.bestellung, kontakt: p.kontakt, kommentar: p.kommentar,
      sonder: p.sonder, geaendert_am: new Date(), geaendert_von: p.mitarbeiter,
    });
    await protokoll(tx, k, alt.id, 'Bearbeitet', p.mitarbeiter,
      'vorher: ' + kurz(alt as Felder) + ' | jetzt: ' + kurz(p) + (p.abweichend ? ' – abweichender Markttag' : ''));
    return { ok: true, bestellung: alsBestellung(z), ...await sonderterminEintragen(tx, k, p, konfig) };
  });
  messen('schreiben');
  return antwort;
}

async function stornieren(k: Kontext): Promise<Antwort> {
  const { db, a, heute, messen } = k;
  const mitarbeiter = text(a.mitarbeiter);
  if (!(await konfigLaden(db, heute)).mitarbeiter.includes(mitarbeiter)) throw new Ablehnung('Bitte antippen, wer storniert.');
  messen('konfig');
  const bestellung = await db.transaktion(async (tx) => {
    const alt = await holen(tx, a.id);
    if (alt.status === 'storniert') return alt;
    const jetzt = new Date();
    const z = await setzen(tx, alt.id, {
      status: 'storniert', geaendert_am: jetzt, geaendert_von: mitarbeiter, storniert_am: jetzt, storniert_von: mitarbeiter,
    });
    await protokoll(tx, k, alt.id, 'Storniert', mitarbeiter, kurz(alt as Felder));
    return z;
  });
  messen('schreiben');
  return { ok: true, bestellung: alsBestellung(bestellung) };
}

/** Abgeholt / wieder offen / Storno aufheben – kommt ohne Mitarbeiter, das Tablet steht im Protokoll. */
async function statusSetzen(k: Kontext): Promise<Antwort> {
  const { db, a, tablet, messen } = k;
  const status = String(a.status ?? '');
  if (status !== 'abgeholt' && status !== 'offen') throw new Ablehnung('Unbekannter Status: ' + status.slice(0, 40));
  const bestellung = await db.transaktion(async (tx) => {
    const alt = await holen(tx, a.id);
    if (alt.status === 'storniert' && status === 'abgeholt') {
      throw new Ablehnung('Die Bestellung von ' + alt.kunde + ' wurde inzwischen storniert.');
    }
    if (alt.status === status) return alt;
    let aktion: string, felder: Zeile;
    if (status === 'abgeholt') {
      aktion = 'Abgeholt';
      felder = { abgeholt_am: zeitpunktAusApp(a.zeit), abgeholt_ueber: tablet.name };
    } else if (alt.status === 'storniert') {
      aktion = 'Storno aufgehoben';
      felder = { storniert_am: null, storniert_von: '' };
    } else {
      aktion = 'Abholung rückgängig';
      felder = { abgeholt_am: null, abgeholt_ueber: '' };
    }
    const z = await setzen(tx, alt.id, { status, ...felder });
    await protokoll(tx, k, alt.id, aktion, '', kurz(alt as Felder));
    return z;
  });
  messen('schreiben');
  return { ok: true, bestellung: alsBestellung(bestellung) };
}

/** Paketnummer setzen oder entfernen (leer). Gleiche Nummer am selben Tag → nur Hinweis `doppelt`. */
async function paketSetzen(k: Kontext): Promise<Antwort> {
  const { db, a, heute, messen } = k;
  const konfig = await konfigLaden(db, heute);
  if (!konfig.paketnummern) throw new Ablehnung('Paketnummern sind gerade ausgeschaltet (Supabase, Tabelle „einstellungen").');
  const roh = text(a.paket);
  const nr = roh === '' ? null : Number(roh);
  if (nr !== null && !(Number.isInteger(nr) && nr >= 1 && nr <= PAKET_MAX)) {
    throw new Ablehnung(`Paketnummer bitte als Zahl von 1 bis ${PAKET_MAX}.`);
  }
  const mitarbeiter = text(a.mitarbeiter);
  if (!konfig.mitarbeiter.includes(mitarbeiter)) throw new Ablehnung('Bitte antippen, wer die Paketnummer einträgt.');
  messen('konfig');
  const antwort = await db.transaktion(async (tx) => {
    const alt = await holen(tx, a.id);
    let z = alt;
    if (alt.paket !== nr) {
      z = await setzen(tx, alt.id, { paket: nr, paket_von: nr === null ? '' : mitarbeiter });
      await protokoll(tx, k, alt.id, nr === null ? 'Paketnummer entfernt' : 'Paketnummer ' + nr, mitarbeiter,
        kurz(alt as Felder) + (alt.paket !== null ? ` (vorher ${alt.paket})` : ''));
    }
    const doppelt = nr === null ? [] : await tx.abfrage(
      `select kunde, markt from bereich.bestellungen
       where id <> $1 and datum = $2::date and paket = $3 and status <> 'storniert' order by nr`, [alt.id, alt.datum, nr]);
    return { ok: true, bestellung: alsBestellung(z), ...(doppelt.length ? { doppelt } : {}) };
  });
  messen('schreiben');
  return antwort;
}

const PIN_PAUSE = 'Zu viele falsche PINs. Bitte in 15 Minuten noch einmal versuchen.';
const PIN_FEHLT = 'In Supabase ist noch keine Admin-PIN hinterlegt.';

/** Läuft bewusst außerhalb einer Transaktion: Der Fehlversuch muss auch bei einer Ablehnung gezählt bleiben. */
async function pinErgebnis({ db, a, tablet }: Kontext): Promise<string> {
  const [z] = await db.abfrage('select bereich.pin_pruefen($1::bigint, $2::text) as ergebnis', [tablet.id, text(a.pin, 20)]);
  return z.ergebnis;
}

async function pinPruefen(k: Kontext): Promise<Antwort> {
  const e = await pinErgebnis(k);
  k.messen('konfig');
  if (e === 'gesperrt') return { ok: true, richtig: false, hinweis: PIN_PAUSE };
  if (e === 'fehlt') return { ok: true, richtig: false, hinweis: PIN_FEHLT };
  return { ok: true, richtig: e === 'richtig' };
}

/** Dauerbestellung einrichten (an: true) oder beenden – beenden wirkt auch auf schon angelegte Folgebestellungen. */
async function dauerSetzen(k: Kontext): Promise<Antwort> {
  const { db, a, messen } = k;
  const e = await pinErgebnis(k);
  if (e === 'gesperrt') throw new Ablehnung(PIN_PAUSE);
  if (e === 'fehlt') throw new Ablehnung(PIN_FEHLT);
  if (e !== 'richtig') throw new Ablehnung('Falsche Admin-PIN – Dauerbestellung nicht geändert.');
  messen('konfig');
  const an = a.an === true;
  const antwort = await db.transaktion(async (tx) => {
    const alt = await holen(tx, a.id);
    if (an && alt.sonder) throw new Ablehnung('Eine Sonderabholung kann keine Dauerbestellung sein.');
    const z = await setzen(tx, alt.id, { dauer: an });
    const weitere = [];
    let folge = an ? '' : alt.folge;
    for (let i = 0; folge && i < 10; i++) {
      const [f] = await tx.abfrage(`select ${SPALTEN} from bereich.bestellungen where id = $1 for update`, [folge]);
      if (!f) break;
      if (f.dauer) weitere.push(alsBestellung(await setzen(tx, f.id, { dauer: false })));
      folge = f.folge;
    }
    await protokoll(tx, k, alt.id, an ? 'Dauerbestellung eingerichtet' : 'Dauerbestellung beendet', 'Admin-PIN', kurz(alt as Felder));
    return { ok: true, bestellung: alsBestellung(z), ...(weitere.length ? { weitere } : {}) };
  });
  messen('schreiben');
  return antwort;
}
