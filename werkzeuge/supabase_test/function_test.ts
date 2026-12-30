// Test der Supabase-Schnittstelle am Mac, ohne Supabase-Projekt. Aufruf im Projektordner:
//   deno test -A werkzeuge/supabase_test/
// Fälle aus werkzeuge/backend_test/test.js (ohne Kalender, Mails, Archiv) plus Schlüssel, PIN-Sperre, Rechte.
import { bearbeiten } from '../../supabase/functions/_shared/aktionen.ts';
import { antworten } from '../../supabase/functions/_shared/http.ts';
import { heuteInDeutschland, plusTage, sha256, zeitpunktAusApp } from '../../supabase/functions/_shared/regeln.ts';
import { alsZugang, datenbank } from './db.ts';

const HEUTE = '2027-03-03'; // Mittwoch
const KEY = 'TEST'.repeat(8);
const KEY2 = 'ZWEI'.repeat(8);
const FELDER = ['id', 'datum', 'markt', 'kunde', 'bestellung', 'kontakt', 'kommentar', 'status', 'erfasstVon', 'erfasstAm', 'erfasstUeber',
  'geaendertVon', 'geaendertAm', 'abgeholtAm', 'storniertVon', 'storniertAm', 'paket', 'paketVon', 'dauer', 'folge', 'sonder'];

function ok(bedingung: unknown, text: string) { if (!bedingung) throw new Error('✗ ' + text); }
function gleich(a: unknown, b: unknown, text: string) {
  ok(JSON.stringify(a) === JSON.stringify(b), `${text}\n  ist:  ${JSON.stringify(a)}\n  soll: ${JSON.stringify(b)}`);
}

async function umgebung() {
  const { pg, db } = await datenbank();
  const zugang = alsZugang(pg, 'test'); // die Schnittstelle läuft wie in echt mit ihrem eingeschränkten Zugang
  for (const [name, k] of [['Seico', KEY], ['Firma', KEY2]]) {
    await db.abfrage('insert into bereich.tablets (name, schluessel_hash) values ($1, $2)', [name, await sha256(k)]);
  }
  await db.abfrage("select bereich.admin_pin_setzen('4711')");
  // deno-lint-ignore no-explicit-any
  const post = (o: Record<string, unknown>, heute = HEUTE): Promise<any> => bearbeiten(zugang, { schluessel: KEY, geraet: 'G-1', ...o }, heute);
  const bestellen = (id: string, o = {}) => post({
    aktion: 'neu', id, mitarbeiter: 'Test-Anna', markt: 'Stadtmarkt Celle', datum: '2027-03-06', kunde: 'Erfunden Eins',
    bestellung: '2 kg Lachs', kontakt: '0170 000', kommentar: 'eilig', ...o,
  });
  const protokoll = () => db.abfrage('select * from bereich.protokoll order by id');
  const anzahl = async () => Number((await db.abfrage('select count(*) as n from bereich.bestellungen'))[0].n);
  return { pg, db, zugang, post, bestellen, protokoll, anzahl };
}
const test = (name: string, tun: (u: Awaited<ReturnType<typeof umgebung>>) => Promise<void>) =>
  Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn: async () => {
    const u = await umgebung();
    try { await tun(u); } finally { await u.pg.close(); }
  } });

test('Zugang: ohne, falscher, gesperrter Schlüssel', async ({ db, post }) => {
  for (const schluessel of [undefined, '', 'kurz', 'X'.repeat(32), { a: 1 }]) {
    const r = await post({ aktion: 'laden', schluessel });
    ok(!r.ok && r.code === 'schluessel' && !r.bestellungen && !r.konfig, 'abgelehnt: ' + JSON.stringify(schluessel));
  }
  ok((await post({ aktion: 'laden' })).ok, 'richtiger Schlüssel');
  await db.abfrage("update bereich.tablets set aktiv = false where name = 'Seico'");
  for (const aktion of ['laden', 'neu', 'pin', 'status']) ok((await post({ aktion })).code === 'schluessel', 'gesperrt: ' + aktion);
  ok((await post({ aktion: 'laden', schluessel: KEY2 })).ok, 'anderes Tablet läuft weiter');
});

