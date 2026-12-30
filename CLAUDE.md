# Bestell Software 2.0 – Seefisch-Feinkost

Tablet-App (PWA) für Kundenbestellungen der Verkaufswagen. Löst v3 ab
(Handy-Web-App in `../Bestell Software/` – **nur lesen, nie ändern**).

- `app/` – Oberfläche: reines HTML/CSS/JS (ES-Module), kein Framework, kein Build.
  Lokal starten: `python3 werkzeuge/server.py` → http://localhost:8765 (ohne Zwischenspeicher).
- `app/js/daten/` – austauschbare Datenanbindung (Interface in `index.js`). Schritt 1: `demo.js`
  (Beispieldaten im Browser). Schritt 2: Apps Script.
- `backend/` – Google Apps Script (an die Tabelle gebunden) als JSON-Schnittstelle. Google-Tabelle
  „Fisch-Bestellungen" bleibt Quelle der Wahrheit. Ein Schlüssel **pro Tablet** im Blatt „Tablets"
  (vom Skript erzeugt, Spalte „Aktiv" sperrt); Einstellungen (Kalender „Bestellungen", Admin-PIN,
  Web-App-Adresse) im Blatt „Einstellungen". Anleitung: `docs/backend-einrichten.md`.
- Einrichtungs-Link `…/#api=<…/exec>&k=<Schlüssel>` → App speichert ihn (`sf_verbindung`) und
  nutzt `daten/appsscript.js`; ohne Einrichtung läuft der Prototyp (`daten/demo.js`). Im Prototyp-Modus
  lässt sich der Link auch einfügen (Willkommen + Einstellungen, `ansichten/link-einfuegen.js`) –
  nötig für die iPhone-Home-Bildschirm-App (eigener Speicher).
- Test ohne Google: `python3 werkzeuge/test_backend.py` (bildet die Schnittstelle nach, Port 8766).
  Logik von `Code.gs` selbst: `werkzeuge/backend_test/` (nachgebaute Google-Dienste, läuft mit macOS-`jsc`,
  Aufruf oben in `test.js`) – nach jeder Backend-Änderung laufen lassen und erweitern.
