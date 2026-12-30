-- Nur Zusätze, für beide Bereiche: (1) Abruf für die Bestell-Mail ohne Personendaten, (2) nur lesender Zugang für das Backup.

alter table test."TEST_einstellungen" add column mail_schluessel_hash text;
alter table live.einstellungen add column mail_schluessel_hash text;

do $mig$
declare
  s text; v text; r text; t text;
  vorlage constant text := $v$
/* Neuer Schlüssel für das Mail-Skript. Er kann nur mail_bestellungen() abrufen. Erscheint nur dieses eine Mal, der alte gilt nicht mehr. */
create function BEREICH.mail_link() returns text
language plpgsql set search_path = '' as $f$
declare s text := encode(extensions.gen_random_bytes(24), 'hex'); a text;
begin
  select function_adresse into a from TAB(einstellungen);
  if coalesce(a, '') = '' then raise exception 'In „einstellungen" fehlt die function_adresse.'; end if;
  update TAB(einstellungen) set mail_schluessel_hash = encode(sha256(convert_to(s, 'UTF8')), 'hex');
  return a || '#mail=' || s;
end $f$;

/* Offene Bestellungen eines Abholzeitraums für die Bestell-Mail. null = Schlüssel falsch.
   Kunde, Kontakt, Mitarbeiter, Tablet und Bestell-ID verlassen die Datenbank auf diesem Weg nie. */
create function BEREICH.mail_bestellungen(p_schluessel text, p_von date, p_bis date) returns jsonb
language sql stable security definer set search_path = '' as $f$
  select coalesce((
      select jsonb_agg(jsonb_build_object('datum', b.datum, 'markt', b.markt, 'bestellung', b.bestellung, 'kommentar', b.kommentar,
        'paket', b.paket, 'sonder', b.sonder, 'dauer', b.dauer) order by b.datum, b.markt, b.nr)
      from TAB(bestellungen) b where b.status = 'offen' and b.datum between p_von and p_bis), '[]')
  from TAB(einstellungen) e
  where e.mail_schluessel_hash = encode(sha256(convert_to(coalesce(p_schluessel, ''), 'UTF8')), 'hex')
$f$;
$v$;
begin
  if not exists (select 1 from pg_roles where rolname = 'bestellungen_backup') then
    create role bestellungen_backup login noinherit; -- Passwort erst beim Einrichten, nie im Repo
  end if;
  alter role bestellungen_backup set default_transaction_read_only = on;

  foreach s in array array['test','live'] loop
    v := case s when 'test' then 'TEST_' else '' end;
    r := 'bestellungen_' || s;
    execute regexp_replace(replace(vorlage, 'BEREICH.', s || '.'), 'TAB\((\w+)\)', case s when 'test' then 'test."TEST_\1"' else 'live.\1' end, 'g');
    execute format('revoke all on function %1$I.mail_link(), %1$I.mail_bestellungen(text, date, date) from public, anon, authenticated', s);
    execute format('grant execute on function %I.mail_bestellungen(text, date, date) to %I', s, r);

    execute format('grant usage on schema %I to bestellungen_backup', s);
    foreach t in array array['fahrzeuge','maerkte','mitarbeiter','sondertermine','einstellungen','tablets','bestellungen','protokoll'] loop
      execute format('grant select on %I.%I to bestellungen_backup', s, v || t);
      execute format('create policy backup_lesen on %I.%I for select to bestellungen_backup using (true)', s, v || t);
    end loop;
  end loop;
end $mig$;
