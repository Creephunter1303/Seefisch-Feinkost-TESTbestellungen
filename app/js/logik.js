// Fachlogik ohne Oberfläche: Ansichten (Fahrzeug / Markt / Alle), Markttage, Sortierung.
//
// Eine "Ansicht" ist { typ: 'fahrzeug', wert: 'Wagen 2' } | { typ: 'markt', wert: 'Uetze' } | { typ: 'alle' }.

import { heuteIso, plusTage, wochentag, tagMonat, TAGE_KURZ } from './datum.js';

/** Reservefahrzeuge (z. B. Anhänger) erscheinen in der Auswahl ab 14 Tagen vor ihrem ersten Sondertermin bis einschließlich zum letzten. */
export const RESERVE_VORLAUF_TAGE = 14;

/** Gerade sichtbare Reservefahrzeuge: [{ name, tage }] (konfig.reserve kommt vom Backend, nur Tage ab heute). */
export function reserveSichtbar(konfig, heute = heuteIso()) {
  const bis = plusTage(heute, RESERVE_VORLAUF_TAGE);
  return (konfig && konfig.reserve || []).filter((r) => (r.tage || []).some((t) => t >= heute && t <= bis));
}

/**
 * Sonderabholung (ab 0.9.5): Bestellung mit freiem Ort (z. B. „Halle") und freiem Datum, `b.sonder === true`.
 * Sie gehört zu keinem Fahrzeug; in der Auswahl erscheint die Kachel „Sonderabholung" wie ein Reservefahrzeug.
 */
export const SONDER_FAHRZEUG = 'Sonderabholung';

/** Tage der Sonderabholungen (nicht storniert) in den nächsten 14 Tagen, sortiert. */
export function sonderTage(bestellungen, heute = heuteIso()) {
  const bis = plusTage(heute, RESERVE_VORLAUF_TAGE);
  const tage = (bestellungen || [])
    .filter((b) => b.sonder && b.status !== 'storniert' && b.datum >= heute && b.datum <= bis)
    .map((b) => b.datum);
  return [...new Set(tage)].sort();
}

/** „nur 28.12., 29.12." – wie bei Reservefahrzeugen. */
export function sonderText(bestellungen, heute = heuteIso()) {
  const tage = sonderTage(bestellungen, heute);
  if (!tage.length) return '';
  if (tage.length <= 3) return 'nur ' + tage.map(tagMonat).join(', ');
  return 'nur ' + tagMonat(tage[0]) + ' – ' + tagMonat(tage[tage.length - 1]);
}

/** Fahrzeuge für die Auswahl oben: feste + gerade gebrauchte Reservefahrzeuge + „Sonderabholung", wenn eine ansteht. */
export function fahrzeugeZurAuswahl(konfig, heute = heuteIso(), bestellungen = []) {
  const liste = konfig.fahrzeuge.concat(reserveSichtbar(konfig, heute).map((r) => r.name).filter((n) => !konfig.fahrzeuge.includes(n)));
  if (sonderTage(bestellungen, heute).length && !liste.includes(SONDER_FAHRZEUG)) liste.push(SONDER_FAHRZEUG);
  return liste;
}

export function istSonderAnsicht(a) {
  return !!a && a.typ === 'fahrzeug' && a.wert === SONDER_FAHRZEUG;
}

/** „nur 19.12., 22.12., 23.12." (bis 3 Tage einzeln), sonst „nur 19.12. – 30.12." (Tage ab heute) */
export function reserveText(konfig, name, heute = heuteIso()) {
  const r = (konfig.reserve || []).find((x) => x.name === name);
  const tage = r ? r.tage.filter((t) => t >= heute) : [];
  if (!tage.length) return '';
  if (tage.length <= 3) return 'nur ' + tage.map(tagMonat).join(', ');
  return 'nur ' + tagMonat(tage[0]) + ' – ' + tagMonat(tage[tage.length - 1]);
}