- Backend-Tempo: Tablets/Konfiguration/Einstellungen im CacheService (10 min, `onEdit` und der Auslöser `beiAenderung` – „Bei Änderung", nötig für gelöschte Zeilen – leeren bei
  Hand-Änderung); Antwort ohne erneutes Lesen der Zeile; Suche per TextFinder. Jede Antwort enthält
  `zeit` (Schritte in ms) → App speichert Messwerte (`messung.js`), Einstellungen → „Geschwindigkeit" (eingeklappt, „Messwerte anzeigen").
  Archiv (Blatt „Archiv", Einstellung „Archivieren nach Tagen", Standard „Nein", mind. 14) nachts.
- **Supabase (ab 0.10.0, nur Testversion):** `supabase/` = zweites Backend mit derselben Schnittstelle wie `Code.gs`. `functions/_shared/`
  (`regeln.ts` Prüfregeln, `aktionen.ts` Aktionen, `http.ts`, `start.ts`), `migrations/`, `seed.sql` (nur Erfundenes). App: `daten/supabase.js`;
  `linkPruefen()` nimmt Supabase-Links nur bei `TEST` an. Regeln in `Code.gs` geändert → auch in `regeln.ts`/`aktionen.ts` (Dauerbestellung: SQL
  `dauer_nachziehen`). Protokoll dort ohne Kundennamen und freie Orte. Schlüssel/PIN nur als Hash. Ohne Kalender, Mails, Archiv.
  Unerwarteter Fehler = HTTP 503 → App wiederholt. Test: `deno test -A werkzeuge/supabase_test/`. Anleitung + Befehle: `docs/supabase-einrichten.md`.
  Zwei Bereiche (Schemas, ab 0.10.3): `test` = Function `bestellungen-test`, `live` = Function `bestellungen` (vorbereitet, leer, ohne Tablets/PIN). Tabellen in `test`
  heißen `TEST_…` (Wunsch von Max, damit man sie nie verwechselt). SQL in `aktionen.ts` schreibt `bereich.tabelle`; je Bereich ein eigener Datenbank-Zugang. Tabellen/Funktionen immer in beiden Bereichen ändern.
  Bestell-Mail (vorbereitet, nicht eingeschaltet): `backend/bestell-mail/` = eigenes Google-Skript, holt über Aktion `mail` (eigener Schlüssel,
  SQL `mail_bestellungen`) offene Bestellungen OHNE Kunde/Kontakt/Mitarbeiter. `docs/bestell-mail-einrichten.md`. Regeln wie in `Code.gs` halten.
  Pi-Backup (noch nicht installiert): `werkzeuge/pi_backup/`, Zugang `bestellungen_backup` (nur lesen), neue Tabellen auch in `backup.py` eintragen.
  `docs/pi-backup-einrichten.md`. Nie mit ruuvi-haccp vermischen.
  Nur Projekt `bestellungen-test`, nie Temperaturen/`waagen-export`; nur erfundene Kunden.
- Bestell-Mails: Blatt „Bestell-Mails" (Versand-Tag, Uhrzeit, Abholtage von/bis, Empfänger, Aktiv),
  Zeitauslöser `bestellMailsPruefen` alle 10 min, nur offene Bestellungen, alle Fahrzeuge; Menü-Test nur an
  das eigene Konto. Keine Mail-Adressen ins Repo (Beispielzeilen ohne Empfänger).
- Sondertermine: Blatt „Sondertermine" (Markt, Fällt aus am, Findet statt am, Notiz, Fahrzeug) → Backend hängt an jeden
  Markt `ausfall`/`zusatz` (JJJJ-MM-TT, ab heute) und `fahrzeugAm` (Tag → Fahrzeug, wenn anders als üblich; Ansichten
  und Markt-Kopf nutzen `fahrzeugAm()`); überall `findetStatt()` (`logik.js`) bzw. `marktFindetStatt_`
  statt `tage.includes`. Sicherheitsnetz im Formular: „Abweichendes Datum eintragen …" (nur bei aufgeklappten
  Terminen, Di–Sa) sendet `abweichend: true` – nur damit nimmt das Backend einen Tag außerhalb der Markttage an.
  Sondertermin-Kachel dezent gelb (`.auswahl.termin.sonder`). Das abweichende Datum gilt sofort bei „change" (kein Übernehmen).
  Rot auf Wunsch von Max: Termin-Kachel „ABWEICHEND", Band im Kopf (`.abweichend-band`), Rückfrage vor dem Speichern
  (`.abweichend-frage`). Nach dem Speichern schreibt das Backend den Tag als Zeile ins Blatt „Sondertermine"
  (Fahrzeug = Standard-Ansicht des Tablets, Feld `fahrzeug`; Firmen-Tablet: leer = üblich) und schickt `konfig` +
  `sondertermin: true` mit. Ausfalltage bleiben im Formular als gesperrte Kachel „fällt aus" sichtbar.
  An der Bestellung selbst wird nichts markiert: „⚠ abweichender Markttag" auf Zettel/Detail ergibt sich
  aus Datum + Markt (`istAbweichend`) und gilt so auch für Bestellungen an einem Ausfalltag.
- Reservefahrzeug (ab 0.9.4, z. B. Anhänger): „Konfiguration" Fahrzeug-Spalte ohne Markt/Tage → gültig in „Sondertermine";
  `konfig.reserve` = [{name, tage}] (nur Tage ab heute, `reserveTage_`), NICHT in `konfig.fahrzeuge`. App: `fahrzeugeZurAuswahl()`
  (`logik.js`) zeigt es in der Wagenauswahl, wenn ein Tag in `RESERVE_VORLAUF_TAGE` (14) liegt, Zusatz `reserveText()`;
  Standard-Ansicht/Einrichtung nur feste Fahrzeuge. Einrichten listet Reservefahrzeuge mit Tagen (`reserveNamenLesen_`).
