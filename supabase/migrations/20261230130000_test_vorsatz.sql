-- Tabellen im Bereich „test" beginnen sichtbar mit TEST_, damit man sie im Table Editor nie mit „live" verwechselt.
-- Großbuchstaben: in SQL immer in Anführungszeichen, z. B. test."TEST_bestellungen". Funktionen heißen in beiden Bereichen gleich.
do $$
declare
  t text; f record;
  tabellen constant text[] := array['fahrzeuge','maerkte','mitarbeiter','sondertermine','einstellungen','tablets','bestellungen','protokoll'];
begin
  foreach t in array tabellen loop
    execute format('alter table test.%I rename to %I', t, 'TEST_' || t);
  end loop;
  for f in select oid from pg_proc where pronamespace = 'test'::regnamespace loop
    execute regexp_replace(pg_get_functiondef(f.oid), '\mtest\.(' || array_to_string(tabellen, '|') || ')\M', 'test."TEST_\1"', 'g');
  end loop;
end $$;
