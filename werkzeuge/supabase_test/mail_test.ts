// Bestell-Mail: Abruf ohne Personendaten und das Google-Skript (Google-Dienste nachgebaut, echte Schnittstelle dahinter).
import { bearbeiten } from '../../supabase/functions/_shared/aktionen.ts';
import { sha256 } from '../../supabase/functions/_shared/regeln.ts';
import { alsZugang, datenbank } from './db.ts';

Deno.env.set('TZ', 'Europe/Berlin');
const ok = (x: unknown, t: string) => { if (!x) throw new Error('✗ ' + t); };
const lies = (p: string) => Deno.readTextFileSync(new URL('../../' + p, import.meta.url));
const KEY = 'TEST'.repeat(8);
const API = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/bestellungen-test';
const PERSON = /Erfunden|0170|Test-Anna|G-MAIL|Seico-Tab|B-[A-Z0-9]{8}/;

async function aufbau() {
  const { pg, db } = await datenbank();
  const zugang = alsZugang(pg, 'test');
  await db.abfrage(`update bereich.einstellungen set function_adresse = '${API}', paketnummern = true`);
  await db.abfrage('insert into bereich.tablets (name, schluessel_hash) values ($1, $2)', ['Seico-Tab', await sha256(KEY)]);
  // deno-lint-ignore no-explicit-any
  const post = (o: any, heute = '2027-03-01'): Promise<any> => bearbeiten(zugang, { schluessel: KEY, geraet: 'G-MAIL', mitarbeiter: 'Test-Anna', ...o }, heute);
  const neu = (id: string, o = {}) => post({ aktion: 'neu', id, markt: 'Stadtmarkt Celle', datum: '2027-03-06', kunde: 'Erfunden ' + id.slice(-1), kontakt: '0170 1', bestellung: 'Ware ' + id.slice(-1), kommentar: '', ...o });
  for (const r of [
    await neu('B-AAAAAAAA', { bestellung: '2 kg Lachs\n<b>dick</b>', kommentar: 'ohne "Haut"' }),
    await neu('B-AAAAAAAB', { markt: 'Uetze', datum: '2027-03-04' }),
    await neu('B-AAAAAAAC'), await neu('B-AAAAAAAD'),
    await neu('B-AAAAAAAE', { datum: '2027-03-13' }),
    await neu('B-AAAAAAAF', { markt: 'Halle', datum: '2027-03-05', sonder: true }),
    await post({ aktion: 'status', id: 'B-AAAAAAAC', status: 'abgeholt' }), await post({ aktion: 'stornieren', id: 'B-AAAAAAAD' }),
    await post({ aktion: 'paket', id: 'B-AAAAAAAB', paket: 7 }),
  ]) ok(r.ok, 'Vorbereitung: ' + r.fehler);
  const link = (await db.abfrage('select bereich.mail_link() as l'))[0].l as string;
  return { pg, db, zugang, post, link, key: link.split('#mail=')[1] };
}
const test = (name: string, tun: (u: Awaited<ReturnType<typeof aufbau>>) => Promise<void>) =>
  Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn: async () => { const u = await aufbau(); try { await tun(u); } finally { await u.pg.close(); } } });

test('Mail-Abruf: nur offene im Zeitraum, keine Personendaten, Schlüssel kann nichts anderes', async ({ pg, db, zugang, link, key }) => {
  ok(link.startsWith(API + '#mail=') && key.length === 48, 'Link');
  const holen = (o = {}) => bearbeiten(zugang, { aktion: 'mail', schluessel: key, von: '2027-03-01', bis: '2027-03-06', ...o });
  // deno-lint-ignore no-explicit-any
  const r = await holen() as any;
  ok(r.ok && r.bestellungen.map((b: { bestellung: string }) => b.bestellung.slice(0, 6)).join() === 'Ware B,Ware F,2 kg L', 'richtige Bestellungen, sortiert: ' + JSON.stringify(r));
  ok(!PERSON.test(JSON.stringify(r)), 'keine Personendaten');
  ok(Object.keys(r.bestellungen[0]).sort().join() === 'bestellung,datum,dauer,kommentar,markt,paket,sonder', 'genau diese Felder');
  ok(r.bestellungen[0].paket === 7 && r.bestellungen[1].sonder === true, 'Paket und Sonderabholung');
  for (const schluessel of [undefined, '', KEY, 'x'.repeat(48)]) ok(((await holen({ schluessel })) as { code?: string }).code === 'schluessel', 'falscher Schlüssel');
  for (const z of [{ von: '' }, { von: '2027-02-30' }, { von: '2027-03-07' }, { bis: '2027-06-01' }, { bis: "2027-03-06'" }]) ok(!(await holen(z)).ok, 'Zeitraum: ' + JSON.stringify(z));
  for (const aktion of ['laden', 'neu', 'pin', 'dauer', 'status']) ok(((await bearbeiten(zugang, { aktion, schluessel: key })) as { code?: string }).code === 'schluessel', 'Mail-Schlüssel darf nicht: ' + aktion);
  ok(((await bearbeiten(alsZugang(pg, 'live'), { aktion: 'mail', schluessel: key, von: '2027-03-01', bis: '2027-03-06' })) as { code?: string }).code === 'schluessel', 'live lehnt Test-Schlüssel ab');
  ok(!JSON.stringify(await db.abfrage('select * from bereich.einstellungen')).includes(key), 'nur als Hash gespeichert');
  await db.abfrage('select bereich.mail_link()');
  ok(((await holen()) as { code?: string }).code === 'schluessel', 'neuer Link sperrt den alten');
  let f = false; try { await db.abfrage('select live.mail_link()'); } catch { f = true; } ok(f, 'live: noch kein Link möglich');
});

