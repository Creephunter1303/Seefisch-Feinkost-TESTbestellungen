-- Nachtlauf je Bereich (Uhrzeit wie bisher).
select cron.unschedule('dauerbestellungen');
select cron.schedule('dauerbestellungen-test', '0 2 * * *', 'select test.dauer_nachziehen()');
select cron.schedule('dauerbestellungen-live', '0 2 * * *', 'select live.dauer_nachziehen()');