export function ansichtGleich(a, b) {
  return !!a && !!b && a.typ === b.typ && (a.wert || '') === (b.wert || '');
}

export function ansichtName(a) {
  if (!a) return '';
  return a.typ === 'alle' ? 'Alle Märkte' : a.wert;
}

/** "für Wagen 2" / "für alle Märkte" */
export function ansichtFuer(a) {
  return a && a.typ === 'alle' ? 'für alle Märkte' : 'für ' + ansichtName(a);
}

export function ansichtSymbol(a) {
  if (!a) return '';
  if (a.typ === 'alle') return '🗺️';
  if (a.typ === 'markt') return '📍';
  return '🚚';
}

export function marktFinden(konfig, name) {
  return konfig.maerkte.find((m) => m.name === name) || null;
}

export function marktnamenDerAnsicht(konfig, a) {
  if (!a || a.typ === 'alle') return konfig.maerkte.map((m) => m.name);
  if (a.typ === 'fahrzeug') return konfig.maerkte.filter((m) => m.fahrzeug === a.wert).map((m) => m.name);
  return konfig.maerkte.some((m) => m.name === a.wert) ? [a.wert] : [];
}

/**
 * Findet der Markt an diesem Tag statt? Normal entscheidet der Wochentag; das Blatt „Sondertermine"
 * liefert Ausnahmen: `ausfall` (fällt aus) und `zusatz` (findet zusätzlich statt) als Tage JJJJ-MM-TT.
 */
export function findetStatt(markt, tag) {
  if ((markt.zusatz || []).includes(tag)) return true;
  return markt.tage.includes(wochentag(tag)) && !(markt.ausfall || []).includes(tag);
}

/** Termin, der nur wegen eines Eintrags im Blatt „Sondertermine" stattfindet. */
export function istSondertermin(markt, tag) {
  return (markt.zusatz || []).includes(tag) && !markt.tage.includes(wochentag(tag));
}

/** Bestellung an einem Tag, an dem ihr Markt nicht stattfindet (von Hand so eingetragen oder Markt fällt aus). */
export function istAbweichend(konfig, b) {
  if (b.sonder) return false;
  const m = marktFinden(konfig, b.markt);
  return !!m && !!b.datum && !findetStatt(m, b.datum);
}

/** Regulärer Markttag, der laut Blatt „Sondertermine" ausfällt (und nicht doch als Zusatztermin eingetragen ist). */
export function faelltAus(markt, tag) {
  return markt.tage.includes(wochentag(tag)) && (markt.ausfall || []).includes(tag) && !(markt.zusatz || []).includes(tag);
}

/** Fahrzeug des Markts an diesem Tag: an einem Sondertermin kann ein anderes fahren als üblich. */
export function fahrzeugAm(markt, tag) {
  return (tag && markt.fahrzeugAm && markt.fahrzeugAm[tag]) || markt.fahrzeug;
}

/** Gehört der Markt an diesem Tag zur Ansicht? (Fahrzeug-Ansicht: je nach Tag, siehe fahrzeugAm) */
function inAnsicht(markt, a, tag) {
  if (!a || a.typ === 'alle') return true;
  if (a.typ === 'fahrzeug') return fahrzeugAm(markt, tag) === a.wert;
  return markt.name === a.wert;
}

/** Märkte der Ansicht, die an diesem Tag stattfinden. */
export function maerkteAmTag(konfig, a, tag) {
  return konfig.maerkte.filter((m) => inAnsicht(m, a, tag) && findetStatt(m, tag));
}

/** Alle Markttage eines Markts zwischen zwei Tagen (jeweils einschließlich). */
export function termine(markt, von, bis) {
  const liste = [];
  for (let t = von; t <= bis; t = plusTage(t, 1)) {
    if (findetStatt(markt, t)) liste.push(t);
  }
  return liste;
}

/** Erster Tag ab `ab`, an dem ein Markt der Ansicht stattfindet. */
export function naechsterMarkttag(konfig, a, ab, bis) {
  for (let t = ab; t <= bis; t = plusTage(t, 1)) {
    if (maerkteAmTag(konfig, a, t).length) return t;
  }
  return null;
}

