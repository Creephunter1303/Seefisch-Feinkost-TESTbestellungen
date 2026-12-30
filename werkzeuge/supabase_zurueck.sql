-- Rückweg: holt den Bereich „test" samt Inhalt zurück nach „public". „live" bleibt unverändert stehen (Nachtlauf dort aus).
-- Danach den Function-Code von vor der Trennung (Git-Marke vor-trennung-test-live, Ordner supabase/functions/bestellungen)
-- unter BEIDEN Namen hochladen: bestellungen und bestellungen-test. Dann laufen alle Geräte ohne neuen Link weiter.
do $$
declare t text; f record;
begin
  foreach t in array array['fahrzeuge','maerkte','mitarbeiter','sondertermine','einstellungen','tablets','bestellungen','protokoll'] loop
    execute format('alter table test.%I rename to %I', 'TEST_' || t, t);
    execute format('alter table test.%I set schema public', t);
  end loop;
  for f in select oid from pg_proc where pronamespace = 'test'::regnamespace loop
    execute format('alter function %s set schema public', f.oid::regprocedure);
    execute replace(regexp_replace(pg_get_functiondef(f.oid), 'test\."TEST_(\w+)"', 'public.\1', 'g'), 'test.', 'public.');
  end loop;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('dauerbestellungen-test', 'dauerbestellungen-live');
    perform cron.schedule('dauerbestellungen', '0 2 * * *', 'select public.dauer_nachziehen()');
  end if;
end $$;