test('Rechte: anon und authenticated kommen an nichts heran', async ({ pg }) => {
  const tabellen = (await pg.query<{ t: string; rls: boolean }>("select relname as t, relrowsecurity as rls from pg_class where relnamespace = 'test'::regnamespace and relkind = 'r'")).rows;
  ok(tabellen.length === 8 && tabellen.every((x) => x.rls), 'RLS überall an');
  ok(tabellen.every((x) => x.t.startsWith('TEST_')), 'alle Tabellen beginnen mit TEST_');
  const funktionen = ["admin_pin_setzen('0000')", "pin_pruefen(1, '4711')", "tablet_link('X')", 'dauer_nachziehen()', "markt_findet_statt('Uetze', '2027-03-04')"];
  await pg.exec('create table test.spaeter (a int); create function test.spaeter_f() returns int language sql as $$ select 1 $$;');
  for (const rolle of ['anon', 'authenticated']) {
    await pg.exec('set role ' + rolle);
    for (const sql of [...tabellen.map((x) => `select * from test."${x.t}"`), ...tabellen.map((x) => `delete from test."${x.t}"`),
      ...funktionen.map((f) => 'select test.' + f), 'select * from test.spaeter', 'select test.spaeter_f()']) {
      let code = '';
      try { await pg.query(sql); } catch (e) { code = (e as { code: string }).code; }
      ok(code === '42501', `${rolle} darf nicht: ${sql} (${code || 'ging durch'})`);
    }
    await pg.exec('reset role');
  }
});

