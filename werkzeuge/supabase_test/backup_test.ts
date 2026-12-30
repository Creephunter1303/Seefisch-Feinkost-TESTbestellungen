// Pi-Backup: aus einer Datenbank sichern, in eine zweite, leere zurückspielen, Inhalte vergleichen. Dazu Löschregel und Störfälle.
// Braucht einmalig:  python3 -m venv lokal/venv && lokal/venv/bin/pip install -r werkzeuge/pi_backup/requirements.txt
// (oder BACKUP_PYTHON=<Pfad zu Python> setzen)
import { PGLiteSocketServer } from 'npm:@electric-sql/pglite-socket@0.3.5';
import { datenbank } from './db.ts';

const ORT = new URL('../../', import.meta.url).pathname.replaceAll('%20', ' ');
const PY = Deno.env.get('BACKUP_PYTHON') ?? ORT + 'lokal/venv/bin/python';
const T = ['fahrzeuge', 'maerkte', 'mitarbeiter', 'sondertermine', 'einstellungen', 'tablets', 'bestellungen', 'protokoll'];
const ok = (x: unknown, t: string) => { if (!x) throw new Error('✗ ' + t); };

async function py(datei: string, args: string[], env: Record<string, string> = {}, eingabe = '') {
  const p = new Deno.Command(PY, { args: [datei, ...args], cwd: ORT + 'werkzeuge/pi_backup', env: { PYTHONDONTWRITEBYTECODE: '1', ...env }, stdin: 'piped', stdout: 'piped', stderr: 'piped' }).spawn();
  const w = p.stdin.getWriter(); await w.write(new TextEncoder().encode(eingabe)); await w.close();
  const r = await p.output(); const d = new TextDecoder();
  return { code: r.code, aus: d.decode(r.stdout) + d.decode(r.stderr) };
}
// deno-lint-ignore no-explicit-any
async function server(pg: any, port: number) {
  const s = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1' }); await s.start();
  return { url: `postgresql://postgres:x@127.0.0.1:${port}/postgres?sslmode=disable`, stop: () => s.stop() };
}
// deno-lint-ignore no-explicit-any
const inhalt = async (pg: any, b: string) => { const o: Record<string, string> = {}; for (const t of T) o[t] = JSON.stringify((await pg.query(`select to_jsonb(x)::text as z from ${b === 'test' ? `test."TEST_${t}"` : 'live.' + t} x order by 1`)).rows); return o; };