/** Letzter Tag vor `vor` (aber nicht vor `min`), an dem ein Markt der Ansicht stattfindet. */
export function vorherigerMarkttag(konfig, a, vor, min) {
  for (let t = plusTage(vor, -1); t >= min; t = plusTage(t, -1)) {
    if (maerkteAmTag(konfig, a, t).length) return t;
  }
  return null;
}

/** Markt-Vorbelegung für eine neue Bestellung: der heutige bzw. nächste Markt der Ansicht. */
export function vorbelegterMarkt(konfig, a) {
  if (!a || a.typ === 'alle') return null;
  const h = heuteIso();
  for (let i = 0; i < 7; i++) {
    const m = maerkteAmTag(konfig, a, plusTage(h, i));
    if (m.length) return m[0].name;
  }
  return null;
}

/** "Mi" oder "Mi, Sa" (Montag zuerst). */
export function tageText(markt) {
  return [1, 2, 3, 4, 5, 6, 0].filter((t) => markt.tage.includes(t)).map((t) => TAGE_KURZ[t]).join(', ');
}

/** Märkte nach Fahrzeug gruppiert, in der Reihenfolge der Fahrzeuge: [[fahrzeug, [märkte]], …] */
export function maerkteNachFahrzeug(konfig, maerkte = konfig.maerkte) {
  const ohne = 'Ohne Fahrzeug';
  const namen = konfig.fahrzeuge.concat(maerkte.some((m) => !konfig.fahrzeuge.includes(m.fahrzeug)) ? [ohne] : []);
  return namen
    .map((f) => [f, maerkte.filter((m) => (konfig.fahrzeuge.includes(m.fahrzeug) ? m.fahrzeug : ohne) === f)])
    .filter(([, liste]) => liste.length);
}

/** Gibt es irgendeinen Markt am Sonntag? Sonst zeigen Woche und Kalender nur Mo–Sa. */
export function mitSonntag(konfig) {
  return konfig.maerkte.some((m) => m.tage.includes(0));
}

export function fuerAnsicht(liste, konfig, a) {
  if (!a || a.typ === 'alle') return liste;
  return liste.filter((b) => {
    // Sonderabholungen gehören nur in „Alle Märkte" und in die Ansicht „Sonderabholung" – nie zu einem Markt oder Wagen.
    if (b.sonder) return istSonderAnsicht(a);
    if (istSonderAnsicht(a)) return false;
    const m = marktFinden(konfig, b.markt);
    return !!m && inAnsicht(m, a, b.datum);
  });
}

export function istErledigt(b) {
  return b.status === 'abgeholt' || b.status === 'storniert';
}

/** Nach Tag, dann Markt (Reihenfolge wie in der Tabelle), dann Kunde. */
export function sortieren(liste, konfig) {
  const reihenfolge = new Map(konfig.maerkte.map((m, i) => [m.name, i]));
  const rang = (b) => (reihenfolge.has(b.markt) ? reihenfolge.get(b.markt) : 999);
  return [...liste].sort((x, y) =>
    (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : 0) ||
    rang(x) - rang(y) ||
    (x.sonder || y.sonder ? String(x.markt).localeCompare(String(y.markt), 'de') : 0) ||
    x.kunde.localeCompare(y.kunde, 'de'));
}

export function suchen(liste, text, { paket = false } = {}) {
  const t = text.trim().toLowerCase();
  if (!t) return liste;
  // Paketnummer nur genau (Suche „12" findet Paket 12, nicht 112) – Text wie gehabt.
  const nr = paket && /^(paket\s*)?\d{1,3}$/.test(t) ? Number(t.replace(/\D/g, '')) : null;
  return liste.filter((b) => (nr !== null && b.paket === nr) ||
    [b.kunde, b.bestellung, b.kontakt, b.kommentar, b.markt].join(' ').toLowerCase().includes(t));
}