test('Bereiche: gleicher Aufbau, jeder Zugang kommt nur an seinen', async ({ pg, db, bestellen }) => {
  ok((await bestellen('B-AAAAAAAA')).ok, 'Testbestellung');
  const spalten = async (b: string) => (await pg.query(`select table_name, column_name, data_type, is_nullable, is_identity from information_schema.columns
    where table_schema = $1 order by replace(table_name, 'TEST_', '') collate "C", ordinal_position`, [b])).rows;
  gleich(await spalten('live'), JSON.parse(JSON.stringify(await spalten('test')).replaceAll('TEST_', '')), 'gleiche Spalten');
  const regeln = async (b: string) => (await pg.query(`select conrelid::regclass::text as t, contype::text as a, pg_get_constraintdef(oid) as d from pg_constraint
    where connamespace = $1::regnamespace order by conname`, [b])).rows;
  ok(JSON.stringify(await regeln('live')).replaceAll('live.', 'test.') === JSON.stringify((await regeln('test')).map((r) => JSON.parse(JSON.stringify(r).replaceAll('\\"TEST_', '').replace(/(test\.\w+)\\"/g, '$1')))), 'gleiche Regeln und Verweise');
  const funktionen = async (b: string) => (await pg.query<{ d: string }>('select pg_get_functiondef(oid) as d from pg_proc where pronamespace = $1::regnamespace order by proname', [b])).rows.map((x) => x.d);
  gleich((await funktionen('live')).map((d) => d.replaceAll('live.', 'test.')), (await funktionen('test')).map((d) => d.replace(/"TEST_(\w+)"/g, '$1').replace('/bestellungen-test$', '/bestellungen$')), 'gleiche Funktionen');
  ok((await db.abfrage('select 1 from live.bestellungen')).length === 0, 'live bleibt leer');
  ok((await db.abfrage('select 1 from live.maerkte')).length === 11 && !(await db.abfrage('select 1 from live.mitarbeiter')).length && !(await db.abfrage('select 1 from live.tablets')).length, 'live: nur Märkte und Fahrzeuge');
  ok((await db.abfrage("select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'")).length === 0, 'public ist leer');

  // Der Test-Schlüssel gilt an der Live-Schnittstelle nicht.
  ok((await bearbeiten(alsZugang(pg, 'live'), { aktion: 'laden', schluessel: KEY }, HEUTE)).code === 'schluessel', 'Test-Schlüssel bei live abgelehnt');

  const tabellen = ['fahrzeuge', 'maerkte', 'mitarbeiter', 'sondertermine', 'einstellungen', 'tablets', 'bestellungen', 'protokoll'];
  for (const [ich, fremd] of [['test', 'live'], ['live', 'test']]) {
    await pg.exec('set role bestellungen_' + ich);
    const n = (b: string, t: string) => b === 'test' ? `test."TEST_${t}"` : `live.${t}`;
    const verboten = tabellen.flatMap((t) => [`select 1 from ${n(fremd, t)}`, `delete from ${n(fremd, t)}`, `insert into ${n(fremd, t)} default values`, `delete from ${n(ich, t)}`]);
    verboten.push(`select ${fremd}.pin_pruefen(1, '4711')`, `select ${fremd}.dauer_nachziehen()`, `select ${ich}.admin_pin_setzen('0000')`, `select ${ich}.tablet_link('X')`,
      `select admin_pin_hash from ${n(ich, 'einstellungen')}`, `update ${n(ich, 'tablets')} set aktiv = true`, `select * from ${n(ich, 'protokoll')}`);
    for (const sql of verboten) {
      let code = '';
      try { await pg.query(sql); } catch (e) { code = (e as { code: string }).code; }
      ok(code === '42501', `${ich} darf nicht: ${sql} (${code || 'ging durch'})`);
    }
    await pg.exec('reset role');
  }
});

test('Rückweg: „test" zurück nach „public", Inhalt bleibt', async ({ pg, db, bestellen }) => {
  await bestellen('B-AAAAAAAA');
  await pg.exec(await Deno.readTextFile(new URL('../supabase_zurueck.sql', import.meta.url)));
  ok((await db.abfrage('select 1 from public.bestellungen')).length === 1 && (await db.abfrage('select 1 from public.tablets')).length === 2, 'Inhalt da');
  ok((await db.abfrage("select public.pin_pruefen(1, '4711') as e"))[0].e === 'richtig', 'PIN gilt weiter');
  await db.abfrage("select public.dauer_nachziehen('2027-03-03')");
});

test('Laden: Konfiguration wie beim Google-Skript, „unverändert"', async ({ post, bestellen }) => {
  const r = await post({ aktion: 'laden' });
  gleich(Object.keys(r), ['ok', 'stand', 'tablet', 'konfig', 'bestellungen', 'zeit'], 'Antwortfelder');
  gleich(Object.keys(r.konfig), ['mitarbeiter', 'maerkte', 'fahrzeuge', 'reserve', 'paketnummern', 'paketPin'], 'Konfig-Felder');
  gleich(r.konfig.maerkte[1], { name: 'Stadtmarkt Celle', tage: [3, 6], fahrzeug: 'Borco Neu', ausfall: [], zusatz: [], fahrzeugAm: {} }, 'Markt');
  gleich([r.konfig.fahrzeuge, r.konfig.reserve, r.tablet, r.konfig.paketnummern, r.konfig.paketPin], [['Seico', 'Borco Neu', 'Borco Alt'], [], { name: 'Seico' }, false, true], 'Rest');
  const r2 = await post({ aktion: 'laden', stand: r.stand });
  ok(r2.unveraendert && !r2.konfig && r2.stand === r.stand, 'unverändert');
  await bestellen('B-AAAAAAAA');
  const r3 = await post({ aktion: 'laden', stand: r.stand });
  ok(!r3.unveraendert && r3.bestellungen.length === 1, 'nach Bestellung neuer Stand');
  gleich((await post({ aktion: 'laden' }, '2027-03-07')).bestellungen, [], 'Vergangenes kommt nicht mit');
});

test('Neu: gespeichert, doppelt gesendet nur einmal', async ({ post, bestellen, protokoll, anzahl }) => {
  const r = await bestellen('B-AAAAAAAA');
  gleich(Object.keys(r.bestellung), FELDER, 'Felder der Bestellung');
  ok(r.bestellung.kontakt === '0170 000' && r.bestellung.erfasstUeber === 'Seico' && r.bestellung.status === 'offen', 'Werte');
  gleich((await post({ aktion: 'laden' })).bestellungen[0], r.bestellung, 'Antwort = gelesene Zeile');
  const [d1, d2] = await Promise.all([bestellen('B-AAAAAAAA', { kunde: 'Anders' }), bestellen('B-AAAAAAAA')]);
  ok(d1.ok && d2.ok && d1.bestellung.kunde === 'Erfunden Eins' && await anzahl() === 1 && (await protokoll()).length === 1, 'nichts doppelt');
  for (const id of ['', 'B-kurz', "B-AAAA'; --"]) ok(!(await bestellen(id)).ok, 'ungültige ID ' + id);
});

test('Prüfregeln: Texte und Grenzen', async ({ bestellen, anzahl }) => {
  const faelle: [Record<string, unknown>, RegExp][] = [
    [{ kunde: '  ' }, /Pflichtangaben/], [{ mitarbeiter: 'Fremd' }, /Unbekannter Mitarbeiter/], [{ markt: 'Halle' }, /Unbekannter Markt/],
    [{ datum: '2027-02-30' }, /Ungültiges Datum/], [{ datum: '6.3.2027' }, /Ungültiges Datum/], [{ datum: '2027-03-05' }, /passt nicht zu den Markttagen/],
    [{ datum: '2027-02-27' }, /Vergangenheit/], [{ datum: '2027-05-15' }, /zu weit in der Zukunft/],
    [{ kunde: 'x'.repeat(101) }, /„kunde" ist zu lang/], [{ bestellung: 'x'.repeat(1001) }, /zu lang/], [{ kommentar: 'x'.repeat(501) }, /zu lang/],
    [{ sonder: true }, /ist ein Markt/], [{ sonder: true, markt: 'H'.repeat(61) }, /Ort ist zu lang/], [{ sonder: true, markt: '' }, /\(Ort,/],
  ];
  for (const [o, muster] of faelle) {
    const r = await bestellen('B-AAAAAAAA', o);
    ok(!r.ok && muster.test(r.fehler) && !r.code, JSON.stringify(o).slice(0, 60) + ' → ' + r.fehler);
  }
  ok(await anzahl() === 0, 'nichts gespeichert');
  const r = await bestellen('B-AAAAAAAB', { bestellung: "<b>x</b>\n2 'Zeilen\"\0", datum: '2027-05-12' });
  ok(r.ok && r.bestellung.bestellung === "<b>x</b>\n2 'Zeilen\"", 'Sonderzeichen und Zeilenumbruch bleiben, 70 Tage gehen');
});

test('Ändern, Abgeholt, Rückgängig, Storno, Storno aufheben', async ({ post, bestellen, protokoll }) => {
  await bestellen('B-AAAAAAAA');
  const id = 'B-AAAAAAAA';
  const neu = { aktion: 'aendern', id, mitarbeiter: 'Test-Ben', markt: 'Uetze', datum: '2027-03-04', kunde: 'Erfunden Zwei', bestellung: '1 Aal' };
  let r = await post(neu);
  ok(r.ok && r.bestellung.kunde === 'Erfunden Zwei' && r.bestellung.kontakt === '' && r.bestellung.geaendertVon === 'Test-Ben' && r.bestellung.geaendertAm && r.bestellung.erfasstVon === 'Test-Anna', 'geändert');
  const zeit = new Date(Date.now() - 3600000).toISOString();
  r = await post({ aktion: 'status', id, status: 'abgeholt', zeit });
  ok(r.bestellung.status === 'abgeholt' && r.bestellung.abgeholtAm === zeit, 'abgeholt mit Zeit vom Tablet (nach Funkloch)');
  const n = (await protokoll()).length;
  r = await post({ aktion: 'status', id, status: 'abgeholt', zeit: new Date().toISOString() });
  ok(r.ok && r.bestellung.abgeholtAm === zeit && (await protokoll()).length === n, 'doppelt gesendet ändert nichts');
  r = await post({ aktion: 'status', id, status: 'offen' });
  ok(r.bestellung.status === 'offen' && r.bestellung.abgeholtAm === '', 'rückgängig');
  ok(/antippen, wer storniert/.test((await post({ aktion: 'stornieren', id })).fehler), 'Storno braucht Mitarbeiter');
  r = await post({ aktion: 'stornieren', id, mitarbeiter: 'Test-Anna' });
  ok(r.bestellung.status === 'storniert' && r.bestellung.storniertVon === 'Test-Anna' && r.bestellung.storniertAm, 'storniert');
  ok((await post({ aktion: 'stornieren', id, mitarbeiter: 'Test-Ben' })).bestellung.storniertVon === 'Test-Anna', 'zweimal storniert: bleibt');
  ok(/ist storniert/.test((await post(neu)).fehler), 'Storniertes nicht änderbar');
  ok(/inzwischen storniert/.test((await post({ aktion: 'status', id, status: 'abgeholt' })).fehler), 'Storniertes nicht abholbar');
  r = await post({ aktion: 'status', id, status: 'offen' });
  ok(r.bestellung.status === 'offen' && r.bestellung.storniertVon === '' && r.bestellung.storniertAm === '', 'Storno aufgehoben');
  gleich((await protokoll()).map((p) => p.aktion), ['Erstellt', 'Bearbeitet', 'Abgeholt', 'Abholung rückgängig', 'Storniert', 'Storno aufgehoben'], 'Protokoll');
  for (const a of ['aendern', 'stornieren', 'status', 'paket', 'dauer']) ok(!(await post({ ...neu, aktion: a, id: 'B-GIBTSNIX', status: 'offen', pin: '4711' })).ok, a + ': unbekannte Bestellung');
  ok(/Unbekannter Status/.test((await post({ aktion: 'status', id, status: 'weg' })).fehler), 'unbekannter Status');
  for (const a of ['gibtsnicht', 'constructor', undefined]) ok(/Unbekannte Aktion/.test((await post({ aktion: a })).fehler), 'Aktion ' + a);
});

test('Sondertermine, abweichender Markttag, Reservefahrzeug', async ({ db, post, bestellen }) => {
  await db.abfrage("insert into bereich.sondertermine (markt, faellt_aus_am, findet_statt_am) values ('Uetze', '2027-03-04', '2027-03-05')");
  await db.abfrage("insert into bereich.sondertermine (markt, findet_statt_am, fahrzeug) values ('Hildesheim', '2027-03-09', 'Anhänger')");
  let k = (await post({ aktion: 'laden' })).konfig;
  const uetze = k.maerkte.find((m: { name: string }) => m.name === 'Uetze');
  gleich([uetze.ausfall, uetze.zusatz], [['2027-03-04'], ['2027-03-05']], 'Ausfall und Ersatztag');
  gleich(k.reserve, [{ name: 'Anhänger', tage: ['2027-03-09'] }], 'Reservefahrzeug mit Tag');
  ok(!k.fahrzeuge.includes('Anhänger'), 'nicht bei den festen Fahrzeugen');
  ok(!(await bestellen('B-AAAAAAA1', { markt: 'Uetze', datum: '2027-03-04' })).ok, 'Ausfalltag abgelehnt');
  ok((await bestellen('B-AAAAAAA2', { markt: 'Uetze', datum: '2027-03-05' })).ok, 'Ersatztag geht');
  const o = { markt: 'Uetze', datum: '2027-03-10', abweichend: true, fahrzeug: 'Borco Alt' };
  const r = await bestellen('B-AAAAAAA3', o);
  k = r.konfig;
  ok(r.ok && r.sondertermin === true && k.maerkte.find((m: { name: string }) => m.name === 'Uetze').fahrzeugAm['2027-03-10'] === 'Borco Alt', 'bestätigt: Sondertermin mit Fahrzeug, Konfig kommt mit');
  const r2 = await bestellen('B-AAAAAAA4', { ...o, abweichend: false });
  ok(r2.ok && !r2.sondertermin, 'danach normaler Termin');
  ok((await db.abfrage("select 1 from bereich.sondertermine where findet_statt_am = '2027-03-10'")).length === 1, 'nur eine Zeile');
});

test('Sonderabholung', async ({ db, post, bestellen, protokoll }) => {
  const o = { markt: 'Halle bei Erfunden', datum: '2027-03-07', sonder: true };
  let r = await bestellen('B-HALLE001', o);
  ok(r.ok && r.bestellung.sonder && !r.sondertermin && r.bestellung.markt === 'Halle bei Erfunden', 'Sonntag, freier Ort');
  ok(/Sonderabholung/.test((await post({ aktion: 'dauer', id: 'B-HALLE001', an: true, pin: '4711' })).fehler), 'keine Dauerbestellung');
  r = await post({ aktion: 'aendern', id: 'B-HALLE001', mitarbeiter: 'Test-Ben', kunde: 'E', bestellung: 'x', markt: 'Uetze', datum: '2027-03-04' });
  ok(r.ok && r.bestellung.sonder === false, 'zurück zum Markt');
  await post({ aktion: 'aendern', id: 'B-HALLE001', mitarbeiter: 'Test-Ben', kunde: 'E', bestellung: 'x', ...o });
  ok(!JSON.stringify(await protokoll()).includes('Halle'), 'freier Ort nicht im Protokoll');
  await db.abfrage("update bereich.bestellungen set dauer = true, datum = '2027-03-01'");
  ok((await db.abfrage("select bereich.dauer_nachziehen('2027-03-03') as n"))[0].n === 0, 'Nachtlauf kopiert sie nie');
});

test('Paketnummern', async ({ db, post, bestellen, protokoll }) => {
  await bestellen('B-AAAAAAAA'); await bestellen('B-AAAAAAAB', { kunde: 'Erfunden Zwei' });
  const p = (id: string, paket: unknown, o = {}) => post({ aktion: 'paket', id, paket, mitarbeiter: 'Test-Ben', ...o });
  ok(/ausgeschaltet/.test((await p('B-AAAAAAAA', 12)).fehler), 'Schalter aus');
  await db.abfrage('update bereich.einstellungen set paketnummern = true, paketnummern_nur_mit_pin = false');
  const k = (await post({ aktion: 'laden' })).konfig;
  ok(k.paketnummern && !k.paketPin, 'Schalter in der Konfiguration');
  let r = await p('B-AAAAAAAA', 12);
  ok(r.bestellung.paket === 12 && r.bestellung.paketVon === 'Test-Ben' && !r.doppelt, 'gespeichert');
  const n = (await protokoll()).length;
  await p('B-AAAAAAAA', '12');
  ok((await protokoll()).length === n, 'gleiche Nummer: kein neuer Eintrag');
  gleich((await p('B-AAAAAAAB', 12)).doppelt, [{ kunde: 'Erfunden Eins', markt: 'Stadtmarkt Celle' }], 'doppelt');
  r = await p('B-AAAAAAAB', 13);
  ok(!r.doppelt && /vorher 12/.test((await protokoll()).at(-1)!.details), 'andere Nummer');
  for (const x of ['0', '1000', '3.5', 'abc']) ok(/1 bis 999/.test((await p('B-AAAAAAAB', x)).fehler), 'ungültig ' + x);
  ok(!(await p('B-AAAAAAAB', 5, { mitarbeiter: '' })).ok, 'ohne Mitarbeiter');
  r = await p('B-AAAAAAAB', '');
  ok(r.bestellung.paket === '' && r.bestellung.paketVon === '', 'entfernt');
});

test('Admin-PIN: gehasht, 5 Fehlversuche → Pause, je Tablet, auch über „dauer"', async ({ db, post, bestellen }) => {
  const pin = (p: unknown, o = {}) => post({ aktion: 'pin', pin: p, ...o });
  ok((await pin('4711')).richtig === true && (await pin(4711)).richtig === true, 'richtig (Text und Zahl)');
  const [e] = await db.abfrage('select admin_pin_hash as h from bereich.einstellungen');
  ok(/^\$2a\$10\$/.test(e.h) && !e.h.includes('4711'), 'nur Hash gespeichert');
  await bestellen('B-AAAAAAAA');
  for (const p of ['1', undefined]) { const r = await pin(p); ok(r.ok && r.richtig === false && !r.hinweis, 'falsch: ' + p); }
  await pin('0000');
  ok((await pin('4711')).richtig, 'richtige PIN setzt den Zähler zurück');
  const d = await post({ aktion: 'dauer', id: 'B-AAAAAAAA', an: true, pin: '1' });
  ok(!d.ok && /Falsche Admin-PIN/.test(d.fehler), 'dauer mit falscher PIN: ' + JSON.stringify(d));
  for (let i = 0; i < 3; i++) ok(!(await pin('0000')).hinweis, 'Versuch ' + (i + 2));
  const r = await pin('0000');
  ok(r.ok && !r.richtig && /15 Minuten/.test(r.hinweis), '5. Fehlversuch: Pause');
  ok((await pin('4711')).richtig === false && /15 Minuten/.test((await post({ aktion: 'dauer', id: 'B-AAAAAAAA', an: true, pin: '4711' })).fehler), 'auch richtige PIN wartet');
  ok((await pin('4711', { schluessel: KEY2 })).richtig, 'anderes Tablet nicht betroffen');
  ok((await post({ aktion: 'laden' })).ok, 'Bestellungen gehen weiter');
  await db.abfrage("update bereich.tablets set pin_gesperrt_bis = now() - interval '1 second'");
  ok((await pin('4711')).richtig, 'nach der Pause wieder');
  await db.abfrage('update bereich.einstellungen set admin_pin_hash = null');
  ok(/keine Admin-PIN/.test((await pin('')).hinweis), 'PIN fehlt');
  for (const p of ['123', 'abcd', '12345']) { let f = false; try { await db.abfrage('select bereich.admin_pin_setzen($1)', [p]); } catch { f = true; } ok(f, 'keine 4 Ziffern: ' + p); }
});

test('Dauerbestellung und Nachtlauf', async ({ db, post, bestellen, protokoll, anzahl }) => {
  await bestellen('B-DAUER001'); // Sa 06.03.
  const nacht = async (heute: string) => (await db.abfrage('select bereich.dauer_nachziehen($1::date) as n', [heute]))[0].n;
  const alle = () => db.abfrage('select *, datum::text as tag from bereich.bestellungen order by nr');
  let r = await post({ aktion: 'dauer', id: 'B-DAUER001', an: true, pin: '4711' });
  ok(r.ok && r.bestellung.dauer === true && !r.weitere, 'eingerichtet');
  ok(await nacht('2027-03-05') === 0, 'vor dem Abholtag nichts');
  await db.abfrage("insert into bereich.sondertermine (markt, faellt_aus_am) values ('Stadtmarkt Celle', '2027-03-13')");
  ok(await nacht('2027-03-06') === 1, 'am Abholtag eine Kopie');
  let [alt, kopie] = await alle();
  ok(kopie.tag === '2027-03-20' && alt.folge === kopie.id && /^B-[A-Z0-9]{8}$/.test(kopie.id), 'Ausfall übersprungen, verkettet: ' + kopie.tag);
  ok(kopie.kunde === alt.kunde && kopie.kontakt === alt.kontakt && kopie.kommentar === 'eilig' && kopie.status === 'offen' && kopie.erfasst_von === 'Dauerbestellung' && kopie.dauer && kopie.paket === null, 'Inhalt der Kopie');
  ok(await nacht('2027-03-06') === 0 && await nacht('2027-03-07') === 0, 'keine doppelte Kopie');
  ok(/aus B-DAUER001/.test((await protokoll()).at(-1)!.details), 'Protokoll');
  ok(await nacht('2027-04-14') === 1 && (await alle())[2].tag === '2027-04-17', 'Nachtlauf ausgefallen: Kopie nicht in der Vergangenheit');
  r = await post({ aktion: 'dauer', id: 'B-DAUER001', an: false, pin: '4711' });
  ok(r.weitere.length === 2 && r.weitere.every((x: { dauer: boolean }) => !x.dauer), 'Beenden wirkt auf die ganze Kette');
  ok(await nacht('2027-05-30') === 0 && await anzahl() === 3, 'danach keine Kopien mehr');
});

test('Protokoll ohne Kundendaten, Tablet und Gerät stehen drin', async ({ post, bestellen, protokoll }) => {
  await bestellen('B-AAAAAAAA');
  await post({ aktion: 'aendern', id: 'B-AAAAAAAA', mitarbeiter: 'Test-Ben', markt: 'Uetze', datum: '2027-03-04', kunde: 'Erfunden Zwei', bestellung: 'Aal', kontakt: '0171' });
  await post({ aktion: 'stornieren', id: 'B-AAAAAAAA', mitarbeiter: 'Test-Anna' });
  const p = await protokoll();
  ok(!/Erfunden|0170|0171|Lachs|Aal|eilig/.test(JSON.stringify(p)), 'keine Kundendaten');
  ok(p.length === 3 && p[0].tablet === 'Seico' && p[0].geraet === 'G-1' && p[0].details === 'Stadtmarkt Celle – 06.03.2027', 'Inhalt');
});

test('Tablet-Link: Schlüssel nur als Hash, neuer Link macht den alten ungültig', async ({ db, post }) => {
  let f = false;
  try { await db.abfrage("select bereich.tablet_link('Neu')"); } catch { f = true; }
  ok(f, 'ohne function_adresse: Fehler');
  await db.abfrage("update bereich.einstellungen set function_adresse = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/bestellungen-test'");
  const link = async () => (await db.abfrage("select bereich.tablet_link('Neu') as l"))[0].l as string;
  const l1 = await link();
  const p = new URLSearchParams(l1.split('#')[1]);
  ok(l1.startsWith('https://creephunter1303.github.io/Seefisch-Feinkost-TESTbestellungen/#api=') && p.get('api')!.endsWith('/functions/v1/bestellungen-test') && p.get('k')!.length === 48, 'Aufbau');
  ok((await post({ aktion: 'laden', schluessel: p.get('k') })).tablet.name === 'Neu', 'Link funktioniert');
  ok(!JSON.stringify(await db.abfrage('select * from bereich.tablets')).includes(p.get('k')!), 'Schlüssel nicht im Klartext');
  await link();
  ok((await post({ aktion: 'laden', schluessel: p.get('k') })).code === 'schluessel', 'alter Schlüssel ungültig');
});

test('Leere Konfiguration: verständliche Meldung', async ({ db, post }) => {
  await db.abfrage('update bereich.mitarbeiter set aktiv = false');
  ok(/Konfiguration unvollständig/.test((await post({ aktion: 'laden' })).fehler), 'Meldung');
});

test('HTTP: CORS, kaputte Anfragen, Datenbankfehler → 503 (App versucht es erneut)', async ({ db }) => {
  const url = 'http://x/';
  const post = (body: string) => antworten(db, new Request(url, { method: 'POST', body }));
  const o = await antworten(db, new Request(url, { method: 'OPTIONS' }));
  ok(o.status === 204 && o.headers.get('access-control-allow-origin') === '*', 'OPTIONS');
  for (const b of ['', 'kein json', 'null', '[]', '"x"', 'x'.repeat(30000)]) {
    const r = await post(b);
    ok(r.status === 200 && r.headers.get('access-control-allow-origin') === '*' && !(await r.json()).ok, 'kaputt: ' + b.slice(0, 10));
  }
  ok((await (await post(JSON.stringify({ aktion: 'laden', schluessel: KEY }))).json()).ok, 'laden über HTTP');
  const kaputt = { abfrage: () => Promise.reject(new Error('geheim Erfunden')), transaktion: () => Promise.reject(new Error('x')) };
  const r = await antworten(kaputt, new Request(url, { method: 'POST', body: JSON.stringify({ schluessel: KEY }) }));
  ok(r.status === 503 && r.headers.get('access-control-allow-origin') === '*' && !(await r.text()).includes('geheim'), '503 ohne Einzelheiten');
});

Deno.test('Zeit: deutsche Zeit statt UTC, Tippzeit nur wenn plausibel', () => {
  ok(heuteInDeutschland(new Date('2026-12-30T23:30:00Z')) === '2026-12-31', 'Winter nach Mitternacht');
  ok(heuteInDeutschland(new Date('2027-07-01T22:30:00Z')) === '2027-07-02', 'Sommer nach Mitternacht');
  ok(plusTage('2027-03-27', 1) === '2027-03-28' && plusTage('2027-12-31', 1) === '2028-01-01', 'Zeitumstellung, Jahreswechsel');
  const jetzt = new Date('2027-03-03T10:00:00Z');
  ok(zeitpunktAusApp('2027-03-03T08:00:00Z', jetzt).toISOString() === '2027-03-03T08:00:00.000Z', 'vor 2 Stunden');
  for (const z of ['2027-03-03T11:00:00Z', '2027-02-01T10:00:00Z', 'x', undefined]) ok(zeitpunktAusApp(z, jetzt) === jetzt, 'unplausibel: ' + z);
});
