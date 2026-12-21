# Backend einrichten – Klick für Klick (ca. 15 Minuten)

Das Backend ist ein Google-Apps-Script, das direkt an der Tabelle „Fisch-Bestellungen" hängt.
Es liefert der Tablet-App die Daten und schreibt Bestellungen, Protokoll und Kalendertermine.

Alles mit **dem Google-Konto** machen, dem die Tabelle und der Kalender „Bestellungen" gehören.

## 0. Vorher (falls noch nicht erledigt)

- Tabelle → **Teilen** → Allgemeiner Zugriff → **Eingeschränkt**.
- Alte v3-Web-App abschalten: im **alten** Apps-Script-Projekt (v3) → **Bereitstellen** →
  **Bereitstellungen verwalten** → Bereitstellung auswählen → **Archivieren**.

## 1. Skript in die Tabelle einfügen

1. Tabelle „Fisch-Bestellungen" öffnen → Menü **Erweiterungen → Apps Script**.
   Es öffnet sich ein neuer Tab mit dem Skript-Editor.
   ⚠ Meldung **„Datei kann derzeit nicht geöffnet werden"**? Das passiert, wenn im Browser mehrere
   Google-Konten angemeldet sind. Dann: **Inkognito-Fenster** öffnen, nur mit dem Konto anmelden,
   dem die Tabelle gehört, Tabelle öffnen und noch einmal **Erweiterungen → Apps Script**.
   (Ein „normal" unter script.google.com angelegtes Projekt lässt sich nicht nachträglich an die
   Tabelle hängen – das Skript muss über dieses Menü entstehen.)
2. Oben links auf „Unbenanntes Projekt" klicken → Namen **Bestell-App 2.0** eingeben → Umbenennen.
3. Links die Datei **Code.gs** anklicken, den gesamten Inhalt löschen und durch diesen Code ersetzen:
   https://raw.githubusercontent.com/Creephunter1303/Seefisch-Feinkost-bestellungen/main/backend/Code.gs
   (Link öffnen → alles markieren → kopieren → im Editor einfügen).
4. Links auf das **Zahnrad (Projekteinstellungen)** → Haken bei
   **„Manifestdatei appsscript.json im Editor anzeigen"**.
