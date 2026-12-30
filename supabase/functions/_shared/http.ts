// HTTP-Hülle: nimmt die Anfragen der App an (POST, text/plain) und antwortet mit JSON.
// Zugang regelt allein der Tablet-Schlüssel in der Anfrage – deshalb darf jede Webseite fragen (CORS „*").

import { type Anfrage, bearbeiten, type Db } from './aktionen.ts';

const KOPF = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};
const MAX_BYTES = 20000;

const json = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: KOPF });

export async function antworten(db: Db, req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: KOPF });
  if (req.method !== 'POST') return json({ ok: true, info: 'Seefisch Bestell-App: Die Schnittstelle läuft.' });
  let anfrage: unknown;
  try {
    const roh = await req.text();
    if (roh.length > MAX_BYTES) return json({ ok: false, fehler: 'Die Anfrage ist zu groß.' });
    anfrage = JSON.parse(roh);
  } catch {
    return json({ ok: false, fehler: 'Die Anfrage ist nicht lesbar.' });
  }
  if (typeof anfrage !== 'object' || anfrage === null || Array.isArray(anfrage)) {
    return json({ ok: false, fehler: 'Die Anfrage ist nicht lesbar.' });
  }
  try {
    return json(await bearbeiten(db, anfrage as Anfrage));
  } catch (e) {
    // Unerwartet (z. B. Datenbank kurz weg): 503 → die App behält wartende Änderungen und versucht es erneut.
    // Nur Fehlerart und Code ins Protokoll – die Meldung könnte Eingaben (Kundendaten) enthalten.
    console.error('Unerwarteter Fehler', (e as Error)?.name, (e as { code?: string })?.code ?? '');
    return json({ ok: false, fehler: 'Fehler auf dem Server. Bitte gleich noch einmal versuchen.' }, 503);
  }
}
