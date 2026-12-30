// Supabase Edge Function „bestellungen": Schnittstelle der Bestell-App (statt Google Apps Script).
// Die Datenbank-Adresse stellt Supabase selbst bereit, hier steht kein Geheimnis.

import postgres from 'postgres';
import type { Db } from './aktionen.ts';
import { antworten } from './http.ts';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 3, idle_timeout: 20, connect_timeout: 10, prepare: false });

// deno-lint-ignore no-explicit-any
function alsDb(s: any): Db {
  return {
    abfrage: async (text, werte = []) => [...await s.unsafe(text, werte)],
    transaktion: (tun) => s.begin((tx: unknown) => tun(alsDb(tx))),
  };
}

const db = alsDb(sql);
Deno.serve((req) => antworten(db, req));
