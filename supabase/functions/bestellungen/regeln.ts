// Regeln der Bestell-App ohne Datenbank: Konfiguration zusammenbauen, Eingaben prüfen.
// Gleiche Regeln und Texte wie backend/Code.gs (felderPruefen_, sonderEintragen_, …).
// Tage sind überall Text „JJJJ-MM-TT" – so spielt die Zeitzone des Servers (UTC) keine Rolle.

export const MAX_VORLAUF_TAGE = 70;
export const PAKET_MAX = 999;
const SONDER_ORT_MAX = 60;
const MAX_LAENGE = { kunde: 100, bestellung: 1000, kontakt: 100, kommentar: 500 } as const;
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export interface Markt {
  name: string; tage: number[]; fahrzeug: string;
  ausfall: string[]; zusatz: string[]; fahrzeugAm: Record<string, string>;
}
export interface Konfig {
  mitarbeiter: string[]; maerkte: Markt[]; fahrzeuge: string[]; reserve: { name: string; tage: string[] }[];
  paketnummern: boolean; paketPin: boolean;
}
export interface Rohdaten {
  mitarbeiter: { name: string }[];
  maerkte: { name: string; tage: string; fahrzeug: string | null }[];
  fahrzeuge: { name: string }[];
  sondertermine: { markt: string; ausfall: string | null; zusatz: string | null; fahrzeug: string | null }[];
  einstellungen: { paketnummern: boolean; paketnummern_nur_mit_pin: boolean };
}

/** Fehler, den die App dem Mitarbeiter anzeigt. */
export class Ablehnung extends Error {}

/** Bereinigter Text (Zeilenumbrüche innen bleiben). Das Null-Zeichen kann Postgres nicht speichern. */
export function text(wert: unknown, max?: number): string {
  const t = String(wert ?? '').replaceAll('\0', '').trim();
  return max ? t.slice(0, max) : t;
}

export function heuteInDeutschland(jetzt = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' }).format(jetzt);
}