- Sonderabholung (ab 0.9.5): Bestellung mit frei getipptem Ort (in Spalte „Markt") und freiem Datum, Markierung Spalte Z „Sonderabholung" = Ja
  (`SP.SONDER`, `istSonder_`, Bestellung trägt `sonder: true`). Formular: Abschnitt „Sonderabholung" unter den Märkten (`sonderAbschnitt`, `felder.sonder`),
  Ort-Feld + Datumsfeld (jeder Tag); Backend `felderPruefen_`: Ort darf nicht wie ein Markt heißen, max. 60 Zeichen, sonst gleiche Datumsregeln
  (kein Sondertermin, kein `abweichend`). App: `fuerAnsicht` zeigt sie nur in „Alle Märkte" und in der Pseudo-Ansicht `SONDER_FAHRZEUG` („Sonderabholung",
  `fahrzeugeZurAuswahl(konfig, heute, bestellungen)`: nur wenn eine in den nächsten `RESERVE_VORLAUF_TAGE` anliegt, `sonderText`); Markt-Kopf mit Marke
  `.sonder-marke`; Wochenleiste: `wochenTage()` ergänzt Sonntag (vor dem Montag der Woche, gehört wie sonst zur Woche danach) und Montag, wenn dort eine
  Sonderabholung ansteht. Kalender/Mail: `marktAnzeige_` = „Sonderabholung · Ort". Keine Dauerbestellung. Mail-Zeitraum der Zeile bestimmt, ob So/Mo mitkommen.
- Paketnummern (Weihnachten): Einstellung „Paketnummern" (Ja/Nein, Standard Nein) → `konfig.paketnummern`
  (`konfigFuerApp_`, ändert die Prüfsumme); Spalten V „Paketnummer" (1–999, `paketAusZelle_`) und W „Paketnummer von"
  (`paketVon`; `breite_()` liest auch Blätter ohne V/W). Einstellung „Paketnummern nur mit PIN" (Ja/Nein, Standard Ja, `paketPin_` → `konfig.paketPin`; Nein = alle Tablets dürfen eintragen, `app.paketOhnePin()`). Aktion `paket` {id, paket, mitarbeiter} – Mitarbeiter Pflicht
  (auch beim Ändern/Entfernen), nur bei Ja, Antwort `doppelt` (gleiche Nr. am selben Tag, nur Hinweis). App: Eintragen nur mit Freigabe pro Tablet (`sf_paket_eintragen`, Admin-PIN, `pin`-Overlay `ziel: 'paket'`),
  Overlay `paket` (Zifferntasten + `namensGitter`), über die Warteschlange (`art: 'paket'`, offline). Anzeige Variante „L"
  (von Max gewählt): `paketMarke()`/`mitPaket()` = eigene Spalte links über die ganze Zettelhöhe, „PAKET" + Zahl 64 px,
  neutral dunkelblau (keine Signalfarbe); ohne Nummer nur an freigeschalteten Tablets „PAKET +" (Klasse `ohne-nr` –
  nicht `leer`, die ist belegt). Suche findet die Nummer genau (nur bei Ja).