5. Zurück zum Editor (links „< >"), Datei **appsscript.json** öffnen, Inhalt ersetzen durch:
   https://raw.githubusercontent.com/Creephunter1303/Seefisch-Feinkost-bestellungen/main/backend/appsscript.json
6. Oben auf **Speichern** (Disketten-Symbol).

## 2. Einrichten und Berechtigungen erteilen

1. Zum Tab mit der **Tabelle** wechseln und die Seite **neu laden**.
   Nach ein paar Sekunden erscheint oben das Menü **„Bestell-App"**.
2. **Bestell-App → Einrichten / prüfen**.
3. Google fragt nach Berechtigungen: **Fortfahren** → Konto wählen → bei „Google hat diese App
   nicht überprüft" auf **Erweitert** → **„Zu Bestell-App 2.0 (unsicher) wechseln"** → **Zulassen**.
   (Das ist normal bei eigenen Skripten – es ist dein eigenes Skript.)
4. Danach noch einmal **Bestell-App → Einrichten / prüfen**. Ein Fenster zeigt die Prüfung,
   im Blatt **„Tablets"** stehen jetzt Schlüssel für jedes Tablet.
5. Im Blatt **„Einstellungen"** bei **Admin-PIN** (Spalte B) eine 4-stellige PIN eintragen.

## 3. Als Web-App bereitstellen

1. Im Skript-Editor oben rechts **Bereitstellen → Neue Bereitstellung**.
2. Beim Zahnrad neben „Typ auswählen" → **Web-App**.
3. Beschreibung: `Bestell-App` · **Ausführen als: Ich** · **Zugriff: Jeder**
   (⚠ nicht „Jeder mit Google-Konto" – sonst müssten die Tablets sich bei Google anmelden).
4. **Bereitstellen** → ggf. Berechtigungen wie oben bestätigen.
5. Die **Web-App-URL** kopieren (endet auf `/exec`).
6. In der Tabelle, Blatt **„Einstellungen"**, bei **Web-App-Adresse** (Spalte B) einfügen.
7. **Bestell-App → Einrichten / prüfen** – jetzt sollte überall ✓ stehen.

## 4. Erstes Tablet einrichten

1. Blatt **„Tablets"**, Spalte **D**: Der Einrichtungs-Link für das Tablet (z. B. Seico).
2. Den Link aufs Tablet bringen (z. B. per E-Mail an dich selbst) und **in Chrome** öffnen.
3. Die App meldet „Verbunden mit der Google-Tabelle" → Fahrzeug antippen.
   Der gelbe Prototyp-Streifen ist weg – ab jetzt sind es echte Daten.
4. War die App schon auf dem Startbildschirm installiert: danach einfach wieder von dort öffnen.
5. **iPhone/iPad mit App auf dem Home-Bildschirm:** Die Home-Bildschirm-App hat einen eigenen
   Speicher und übernimmt die Verbindung aus Safari **nicht**. Dann: Link kopieren → App vom
   Home-Bildschirm öffnen → Zahnrad (Einstellungen) → **Einrichtungs-Link einfügen** →
   „Aus Zwischenablage einfügen" → **Verbinden**. (Geht auch direkt auf dem Willkommen-Bildschirm.)

## Tablets verwalten

| Aufgabe | So geht's |
|---|---|
| Tablet sperren (verloren/gestohlen) | Blatt „Tablets" → Spalte **Aktiv** auf **Nein**. Wirkt sofort (spätestens nach 10 Minuten). |
| Neuen Schlüssel vergeben | In die Zeile des Tablets klicken → **Bestell-App → Neuen Schlüssel für markiertes Tablet**. Danach Tablet mit dem neuen Link (Spalte D) neu einrichten. |
| Weiteres Tablet | Neue Zeile mit Namen → **Einrichten / prüfen** erzeugt Schlüssel und Link. |
| Tablet abmelden (zurück zu Beispieldaten) | Auf dem Tablet: Zahnrad → **Tablet abmelden (Admin-PIN)**. Ist das Tablet gesperrt, geht es ohne PIN. |
| Gesperrtes Gerät / neuer Schlüssel | Neuen Link (Spalte D) öffnen oder in der App ins Feld **Einrichtungs-Link einfügen** kopieren – das Feld erscheint bei gesperrtem Gerät automatisch. |
| Wann war ein Tablet zuletzt online? | Spalte **Zuletzt gesehen**. |
| Kalender aus-/einschalten | Blatt „Einstellungen" → Kalender-Spiegelung **Ja/Nein**. |
| Wann kommt der Termin in den Kalender? | Etwa **1–2 Minuten** nach dem Speichern (das Tablet wartet nicht darauf). Bis dahin steht im Blatt „Bestellungen", Spalte **Kalender-Abgleich**, „wartet". |
| Kalender-Fehler | Spalte **Kalender-Abgleich** zeigt „Fehler (n/5): …". Nach 5 Versuchen hört das Skript auf. Ursache beheben (z. B. Kalender-Name im Blatt „Einstellungen"), dann **Bestell-App → Kalender jetzt abgleichen**. |
| Alte Bestellungen archivieren | Blatt „Einstellungen" → **Archivieren nach Tagen** eine Zahl eintragen (z. B. **60**). Dann wandern Bestellungen, deren Abholtag länger zurückliegt, jede Nacht ins Blatt **„Archiv"** (nichts wird gelöscht). **Nein** = aus. Sofort: **Bestell-App → Alte Bestellungen jetzt archivieren**. |
| Bestell-Mails (Übersicht für den Einkauf) | Siehe unten **„Bestell-Mails"**. |
| Markt fällt aus / findet an einem anderen Tag statt | Siehe unten **„Sondertermine"**. |
| Märkte, Fahrzeuge, Mitarbeiter | Blatt „Konfiguration" wie bisher – die Tablets übernehmen es beim nächsten Aktualisieren. |

## Bestell-Mails

Das Skript schickt zu festen Zeiten eine Mail mit allen **offenen** Bestellungen eines Zeitraums
(alle Fahrzeuge und Märkte zusammen, sortiert nach Abholtag). Eingestellt wird im Blatt **„Bestell-Mails"** –
eine Zeile pro Mail:

| Spalte | Bedeutung | Beispiel |
|---|---|---|
| Versand-Tag | An welchem Wochentag die Mail kommt | `Mo` |
| Uhrzeit | Ab wann (die Mail kommt bis zu 10 Minuten später) | `8:00` |
| Abholtage von / bis | Welche Abholtage drinstehen. Ab dem Versandtag gezählt, der Versandtag selbst zählt mit. | `Mo` / `Sa` |
| Empfänger | Eine oder mehrere Mail-Adressen, mit Komma getrennt | `a@…, b@…` |
| Aktiv | **Nein** = Zeile ruht | `Ja` |
| Zuletzt gesendet / Ergebnis | Schreibt das Skript selbst (z. B. „7 Bestellung(en) an 2 Empfänger" oder ⚠ mit Grund) | |

Beispiele: **So** · 18:00 · **Mo–Sa** = am Sonntag die ganze kommende Woche.
**Mi** · 8:00 · **Do–Sa** = mittwochs, was bis Samstag noch ansteht.

- **Weitere Mail:** einfach eine Zeile darunter ergänzen. **Abschalten:** Aktiv = Nein.
- **Ausprobieren:** in die Zeile klicken → **Bestell-App → Bestell-Mail testen (markierte Zeile, nur an mich)**.
  Die Test-Mail geht nur an dein eigenes Google-Konto.
- Die Mails kommen von deinem Google-Konto (Absendername „Seefisch Bestellungen").
  Landet die erste im Spam: dort „Kein Spam" wählen.

## Sondertermine

Märkte, die ausnahmsweise **ausfallen**, **vorgezogen** werden oder **zusätzlich** stattfinden (z. B. vor
Weihnachten), trägst du im Blatt **„Sondertermine"** ein – eine Zeile pro Ausnahme:

| Spalte | Was eintragen |
|---|---|
| **Markt** | Markt aus der Auswahlliste (genau wie im Blatt „Konfiguration"). |
| **Fällt aus am** | Datum, an dem der Markt **nicht** stattfindet, z. B. `26.12.2026`. Leer lassen, wenn nichts ausfällt. |
| **Findet statt am** | Datum, an dem der Markt **ausnahmsweise** stattfindet, z. B. `23.12.2026`. Leer lassen, wenn es nur ein Ausfall ist. |
| **Notiz** | Nur für dich, z. B. „Weihnachten vorgezogen". |
| **Fahrzeug** | Nur wenn an dem Sondertermin ein **anderes Fahrzeug** fährt als üblich: aus der Liste wählen. Leer = wie üblich. Gilt für „Findet statt am". |

- **Verlegt:** beide Datumsspalten ausfüllen. **Nur Ausfall:** nur „Fällt aus am". **Zusatzmarkt:** nur „Findet statt am".
- Im Formular der App ist der Ausfalltag bei den Abholtagen grau und gesperrt („fällt aus"), der neue Tag erscheint
  als hellgelbe Kachel mit dem Vermerk **„Sondertermin"**. Auf der Startseite steht der Markt am neuen Tag – bei dem
  Fahrzeug, das du eingetragen hast.
- Die Tablets übernehmen eine Änderung beim nächsten Aktualisieren – auch wenn du Zeilen löschst. (Sollte ein gelöschter Termin doch noch auftauchen: einmal **Bestell-App → Einrichten / prüfen** ausführen.)
- Bestellungen, die schon für einen Ausfalltag eingetragen sind, bleiben stehen und tragen in der App den roten
  Hinweis **„⚠ abweichender Markttag"** – bitte mit dem Kunden klären und über „Bearbeiten" verlegen.
- Vergangene Zeilen stören nicht, du kannst sie stehen lassen oder löschen.
- Prüfen: **Bestell-App → Einrichten / prüfen** nennt die Zahl der kommenden Sondertermine und meldet Zeilen mit
  unbekanntem Markt oder unlesbarem Datum.

**Wenn die Liste einmal nicht gepflegt ist:** Im Formular unter „Weitere Termine anzeigen" gibt es den Knopf
**„Abweichendes Datum eintragen …"**. Damit lässt sich jeder Tag von Dienstag bis Samstag wählen. Die App zeigt dann
oben ein rotes Band „Bestellung für abweichenden Markttag" und fragt beim Speichern noch einmal nach.

Nach dem Speichern **trägt das Tablet den Tag selbst als Sondertermin ein**: neue Zeile mit Markt, Datum, dem Fahrzeug,
auf das das Tablet eingestellt ist, und der Notiz „vom Tablet … eingetragen". Ab dann bieten alle Tablets den Tag
als Sondertermin an. War es ein Versehen: Zeile löschen (die Bestellung trägt danach wieder den roten Hinweis
„⚠ abweichender Markttag"). Stimmt das Fahrzeug nicht: in der Zeile ändern.

## Reservefahrzeug (z. B. Anhänger zu Weihnachten)

Für Tage, an denen ein zusätzlicher Wagen oder Anhänger einen Markt übernimmt – ohne dass er dauerhaft oben in der
Fahrzeug-Auswahl steht.

1. Blatt **„Konfiguration"**: in die Spalte **Fahrzeug** eine eigene Zeile **„Anhänger"** – **ohne** Markt und **ohne** Tage.
2. Blatt **„Sondertermine"**: pro Tag eine Zeile – **Markt**, **Findet statt am** (z. B. 23.12.2026), **Fahrzeug = Anhänger**.
   An diesem Tag gehört der Markt zum Anhänger; das Tablet des üblichen Wagens zeigt ihn dann nicht.
3. **Fertig.** Der Anhänger erscheint oben in der Auswahl von selbst **14 Tage vor** seinem ersten Termin
   (mit den Tagen, z. B. „nur 19.12., 23.12.") und verschwindet nach dem letzten Termin wieder.
   Nächstes Jahr: einfach neue Sondertermine mit „Anhänger" eintragen.

- Bestellungen nimmst du wie immer über den **Markt** auf – auch schon früher als 14 Tage vorher.
- Als Standard-Ansicht eines Tablets wird der Anhänger nicht angeboten (er ist ja nur zeitweise da).
- **Bestell-App → Einrichten / prüfen** listet jedes Reservefahrzeug mit seinen Tagen – so fallen Tippfehler auf.

## Sonderabholung (z. B. in der Halle oder zu Hause, auch Sonntag/Montag)

Für Ware, die ausnahmsweise bei euch abgeholt wird – an einem Tag, an dem kein Markt ist. **In der Tabelle musst du nichts anlegen.**

**So legt ein Tablet eine Sonderabholung an**
1. **Neue Bestellung** → ganz unten bei den Märkten steht der Abschnitt **Sonderabholung**. Antippen.
2. **Wo wird abgeholt?** – Ort frei eintippen, z. B. „Halle" oder „Zuhause". (Der Name darf nicht wie ein Markt heißen.)
3. **Abholtag** – Datum frei wählen, auch Sonntag oder Montag (heute bis 2 Monate voraus).
4. Kunde, Bestellung, Mitarbeiter wie immer → **Bestellung speichern**.

**Was du danach siehst**
- In der Bestelltabelle steht der Ort in der Spalte **Markt**, dazu in Spalte **Z „Sonderabholung"** ein „Ja" (legt „Einrichten / prüfen" an – einmal ausführen).
- In der App: eigene Überschrift mit dem Ort und der Marke **SONDERABHOLUNG**. In **Alle Märkte** erscheint sie am jeweiligen Tag; Sonntag/Montag bekommen dafür eine eigene Kachel in der Wochenleiste.
- Oben bei der Wagenauswahl gibt es die Kachel **Sonderabholung** – aber nur, wenn in den **nächsten 14 Tagen** eine ansteht (nicht stornierte). Danach verschwindet sie wieder.
- **Kalender:** Termin „Bestellung: Kunde – Sonderabholung · Halle" am Abholtag.
- **Bestell-Mails:** Die Sonderabholung steht mit in der Mail, wenn ihr Abholtag im Zeitraum der Zeile liegt – mit dem Ort. **Wichtig:** Sonntag/Montag nur, wenn „Abholtage von/bis" der Zeile sie einschließen (Beispiel bisher Mo–Sa → Sonntag fehlt). Für Sonntag die Zeile auf „bis So" stellen oder eine eigene Zeile anlegen.
- Keine Dauerbestellung und kein Sondertermin: Eine Sonderabholung ändert nichts an den Markttagen.

## Paketnummern (Weihnachten)

Für die Weihnachtswoche kann jede Bestellung eine **Paketnummer** bekommen (Zahl von 1 bis 999). Sie steht dann auf
allen Tablets groß in einer eigenen Spalte **links im Zettel** („PAKET 12").

**Einschalten (für alle Tablets):** Blatt **„Einstellungen"** → **Paketnummern** auf **Ja**. Die Tablets übernehmen
das beim nächsten Aktualisieren (spätestens nach 3 Minuten, sofort mit Tippen auf den grünen Punkt).
**Ausschalten:** wieder **Nein**. Die Nummern verschwinden aus der App, bleiben aber in der Tabelle stehen
(Spalten **„Paketnummer"** und **„Paketnummer von"**, ganz rechts im Blatt „Bestellungen") und sind beim nächsten
Einschalten wieder da.

**Wer darf eintragen?** Blatt **„Einstellungen"** → **Paketnummern nur mit PIN**:
- **Ja** (Standard): nur an Tablets, die mit der Admin-PIN freigeschaltet sind (Schritt 1 unten).
- **Nein**: an **allen** Tablets ohne PIN – Schritt 1 entfällt. Wer einträgt, muss trotzdem seinen Namen antippen.

**Eintragen nur an Tablets, an denen gepackt wird** (bei „nur mit PIN = Ja“):
1. Am Tablet: Zahnrad (Einstellungen) → Abschnitt **Paketnummern** → **Eintragen freischalten (Admin-PIN)** → PIN eingeben.
   (Der Abschnitt erscheint nur, wenn der Schalter in der Tabelle auf „Ja" steht.)
2. Auf der Startseite hat jeder Zettel jetzt links das Feld **„PAKET +"** → antippen → Nummer tippen →
   unten antippen, **wer** die Nummer einträgt (Pflicht) → **„Paket 12 speichern"**. Ändern: auf die Nummer tippen,
   wieder mit Namen. **„Nummer entfernen"** löscht sie (auch mit Namen).
3. Ist die Nummer am selben Abholtag schon vergeben, erscheint ein gelber Hinweis mit dem anderen Kunden –
   speichern geht trotzdem (z. B. wenn zwei Bestellungen bewusst in ein Paket kommen).
4. Nach dem Packen: Einstellungen → **Eintragen an diesem Tablet ausschalten** (ohne PIN).

- Ohne Netz wird die Nummer sofort angezeigt und nachgeschickt (wie „Abgeholt").
- Die Suche (Lupe) findet eine Bestellung auch über die Paketnummer: einfach „12" eingeben.
- Wer die Nummer zuletzt eingetragen oder geändert hat, steht in der Spalte **„Paketnummer von"** und in der
  Detailansicht der App. Jede Änderung steht außerdem im Blatt **„Protokoll"** („Paketnummer 12",
  „Paketnummer entfernt") mit Mitarbeiter und Tablet.
- Von Hand in der Tabelle eintragen geht auch – nur ganze Zahlen von 1 bis 999 werden angezeigt.

## Dauerbestellung (jede Woche)

Ein Kunde holt jede Woche dasselbe ab? Dann wird seine Bestellung zur **Dauerbestellung** – das darf nur, wer die
Admin-PIN kennt.

**Einrichten in der App:**
1. Bestellung antippen (Detailansicht) → ganz unten den grauen Textlink **„🔒 Dauerbestellung …"** antippen.
2. Admin-PIN eingeben → **„Jede Woche wiederholen"**.
3. Auf dem Zettel steht jetzt oben rechts im blauen Feld ein **oranger Kringelpfeil**.

**Was dann passiert:** Nachts um 3 Uhr am Abholtag legt die Tabelle die Bestellung für **eine Woche später** an –
egal ob sie abgeholt, offen oder storniert ist. Gleicher Markt, Kunde, Ware, Kontakt und Kommentar; als Mitarbeiter
steht „Dauerbestellung". Fällt der Markt an dem Tag aus (Blatt „Sondertermine"), nimmt sie den Termin eine Woche später.

- **Diese Woche kommt der Kunde nicht:** die eine Bestellung ganz normal stornieren – die nächste Woche kommt trotzdem.
- **Ändern** (z. B. andere Ware): die neueste Bestellung bearbeiten – ab da wird der neue Stand kopiert.
- **Beenden:** Detailansicht → **„Dauerbestellung …"** → PIN → **„Dauerbestellung beenden"**. Schon angelegte
  Bestellungen bleiben stehen (bei Bedarf stornieren).
- In der Tabelle (Blatt „Bestellungen", ganz rechts): Spalte **„Dauerbestellung"** = „jede Woche" (leer = normale
  Bestellung), Spalte **„Folgebestellung"** = Bestell-ID der schon angelegten nächsten Woche. Steht dort etwas, wird
  nichts mehr kopiert – so entsteht nichts doppelt. Von Hand „jede Woche" eintragen geht auch.
- Sofort statt nachts: Menü **Bestell-App → Dauerbestellungen jetzt nachziehen**.
- Jeder Schritt steht im Blatt **„Protokoll"** („Dauerbestellung eingerichtet", „… angelegt", „… beendet").

## Wenn ich später neuen Code schicke

1. Code wie in Schritt 1 ersetzen und **Speichern**.
2. Zum Tab mit der **Tabelle** → Seite neu laden → **Bestell-App → Einrichten / prüfen**.
   Fragt Google nach neuen Berechtigungen: wie in Schritt 2 **Zulassen**, danach
   **Einrichten / prüfen** noch einmal.
3. Im Skript-Editor **Bereitstellen → Bereitstellungen verwalten** → Stift-Symbol →
   Version: **Neue Version** → **Bereitstellen**. Die Web-App-Adresse bleibt gleich.

⚠ **Nicht** „Neue Bereitstellung" wählen und die alte archivieren: Das ergibt eine **neue Adresse**,
und alle Tablets verlieren die Verbindung. Dann neue Adresse ins Blatt „Einstellungen" und jedes
Gerät noch einmal über seinen Link (Spalte D) einrichten.