Deno.test({ name: 'Backup: sichern, öffnen, zurückspielen – Inhalt gleich', sanitizeOps: false, sanitizeResources: false, fn: async () => {
  const [{ pg: a }, { pg: b }] = await Promise.all([datenbank(), datenbank()]);
  const ordner = await Deno.makeTempDir(); const [sa, sb] = await Promise.all([server(a, 8811), server(b, 8812)]);
  try {
    for (const [s, v] of [['test', '"TEST_'], ['live', '"']]) {
      const n = (t: string) => `${s}.${v}${t}"`;
      await a.query(`insert into ${n('mitarbeiter')} (name) values ('Erfunden-Äöß')`);
      await a.query(`insert into ${n('tablets')} (name, schluessel_hash, falsche_pins) values ('Pad "A"', 'h1', 2), ('Pad B', 'h2', 0)`);
      await a.query(`insert into ${n('sondertermine')} (markt, findet_statt_am, fahrzeug, notiz) values ('Uetze', '2027-03-05', 'Anhänger', $1)`, ["Zeile 1\nZeile 2 \\ ' ; -- 🐟"]);
      for (let i = 0; i < 60; i++) await a.query(`insert into ${n('bestellungen')} (id, datum, markt, kunde, bestellung, erfasst_von, paket, dauer) values ($1, '2027-03-04', 'Uetze', $2, $3, 'X', $4, $5)`,
        ['B-' + String(i).padStart(8, 'A'), 'Erfunden ' + i, 'Ware\n"' + i + '"\t{}[] \u2028', i % 3 ? null : i + 1, i % 2 === 0]);
      await a.query(`delete from ${n('bestellungen')} where id = 'B-AAAAAA59'`); // höchste Nummer weg
      await a.query(`insert into ${n('protokoll')} (bestell_id, aktion) values ('B-AAAAAAA1', 'Erstellt')`);
      await a.query(`update ${n('einstellungen')} set admin_pin_hash = 'hash-${s}', paketnummern = true`);
    }
    const k = (await py('zurueckspielen.py', ['schluessel'])).aus;
    const privat = /AGE-SECRET-KEY-\S+/.exec(k)![0], oeff = /age1\S+/.exec(k)![0];
    const env = { BACKUP_DB: sa.url, BACKUP_EMPFAENGER: oeff, BACKUP_ORDNER: ordner };
    const r = await py('backup.py', ['sichern'], env); ok(r.code === 0 && /live 59, test 59/.test(r.aus), 'sichern: ' + r.aus);
    ok((await py('backup.py', ['wach'], env)).code === 0, 'wach'); ok((await py('backup.py', ['status'], env)).code === 0, 'status');
    const namen = [...Deno.readDirSync(ordner)].map((d) => d.name).sort(); ok(namen.length === 2 && namen[0].endsWith('.age') && namen[1].endsWith('.sha256'), 'Dateien: ' + namen);
    const datei = ordner + '/' + namen[0], roh = await Deno.readFile(datei);
    ok(((await Deno.stat(datei)).mode! & 0o777) === 0o600, 'nur für den Dienst lesbar');
    ok(!/Erfunden|Ware|Uetze|hash-/.test(new TextDecoder('latin1').decode(roh)), 'nichts im Klartext');

    const P = { BACKUP_PRIVAT: privat, RESTORE_DB: sb.url };
    ok(/live\.bestellungen: 59/.test((await py('zurueckspielen.py', ['pruefen', datei], P)).aus), 'prüfen');
    const fremd = /AGE-SECRET-KEY-\S+/.exec((await py('zurueckspielen.py', ['schluessel'])).aus)![0];
    ok((await py('zurueckspielen.py', ['pruefen', datei], { BACKUP_PRIVAT: fremd })).code === 1, 'fremder Schlüssel öffnet nichts');
    const kaputt = ordner + '/kaputt'; const x = roh.slice(); x[x.length - 30] ^= 1; await Deno.writeFile(kaputt, x);
    ok((await py('zurueckspielen.py', ['pruefen', kaputt], P)).code === 1, 'veränderte Datei fällt auf');
    await Deno.writeFile(kaputt, roh.slice(0, -40)); ok((await py('zurueckspielen.py', ['pruefen', kaputt], P)).code === 1, 'abgeschnittene Datei fällt auf');

    const voll = await inhalt(b, 'test');
    ok(/steht schon etwas/.test((await py('zurueckspielen.py', ['einspielen', datei, 'test'], P)).aus) && JSON.stringify(await inhalt(b, 'test')) === JSON.stringify(voll), 'belegter Bereich bleibt unberührt');
    ok((await py('zurueckspielen.py', ['einspielen', datei, 'test', '--ersetzen'], P, 'nein\n')).code === 1 && JSON.stringify(await inhalt(b, 'test')) === JSON.stringify(voll), 'ohne Bestätigung nichts');
    const l = await py('zurueckspielen.py', ['einspielen', datei, 'live'], P); ok(l.code === 0, 'live einspielen: ' + l.aus);
    const t = await py('zurueckspielen.py', ['einspielen', datei, 'test', '--ersetzen'], P, 'test\n'); ok(t.code === 0, 'test ersetzen: ' + t.aus);
    for (const s of ['test', 'live']) { const [i, j] = [await inhalt(a, s), await inhalt(b, s)]; for (const n of T) ok(i[n] === j[n], `gleich: ${s}.${n}`); }
    await b.query(`insert into live.bestellungen (id, datum, markt, kunde, bestellung, erfasst_von) values ('B-ZZZZZZZZ', '2027-03-04', 'Uetze', 'x', 'x', 'x')`);
    await b.query("insert into live.tablets (name, schluessel_hash) values ('neu', 'h9')");
    ok(Number((await b.query<{ nr: number }>("select nr from live.bestellungen where id = 'B-ZZZZZZZZ'")).rows[0].nr) === 60, 'Nummern laufen weiter');

    // Datenbank weg → Fehler, keine halbe Datei, keine Zugangsdaten in der Meldung
    const f = await py('backup.py', ['sichern'], { ...env, BACKUP_DB: 'postgresql://bestellungen_backup:GEHEIM@127.0.0.1:1/postgres' });
    ok(f.code === 1 && !f.aus.includes('GEHEIM') && [...Deno.readDirSync(ordner)].filter((d) => d.name.startsWith('bestellungen_')).length === 2, 'Störung: ' + f.aus);
  } finally { await sa.stop(); await sb.stop(); await a.close(); await b.close(); await Deno.remove(ordner, { recursive: true }); }
} });

Deno.test('Backup: löscht nur nach 30 Tagen und nur mit genug neueren gültigen', async () => {
  const r = await py('-c', [`
import datetime as dt, hashlib, tempfile, pathlib, backup as b
H = dt.date(2027, 3, 31)
def lauf(alter, kaputt=(), heute=H):
    o = pathlib.Path(tempfile.mkdtemp())
    for a in alter:
        p = o / f"bestellungen_{H - dt.timedelta(days=a)}_043200.age"; p.write_bytes(b"x%d" % a)
        p.with_suffix(".sha256").write_text("falsch" if a in kaputt else hashlib.sha256(p.read_bytes()).hexdigest())
    (o / "fremd.txt").write_text("bleibt")
    n = len(b.aufraeumen(o, heute)); assert (o / "fremd.txt").exists(); assert len(b.backups(o)) == len(alter) - n
    return n
assert lauf([0, 1, 2, 30, 31, 40]) == 2, "31 und 40 weg, 30 bleibt"
assert lauf([0, 1, 40]) == 0, "zu wenige neuere"
assert lauf([0, 1, 2, 40], kaputt=[1]) == 0, "kaputte zählen nicht"
assert lauf([5, 6, 7, 40]) == 0, "kein frisches"
assert lauf([31, 32, 33, 34]) == 0, "nie alle löschen"
assert lauf([0, 1, 2], heute=dt.date(2030, 1, 1)) == 0, "Uhr verstellt"
o = pathlib.Path(tempfile.mkdtemp()); b.neu_schreiben(o / "a", b"1")
try: b.neu_schreiben(o / "a", b"2"); raise SystemExit("überschrieben")
except FileExistsError: assert (o / "a").read_bytes() == b"1"
print("gut")
`]); ok(r.code === 0 && r.aus.trim() === 'gut', r.aus);
});