- Dauerbestellung (ab 0.9.0, nur „jede Woche"): Spalten X „Dauerbestellung" (`DAUER_TEXT`, `istDauer_`: enthält „Woche") und
  Y „Folgebestellung" (Bestell-ID der Kopie; gefüllt = nie wieder kopieren). Kopiert wird NUR nachts im Auslöser
  `nachtsArchivieren` (vor dem Archiv, `dauerNachziehen_`): Abholtag ≤ heute und Y leer → Zeile +7 Tage (Ausfall am üblichen
  Wochentag → +7 weiter, nie vor heute), Status egal, Mitarbeiter „Dauerbestellung", Kalender vorgemerkt, ohne Paket.
  Menü „Dauerbestellungen jetzt nachziehen". Aktion `dauer` {id, an, pin} – Admin-PIN prüft das Backend; Beenden leert X
  auch bei den Folgebestellungen der Kette (`weitere`). App: Bestellung trägt `dauer`; oranger Kringelpfeil (`icon('wiederholen')`,
  `--dauer`, `.dauer-marke`) oben rechts in `.ware` (Wunsch von Max, kein Text); Detail: Zeile „Dauerbestellung" + grauer
  Textlink `.dauer-link` ganz unten → `pin`-Overlay `ziel: 'dauer'` → Overlay `dauer` (Einrichten/Beenden). Formular bleibt
  unverändert (Mitarbeiter sollen es nicht sehen). Nur online (keine Warteschlange).
- Desktop-Ansicht (Computer, ab 0.8.0): Entwurf C3 „Ruhige Tage" (`design-vorlage/desktop/entwuerfe.html`, von Max gewählt) in
  `ansichten/desktop.js`. Nur wenn `app.istDesktop()`: Media-Query `(min-width: 1400px) and (hover: hover) and (pointer: fine)`
  (Tablets/Handys: Touch-Hauptzeiger, iPad Pro quer = 1366 px) UND Einstellung `sf_desktop_ansicht` (Standard AUS = Tablet-Ansicht, Einschalten nur mit Admin-PIN `ziel: 'desktop'`; Schalter nur am
  Computer sichtbar). Mitte nur Märkte MIT Bestellungen; links unter dem gewählten Tag alle Märkte des Tages (ohne Bestellung „–“). Links Woche Di–Sa als Karten (nur gewählter Tag zeigt Märkte), ganz unten Karte „Ganze Woche" (KW, `zeitraum: woche` → Mitte = Wochenübersicht wie am Tablet, ← → wechselt dann die Woche), Mitte Tag (`inhaltBauen` aus `liste.js`),
  rechts Detail (`detailPanel`, `app.detailOeffnen`/`detailSchliessen`; Tageswechsel schließt es). Hintergründe abgestuft
  (Leiste #E3E8EE, Mitte #F1F4F7, Detail weiße Karte). Tasten ← → Tag, Esc, ⌘F. Spalten-Scroll bleibt beim Neuzeichnen (`data-scroll`).
- `docs/` – Anleitungen für Max, Deutsch, Klick für Klick.
- **Testumgebung (`docs/testumgebung.md`) – verbindlicher Ablauf:** Jede Änderung zuerst nur `git push test main`
  (Repo `Seefisch-Feinkost-TESTbestellungen`, Remote `test`) und geänderten `Code.gs` von Max nur in die Test-Tabelle
  (Kopie, Kalender aus, Bestell-Mails aus). **`git push origin main` (live) erst nach ausdrücklichem „passt"/„live schalten"
  von Max** – dann Code.gs auch in die echte Tabelle. Nur bei kaputtem Live-Stand nach Rücksprache direkt live (und test mitziehen).
  Technik: erster Pfadteil enthält „test" (ohne Groß/klein; echter Repo-Name darf nie „test" enthalten) →
  `index.html` setzt `data-umgebung="test"` (`js/umgebung.js`, `sw.js`): Speicher-Präfix `sf_test_` statt `sf_`,
  Cache `seefisch-test-`, `manifest-test.webmanifest`, violetter Rahmen `.testrahmen`. Tabellen-Links nie ins Repo.
- Veröffentlichung: GitHub Pages per Actions (`.github/workflows/pages.yml`, Ordner `app/`).
  **Repo ist öffentlich** → keine echten Mitarbeiternamen, keine Tabellen-ID, keine Schlüssel ins Repo.

## Feste Entscheidungen
- UI/Doku Deutsch, Begriffe wie am Wagen (Abholung, Kunde, Markt). UX-Regeln „Ein Blick, ein Tipp":
  Tippflächen ≥ 56 px, Kontraste nach UX-Regeln, Status immer Wort + Zeichen + Farbe.
- Design: **Designvorlage F6 v3 „Schlicht"** (`design-vorlage/`, PNGs + `vorlage.css` inkl. Abschnitte
  v2, v3 und v3.1 „Feste Wochenleiste" mit `design-vorlage/tagesleiste/`) ist verbindlich; Werte 1:1 in `app/app.css` (`alt-v1/`, `alt-v2/` nur zum Vergleich).
  Schriften Barlow / Barlow Condensed (selbst gehostet, `app/schriften/`). Bernstein (`--hinweis-*`,
  `--offline`) nur für Hinweise (fremde Ansicht, offline).
  Farbregel: Dunkelblau gefüllt NUR „Neue Bestellung". Blau = offen / aktive Auswahl,
  Grün = abgeholt (und der Kopf „Bestellung gespeichert"), Rot = storniert und Fehlermeldungen
  (z. B. „Nicht gespeichert – keine Verbindung"). Fehlende Pflichtfelder: roter Rahmen
  (`--rot-punkt`), Hinweis darunter rot + ⚠.
- Startseite (v3): Sync normal grüner Punkt + „Aktuell" (Handy: nur Punkt; Tippen = aktualisieren), sonst Text
  („Offline · Stand 6:42 · 1 wartet", orange).
- Feste Wochenleiste (v3.1): immer Di Mi Do Fr Sa der angezeigten Woche + Wochen-Kachel (KW dieser
  Woche, Tippen = ganze Woche). Heute = Fähnchen `.ist-heute`. `.kein-markt` (kein Markt der Ansicht und
  keine Bestellung an dem Tag) und `.vorbei` (vor heute, unten nur „–") sind deaktiviert. Keine offene
  Bestellung → „–" statt „0 offen". Montag: laufende Woche,
  Sonntag: nächste Woche; gewählt wird heute bzw. der nächste Tag mit Markt (`tagAnpassen`).
- Tagesansicht: waagerecht über die Liste wischen = nächster/vorheriger Tag mit Markt oder Bestellung
  (nicht vor heute, über Wochengrenzen; nur deutliche, schnelle Bewegungen).
- Wischen auf der Wochenleiste: links = nächste Woche, rechts = vorige;
  von der aktuellen Woche bis zur Woche, in der `VORLAUF_TAGE` endet; an der Grenze federt sie zurück,
  Pfeil `.aus`. Danach derselbe Wochentag, sonst der erste mit Markt. Pfeile nur Hinweis (aria-hidden).
- Ansicht „Woche": ohne eigenen Wochenkopf/Kalender („Tag wählen" entfällt – Woche wird oben gewischt).
  Tage mit Markt als Überschrift; darunter nur Märkte MIT Bestellungen; ohne Bestellungen nur die
  Überschrift, kein graues Feld. (Tagesansicht zeigt weiterhin alle Märkte des Tages.)
- Markt ohne Bestellungen: nur der Markt-Kopf, kein graues „Keine Bestellungen"-Feld.
- Markt-Kopf ohne Zähler; Fahrzeug dezent (`.fz`, Lkw + Name, grau): in „Alle Märkte" immer,
  sonst nur bei fremdem Fahrzeug.
- Gelbes Hinweisband im klebenden Kopf bei fremder Ansicht (≠ Standard) und/oder anderer Woche als der
  aktuellen: „Du siehst gerade <Ansicht> · nächste Woche|KW n · Freitag, 23.10.", Knopf „Zurück zu Heute"
  bzw. „Zurück zu <Standard> · Heute" setzt Ansicht, Woche und Tag zurück. Tageswechsel innerhalb der
  aktuellen Woche zeigt kein Band. Handy: Knopf bleibt rechts in derselben Zeile (Schrift 14 px).
  In der Wagenauswahl ebenfalls ein gelbes Band (`.hinweisband.blatt-hinweis`): „Du siehst gerade X" +
  weißer Knopf „Zurück zu <Standard>".
- Offener Zettel auf der Startseite = `zettelSchlicht` (`.zettel-s`): Bestellung, darunter Kunde
  (+ `.kontakt-icon` Hörer bzw. Brief bei „@", wenn Kontakt hinterlegt), Kommentar fett mit Sprechblase,
  „⏳ wird gesendet", rechts `.haken` „Abgeholt?". Kontakt-Text nur in der Detailansicht.
  `.kontakt-icon` fehlt in vorlage.css → Maße aus F6-hochformat.png (Kreis 30 px).
- Erledigtes pro Markt: Einstellung „Erledigte Bestellungen einklappen" (Einstellungen → Anzeige,
  `sf_erledigte_einklappen`, Standard AUS = ausgeklappt, pro Gerät; Einschalten nur mit Admin-PIN (`pin`-Overlay `ziel: 'einklappen'`), Ausschalten frei). AN → eine Zeile `.eingeklappt`
  „● 1 abgeholt ● 1 storniert anzeigen", Aufklappen pro Markt+Tag bis Neuladen/Tageswechsel.
  In der Suche immer ausgeklappt. Unterseiten (Formular, Detail, Bestätigung) noch im alten Zettel-Stil.
- Formular, Abholtag: immer Wochentag (nicht „Morgen"), Fähnchen „HEUTE" bzw. „DIESE WOCHE" (blau)
  oder „NÄCHSTE WOCHE" (hellblau) – nur diese drei; Woche = Kalenderwoche Mo–So.
  Unten nur „Bestellung speichern" (groß, 3-px-Rahmen) – kein zweites Abbrechen, das steht oben links.
  „Weitere Termine anzeigen" / „Andere Märkte anzeigen" lassen sich wieder einklappen („Weniger …");
  eingeklappt bleibt ein schon gewählter Termin/Markt sichtbar.
  Diese „mehr/weniger"-Knöpfe (`.mehr-knopf`) dezent (heller gestrichelt, grauer Text).
  Pflichtfelder ohne Sternchen; freiwillige Felder tragen „optional" im Hinweis.
  Markt gewechselt und Termin passt nicht mehr → Termin leer, aber erst beim Speichern rot.
- Zettel-Typen: offen (weiß, blauer Rahmen), abgeholt (grün), storniert (rot, durchgestrichen,
  bleibt sichtbar). Reihenfolge: offen, abgeholt, storniert. Bestellung ist Freitext (Zeilenumbrüche bleiben).
- Status: offen → abgeholt, dazu storniert. „Abgeholt" = **zwei Tipps** (1. Tipp: Knopf 4 s „Nochmal tippen",
  gedämpftes Grün, gleiche Größe – Startseite `.haken.scharf`; 2. Tipp bestätigt), danach „Rückgängig" auf dem Zettel – ebenfalls
  zwei Tipps – plus 6 s Einblendung (wegwischbar, Rückgängig dort mit einem Tipp), ohne Mitarbeiter (Protokoll: Tablet). „Rückgängig" auf einem
  stornierten Zettel hebt das Storno auf. Neu/Bearbeiten/Stornieren: Mitarbeiter-Auswahl Pflicht.
- Tablet zeigt nur heute + Zukunft (62 Tage). Nicht Abgeholtes bleibt „offen" in der Tabelle.
- „Tablet abmelden" nur mit Admin-PIN (Ausnahme: Tablet gesperrt → zwei Tipps, PIN nicht prüfbar).
  Gesperrt: Start-Fehlerseite und Einstellungen bieten das Feld „Einrichtungs-Link einfügen".
- Alle Tablets haben dieselbe App. Standard-Ansicht beim ersten Start, Ändern nur mit Admin-PIN;
  vorübergehende Ansicht springt am nächsten Tag zurück.
- Kalender-Spiegelung bleibt, per Schalter in der Tabelle abschaltbar. Speichern merkt den Termin nur vor
  (Spalte U „Kalender-Abgleich" = „wartet"); Zeitauslöser `kalenderNachziehen` (jede Minute, von
  „Einrichten / prüfen" angelegt) trägt ein; Fehler „Fehler (n/5): …", Menü „Kalender jetzt abgleichen".
- Keine Geheimnisse im Repo: Server-Adresse + Zugangsschlüssel kommen per Einrichtungs-Link (#-Teil).

## Beim Ändern beachten
- Bei jeder Änderung an `app/`: `VERSION` in `app/sw.js` und `APP_VERSION` in `app/js/version.js`
  erhöhen; neue Dateien in die Liste in `sw.js` eintragen.
- Texte aus Eingaben nie als HTML einfügen – immer `h()` aus `js/ui.js`.
- Formulare nie komplett neu zeichnen (Tastatur/Fokus) – nur Abschnitte (`abschnittNeu`).
