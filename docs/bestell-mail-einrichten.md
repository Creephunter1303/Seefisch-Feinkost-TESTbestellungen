# Bestell-Mail aus Supabase (ohne Namen)

Ein kleines eigenes Google-Skript holt die offenen Bestellungen aus Supabase und verschickt sie wie bisher.
**Zeiten, Abholtage und Empfänger bleiben im Blatt „Bestell-Mails"** der Google-Tabelle.

In der Mail stehen Bestellung, Kommentar, Markt, Tag, Paketnummer und „Dauerbestellung". Kunde, Telefon und Mitarbeiter gibt die Datenbank
dafür gar nicht heraus. **Aber:** Bestellung und Kommentar sind freier Text. Schreibt dort jemand einen Namen hinein, steht er in der Mail.

## Zum Testen (Mails nur an dich)

1. script.google.com → **Neues Projekt**, Name „Bestell-Mail TEST". Inhalt durch `backend/bestell-mail/BestellMail.gs` ersetzen, speichern.
2. Zahnrad **Projekteinstellungen** → Haken bei „Manifestdatei anzeigen", dann `appsscript.json` durch die Datei aus demselben Ordner ersetzen.
3. Supabase → SQL Editor: `select test.mail_link();` → **Run** → ganzen Text kopieren (erscheint nur dieses eine Mal).
4. **Projekteinstellungen → Skripteigenschaften:** `MAIL_LINK` = dieser Text, `TABELLE` = Link der **Test**-Tabelle.
5. Oben Funktion **testMail** wählen → **Ausführen** → Zugriff erlauben. Jede Zeile kommt einmal als Mail an dich, sonst an niemanden.

## Umschalten (erst mit der Live-Umstellung)

1. Wie oben, aber mit `select live.mail_link();` und der echten Tabelle. `testMail` ausführen und ansehen.
2. Im **alten** Skript: Uhr-Symbol **Trigger** → den Trigger `bestellMailsPruefen` löschen. Danach dort nicht mehr „Einrichten / prüfen"
   ausführen, das legt ihn wieder an.
3. Im neuen Skript die Eigenschaft `ALTE_MAILS_AUS` = `ja` eintragen, dann **einschalten** ausführen. Vorher weigert es sich.

**Zurück:** im neuen Skript **ausschalten** ausführen, im alten „Einrichten / prüfen". Doppelt kommt am selben Tag nichts, beide achten auf „Zuletzt gesendet".

## Wenn etwas hakt

Klappt das Senden nicht, steht der Grund im Blatt in der Spalte „Ergebnis", und alle 10 Minuten wird bis Mitternacht neu versucht.
Nach einer Stunde bekommst du eine Warnung per Mail. „Mail-Schlüssel gilt nicht": Punkt 3 und 4 wiederholen.
