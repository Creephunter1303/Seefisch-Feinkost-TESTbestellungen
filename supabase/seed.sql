-- Erfundene Beispieldaten für die Testversion. Mehrfach ausführbar, überschreibt nichts.
insert into test."TEST_fahrzeuge" (name) values ('Seico'), ('Borco Neu'), ('Borco Alt'), ('Anhänger') on conflict do nothing;
insert into test."TEST_maerkte" (name, tage, fahrzeug, reihenfolge) values
  ('REWE Groß Ilsede', 'Di', 'Seico', 10),
  ('Stadtmarkt Celle', 'Mi, Sa', 'Borco Neu', 20),
  ('Stadtmarkt Wolfsburg', 'Mi, Sa', 'Seico', 30),
  ('Ölsburg E-Center', 'Do', 'Borco Alt', 40),
  ('Uetze', 'Do', 'Seico', 50),
  ('Stederdorf', 'Do', 'Borco Neu', 60),
  ('Vorsfelde Wolfsburg', 'Fr', 'Borco Alt', 70),
  ('Celle Weststadt', 'Fr', 'Seico', 80),
  ('Groß Schwülper', 'Fr', 'Borco Neu', 90),
  ('Isenbüttel', 'Fr', 'Seico', 100),
  ('Hildesheim', 'Sa', 'Borco Alt', 110)
on conflict do nothing;
insert into test."TEST_mitarbeiter" (name, reihenfolge) values
  ('Test-Anna', 10), ('Test-Ben', 20), ('Test-Clara', 30) on conflict do nothing;

-- „live" bekommt nur Fahrzeuge und Märkte: keine Mitarbeiter, keine Tablets, keine PIN.
insert into live.fahrzeuge (name) select name from test."TEST_fahrzeuge" on conflict do nothing;
insert into live.maerkte (name, tage, fahrzeug, reihenfolge) select name, tage, fahrzeug, reihenfolge from test."TEST_maerkte" on conflict do nothing;