test('Backup-Zugang: liest alle Tabellen, ändert nichts, führt nichts aus', async ({ pg }) => {
  await pg.exec('set role bestellungen_backup');
  const T = ['fahrzeuge', 'maerkte', 'mitarbeiter', 'sondertermine', 'einstellungen', 'tablets', 'bestellungen', 'protokoll'];
  for (const t of T.flatMap((x) => [`live.${x}`, `test."TEST_${x}"`])) {
    await pg.query('select * from ' + t);
    for (const sql of ['delete from ' + t, `insert into ${t} default values`]) { let c = ''; try { await pg.query(sql); } catch (e) { c = (e as { code: string }).code; } ok(c === '42501', 'verboten: ' + sql + ' ' + c); }
  }
  ok((await pg.query('select 1 from test."TEST_bestellungen"')).rows.length === 6, 'sieht trotz RLS alle Zeilen');
  for (const f of ["test.pin_pruefen(1,'1')", 'test.dauer_nachziehen()', "test.tablet_link('x')", 'test.mail_link()', "test.admin_pin_setzen('1234')"]) { let c = ''; try { await pg.query('select ' + f); } catch (e) { c = (e as { code: string }).code; } ok(c === '42501', 'verboten: ' + f); }
  await pg.exec('reset role');
});

// ---------- Google-Skript ----------
const zwei = (n: number) => String(n).padStart(2, '0');
// deno-lint-ignore no-explicit-any
function skript(quelle: string, g: Record<string, any>, namen: string[]) {
  // deno-lint-ignore no-explicit-any
  return new Function(...Object.keys(g), quelle + `\nreturn { ${namen.join(', ')} };`)(...Object.values(g)) as any;
}
const Utilities = { formatDate: (d: Date, _z: string, f: string) => f.replace('yyyy', String(d.getFullYear())).replace('dd', zwei(d.getDate())).replace('MM', zwei(d.getMonth() + 1)).replace('HH', zwei(d.getHours())).replace('mm', zwei(d.getMinutes())) };

// deno-lint-ignore no-explicit-any
function google(link: string, zeilen: any[][], antwort: () => { code: number; text: string } | 'weg') {
  const mails: Record<string, string>[] = [], anfragen: string[] = [], ausloeser: string[] = [];
  const eig: Record<string, string> = { TABELLE: 'x', MAIL_LINK: link };
  const blatt = {
    getLastRow: () => zeilen.length + 1,
    getRange: (z: number, s: number, _h = 1, b = 1) => ({
      getValues: () => [Array.from({ length: b }, (_, i) => zeilen[z - 2][s - 1 + i] ?? '')], getValue: () => zeilen[z - 2][s - 1] ?? '',
      getDisplayValue: () => String(zeilen[z - 2][s - 1] ?? ''), setValue: (w: unknown) => { zeilen[z - 2][s - 1] = w; },
      setValues: (w: unknown[][]) => w[0].forEach((x, i) => { zeilen[z - 2][s - 1 + i] = x; }),
    }),
  };
  const g = {
    Utilities, Logger: { log() {} }, Session: { getEffectiveUser: () => ({ getEmail: () => 'ich@beispiel.de' }), getScriptTimeZone: () => 'Europe/Berlin' },
    SpreadsheetApp: { openByUrl: () => ({ getSheetByName: () => blatt }), flush() {} }, MailApp: { sendEmail: (m: Record<string, string>) => mails.push(m) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => eig[k] ?? null, setProperty: (k: string, v: string) => { eig[k] = v; } }) },
    ScriptApp: { getProjectTriggers: () => ausloeser.map((n) => ({ getHandlerFunction: () => n })), deleteTrigger: () => ausloeser.pop(), newTrigger: (n: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => ausloeser.push(n) }) }) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    UrlFetchApp: { fetch: (url: string, o: { payload: string }) => { ok(url === API, 'Adresse'); anfragen.push(o.payload); const a = antwort(); if (a === 'weg') throw new Error('DNS'); return { getResponseCode: () => a.code, getContentText: () => a.text }; } },
  };
  return { ...skript(lies('backend/bestell-mail/BestellMail.gs'), g, ['versenden_', 'testMail', 'einschalten', 'ausschalten', 'mailZeitraum_']), blatt, zeilen, mails, anfragen, ausloeser, eig };
}

