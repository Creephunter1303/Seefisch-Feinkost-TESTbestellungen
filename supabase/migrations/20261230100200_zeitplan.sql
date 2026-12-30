-- Dauerbestellungen jede Nacht um 2:00 UTC = 3 Uhr im Winter, 4 Uhr im Sommer. Das Datum rechnet die Funktion in deutscher Zeit.
create extension if not exists pg_cron;
select cron.schedule('dauerbestellungen', '0 2 * * *', 'select public.dauer_nachziehen()');
