// Messwerte: Wie lange hat das Tablet auf Google gewartet? Je Anfrage die Gesamtzeit am Tablet und –
// falls das Backend sie mitschickt – die Zeiten der einzelnen Schritte im Skript.
// Liegt nur auf diesem Tablet (Einstellungen → Geschwindigkeit).

import { lesen, schreiben, loeschen } from './speicher.js';

const SCHLUESSEL = 'messungen';
const MAX = 60;

export function messungMerken(m) {
  const liste = lesen(SCHLUESSEL, []);
  liste.push({ ...m, wann: new Date().toISOString() });
  schreiben(SCHLUESSEL, liste.slice(-MAX));
}

export function messungen() {
  return lesen(SCHLUESSEL, []);
}

export function messungenLoeschen() {
  loeschen(SCHLUESSEL);
}
