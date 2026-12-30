// Lokaler Test-Server: die echte Supabase-Schnittstelle mit einer Datenbank im Speicher – ohne Supabase-Projekt.
// Aufruf:  deno run -A werkzeuge/supabase_lokal.ts     (läuft auf http://127.0.0.1:8767/)
// Dazu die App (python3 werkzeuge/server.py) öffnen:
//   http://127.0.0.1:8765/#api=http%3A%2F%2F127.0.0.1%3A8767%2F&k=TESTSCHLUESSEL-NUR-LOKAL
// Admin-PIN 4711. Beim Beenden ist alles weg.
import { antworten } from '../supabase/functions/bestellungen/http.ts';
import { sha256 } from '../supabase/functions/bestellungen/regeln.ts';
import { datenbank } from './supabase_test/db.ts';

const { db } = await datenbank();
await db.abfrage("insert into public.tablets (name, schluessel_hash) values ('Seico', $1)", [await sha256('TESTSCHLUESSEL-NUR-LOKAL')]);
await db.abfrage("select public.admin_pin_setzen('4711')");
await db.abfrage('update public.einstellungen set paketnummern = true');
Deno.serve({ hostname: '127.0.0.1', port: 8767 }, (req) => antworten(db, req));