export function plusTage(tag: string, n: number): string {
  const d = new Date(tag + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function wochentag(tag: string): number {
  return new Date(tag + 'T00:00:00Z').getUTCDay();
}

export function datumDeutsch(tag: string): string {
  return tag.split('-').reverse().join('.');
}

function istEchtesDatum(tag: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) return false;
  const d = new Date(tag + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === tag;
}

/** Findet der Markt an diesem Tag statt? Zusatztermin schlägt Ausfall, sonst gilt der Wochentag. */
export function findetStatt(m: Markt, tag: string): boolean {
  if (m.zusatz.includes(tag)) return true;
  return m.tage.includes(wochentag(tag)) && !m.ausfall.includes(tag);
}

export function konfigBauen(roh: Rohdaten, heute: string): Konfig {
  if (!roh.mitarbeiter.length || !roh.maerkte.length) {
    throw new Ablehnung('Konfiguration unvollständig: Bitte in Supabase Mitarbeiter und Märkte eintragen.');
  }
  const maerkte: Markt[] = roh.maerkte.map((m) => ({
    name: m.name,
    tage: m.tage.split(',').map((t) => WOCHENTAGE.indexOf(t.trim())).filter((t) => t >= 0),
    fahrzeug: m.fahrzeug ?? '',
    ausfall: [], zusatz: [], fahrzeugAm: {},
  }));
  for (const s of roh.sondertermine) {
    const m = maerkte.find((x) => x.name === s.markt);
    if (!m) continue;
    if (s.ausfall && s.ausfall >= heute && !m.ausfall.includes(s.ausfall)) m.ausfall.push(s.ausfall);
    if (s.zusatz && s.zusatz >= heute) {
      if (!m.zusatz.includes(s.zusatz)) m.zusatz.push(s.zusatz);
      if (s.fahrzeug && s.fahrzeug !== m.fahrzeug) m.fahrzeugAm[s.zusatz] = s.fahrzeug;
    }
  }
  maerkte.forEach((m) => { m.ausfall.sort(); m.zusatz.sort(); });

  const fahrzeuge = [...new Set(maerkte.map((m) => m.fahrzeug).filter(Boolean))];
  // Fahrzeug ohne Markt = Reservefahrzeug: nur mit den Tagen, an denen es laut Sondertermin fährt.
  const reserve = roh.fahrzeuge.map((f) => f.name).filter((f) => !fahrzeuge.includes(f)).map((name) => ({
    name,
    tage: [...new Set(maerkte.flatMap((m) => Object.keys(m.fahrzeugAm).filter((t) => m.fahrzeugAm[t] === name)))].sort(),
  })).filter((r) => r.tage.length);

  return {
    mitarbeiter: roh.mitarbeiter.map((x) => x.name), maerkte, fahrzeuge, reserve,
    paketnummern: roh.einstellungen.paketnummern, paketPin: roh.einstellungen.paketnummern_nur_mit_pin,
  };
}

export interface Felder {
  mitarbeiter: string; markt: string; datum: string; kunde: string; bestellung: string;
  kontakt: string; kommentar: string; abweichend: boolean; sonder: boolean;
}

export function felderPruefen(f: Record<string, unknown>, konfig: Konfig, heute: string): Felder {
  const mitarbeiter = text(f.mitarbeiter);
  const markt = text(f.markt);
  const datum = text(f.datum);
  const werte = { kunde: text(f.kunde), bestellung: text(f.bestellung), kontakt: text(f.kontakt), kommentar: text(f.kommentar) };
  const sonder = f.sonder === true;

  if (!mitarbeiter || !markt || !datum || !werte.kunde || !werte.bestellung) {
    throw new Ablehnung(`Bitte alle Pflichtangaben ausfüllen (${sonder ? 'Ort' : 'Markt'}, Abholtag, Kunde, Bestellung, Mitarbeiter).`);
  }
  if (!konfig.mitarbeiter.includes(mitarbeiter)) throw new Ablehnung('Unbekannter Mitarbeiter: ' + mitarbeiter);
  const m = konfig.maerkte.find((x) => x.name === markt);
  if (sonder) {
    if (m) throw new Ablehnung(`„${markt}" ist ein Markt. Für eine Sonderabholung bitte einen anderen Ort eintragen (z. B. „Halle").`);
    if (markt.length > SONDER_ORT_MAX) throw new Ablehnung(`Der Ort ist zu lang (höchstens ${SONDER_ORT_MAX} Zeichen).`);
  } else if (!m) {
    throw new Ablehnung('Unbekannter Markt: ' + markt);
  }

  if (!istEchtesDatum(datum)) throw new Ablehnung('Ungültiges Datum.');
  // Kein Markttag: nur mit ausdrücklicher Bestätigung aus der App.
  const abweichend = !sonder && !findetStatt(m!, datum);
  if (abweichend && f.abweichend !== true) {
    throw new Ablehnung(`Das Datum passt nicht zu den Markttagen von „${markt}". Findet der Markt ausnahmsweise an dem Tag statt, im Formular „Abweichendes Datum eintragen" nutzen.`);
  }
  if (datum < heute) throw new Ablehnung('Das Datum liegt in der Vergangenheit.');
  if (datum > plusTage(heute, MAX_VORLAUF_TAGE)) throw new Ablehnung('Das Datum liegt zu weit in der Zukunft (höchstens 2 Monate).');

  for (const k of Object.keys(MAX_LAENGE) as (keyof typeof MAX_LAENGE)[]) {
    if (werte[k].length > MAX_LAENGE[k]) throw new Ablehnung(`„${k}" ist zu lang (höchstens ${MAX_LAENGE[k]} Zeichen).`);
  }
  return { mitarbeiter, markt, datum, ...werte, abweichend, sonder };
}

/** Zeitpunkt des Tipps auf dem Tablet übernehmen, wenn plausibel (z. B. nach Funkloch), sonst jetzt. */
export function zeitpunktAusApp(wert: unknown, jetzt = new Date()): Date {
  const d = new Date(String(wert ?? ''));
  if (isNaN(d.getTime()) || d.getTime() > jetzt.getTime() + 5 * 60000 || jetzt.getTime() - d.getTime() > 7 * 86400000) return jetzt;
  return d;
}

export async function sha256(t: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
