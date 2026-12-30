// Echte Postgres-Datenbank im Speicher (PGlite) mit den Migrationen aus supabase/migrations – kein Docker, kein Internet-Projekt.
import { PGlite } from 'npm:@electric-sql/pglite@0.6.4';
import { pgcrypto } from 'npm:@electric-sql/pglite@0.6.4/contrib/pgcrypto';
import { type Bereich, type Db, imBereich } from '../../supabase/functions/_shared/aktionen.ts';

const ORDNER = new URL('../../supabase/', import.meta.url);
const lesen = (name: string) => Deno.readTextFile(new URL(name, ORDNER));

// deno-lint-ignore no-explicit-any
export function alsDb(p: any, bereich: Bereich = 'test'): Db {
  return {
    abfrage: async (text, werte = []) => (await p.query(imBereich(text, bereich), werte)).rows,
    transaktion: (tun) => p.transaction((tx: unknown) => tun(alsDb(tx, bereich))),
  };
}

/** Wie die echte Function: mit dem eingeschränkten Datenbank-Zugang des Bereichs. */
export function alsZugang(pg: PGlite, bereich: Bereich): Db {
  const mit = <T>(tun: (tx: Db) => Promise<T>) => pg.transaction(async (tx) => {
    await tx.exec('set local role bestellungen_' + bereich);
    return await tun(alsDb(tx, bereich));
  }) as Promise<T>;
  return { abfrage: (text, werte) => mit((tx) => tx.abfrage(text, werte)), transaktion: mit };
}

// Einmal aufbauen, danach je Test eine frische Kopie laden (spart je Test fast eine Sekunde).
let vorlage: Promise<Blob | File> | null = null;

export async function datenbank(): Promise<{ pg: PGlite; db: Db }> {
  vorlage ??= aufbauen();
  const pg = await PGlite.create({ extensions: { pgcrypto }, loadDataDir: await vorlage });
  return { pg, db: alsDb(pg) };
}

async function aufbauen(): Promise<Blob | File> {
  const pg = new PGlite({ extensions: { pgcrypto } });
  // Bei Supabase gibt es diese Rollen schon – samt der großzügigen Standardrechte, die die Migration wegnehmen muss.
  await pg.exec(`create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const namen = [...Deno.readDirSync(new URL('migrations/', ORDNER))].map((d) => d.name).sort();
  for (const n of namen) {
    if (n.includes('zeitplan')) continue; // pg_cron gibt es nur bei Supabase
    await pg.exec(await lesen('migrations/' + n));
  }
  await pg.exec(await lesen('seed.sql'));
  const kopie = await pg.dumpDataDir('none');
  await pg.close();
  return kopie;
}