test('Google-Skript: sendet pünktlich, einmal, ohne Namen; Fehler werden wiederholt und sichtbar', async ({ zugang, link, key }) => {
  const echt = JSON.stringify(await bearbeiten(zugang, { aktion: 'mail', schluessel: key, von: '2027-03-01', bis: '2027-03-06' }));
  let a: { code: number; text: string } | 'weg' = { code: 200, text: echt };
  const g = google(link, [['So', '12:00', 'Mo', 'Sa', 'a@beispiel.de, b@beispiel.de', 'Ja', '', ''], ['So', '12:00', 'Mo', 'Sa', '', 'Ja', '', ''], ['So', '12:00', 'Mo', 'Sa', 'c@beispiel.de', 'Nein', '', ''], ['Mi', '15:00', 'Do', 'Sa', 'a@beispiel.de', '', '', '']], () => a);
  const um = (h: number, m = 0, tag = 28) => new Date(2027, 1, tag, h, m); // 28.02.2027 = Sonntag
  ok(g.versenden_(g.blatt, um(11, 50)) === 0 && !g.mails.length, 'vor der Uhrzeit nichts');
  a = 'weg'; ok(g.versenden_(g.blatt, um(12, 0)) === 0 && /nicht erreichbar.*nächster Versuch/.test(g.zeilen[0][7]) && !g.zeilen[0][6], 'Ausfall steht in der Tabelle');
  a = { code: 503, text: '' }; g.versenden_(g.blatt, um(12, 10)); ok(/503/.test(g.zeilen[0][7]) && !g.mails.length, 'Serverfehler');
  a = { code: 200, text: '{"ok":false,"fehler":"Der Mail-Schlüssel gilt nicht"}' }; g.versenden_(g.blatt, um(12, 20)); ok(/Schlüssel gilt nicht/.test(g.zeilen[0][7]) && !g.mails.length, 'nie „keine Bestellungen" bei Fehler');
  g.versenden_(g.blatt, um(13, 0)); g.versenden_(g.blatt, um(13, 10));
  ok(g.mails.length === 1 && g.mails[0].to === 'ich@beispiel.de' && /nicht gesendet/.test(g.mails[0].subject), 'nach 1 Stunde genau eine Warnung an mich');
  a = { code: 200, text: echt };
  ok(g.versenden_(g.blatt, um(13, 20)) === 1 && g.mails.length === 2, 'danach geht die Mail raus');
  const m = g.mails[1];
  ok(m.to === 'a@beispiel.de,b@beispiel.de' && m.subject === 'Offene Bestellungen Mo 01.03. – Sa 06.03.: 3', 'Empfänger, Betreff: ' + m.subject);
  ok(!PERSON.test(m.body + m.htmlBody) && m.body.includes('Uetze · Paket 7') && m.body.includes('Sonderabholung · Halle') && m.body.includes('ohne "Haut"'), 'Inhalt ohne Personen');
  ok(m.htmlBody.includes('&lt;b&gt;dick&lt;/b&gt;') && !m.htmlBody.includes('<b>dick'), 'Eingaben nie als HTML');
  ok(g.zeilen[0][7] === '3 Bestellung(en) an 2 Empfänger' && /Keine Empfänger/.test(g.zeilen[1][7]), 'Ergebnis in der Tabelle');
  ok(g.versenden_(g.blatt, um(13, 30)) === 0 && g.mails.length === 2, 'kein zweites Mal');
  ok(JSON.parse(g.anfragen.at(-1)!).von === '2027-03-01' && JSON.parse(g.anfragen.at(-1)!).bis === '2027-03-06', 'Zeitraum');
  const vorher = JSON.stringify(g.zeilen); const n = g.testMail();
  ok(n === 3 && g.mails.slice(2).every((x: Record<string, string>) => x.to === 'ich@beispiel.de' && x.subject.startsWith('[Test]')) && JSON.stringify(g.zeilen) === vorher, 'Test-Mail nur an mich, Tabelle unverändert');
  let f = ''; try { g.einschalten(); } catch (e) { f = (e as Error).message; } ok(/doppelt/.test(f) && !g.ausloeser.length, 'Einschalten gesperrt, solange die alten Mails laufen');
  g.eig.ALTE_MAILS_AUS = 'ja'; g.einschalten(); g.einschalten(); ok(g.ausloeser.length === 1, 'genau ein Auslöser'); g.ausschalten(); ok(!g.ausloeser.length, 'aus');
  if (Deno.env.get('MAIL_ANSEHEN')) Deno.writeTextFileSync(Deno.env.get('MAIL_ANSEHEN')!, m.htmlBody);
});

Deno.test('Google-Skript: Zeiträume genau wie im bisherigen Skript (Code.gs)', () => {
  const alt = skript(lies('backend/Code.gs'), { Utilities }, ['mailZeitraum_']), neu = google('', [], () => 'weg');
  for (let d = 0; d < 400; d += 5) for (let von = 0; von < 7; von++) for (let bis = 0; bis < 7; bis++) {
    const j = new Date(2026, 9, 1 + d, 15);
    ok(JSON.stringify(alt.mailZeitraum_(j, von, bis)) === JSON.stringify(neu.mailZeitraum_(j, von, bis)), `${j} ${von}-${bis}`);
  }
});
