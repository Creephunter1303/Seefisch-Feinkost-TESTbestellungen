// Startet die Schnittstelle für einen Bereich. Beide Functions (live und test) benutzen genau diesen Code.
// Jede meldet sich mit einem eigenen Datenbank-Zugang an, der nur seinen Bereich darf (Rechte: Migration „bereiche").
// Die Passwörter liegen nur als Function-Secret bei Supabase.

import postgres from 'npm:postgres@3.4.7';
import { type Bereich, type Db, imBereich } from './aktionen.ts';
import { antworten } from './http.ts';

export function starten(bereich: Bereich) {
  const adresse = new URL(Deno.env.get('SUPABASE_DB_URL')!);
  const zusatz = decodeURIComponent(adresse.username).split('.')[1]; // beim Verbindungs-Verteiler: postgres.<Projekt>
  adresse.username = 'bestellungen_' + bereich + (zusatz ? '.' + zusatz : '');
  adresse.password = Deno.env.get('DB_PASSWORT_' + bereich.toUpperCase()) ?? '';
  const sql = postgres(adresse.href, { max: 3, idle_timeout: 20, connect_timeout: 10, prepare: false });

  // deno-lint-ignore no-explicit-any
  const alsDb = (s: any): Db => ({
    abfrage: async (text, werte = []) => [...await s.unsafe(imBereich(text, bereich), werte)],
    transaktion: (tun) => s.begin((tx: unknown) => tun(alsDb(tx))),
  });
  const db = alsDb(sql);
  Deno.serve((req) => antworten(db, req));
}
