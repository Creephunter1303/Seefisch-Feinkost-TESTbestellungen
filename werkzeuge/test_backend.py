#!/usr/bin/env python3
"""Test-Server, der die Schnittstelle von backend/Code.gs nachbildet – nur zum Testen am Mac.

Aufruf:  python3 werkzeuge/test_backend.py     (läuft auf http://127.0.0.1:8766/)
Dann in der App (python3 werkzeuge/server.py) öffnen:
  http://127.0.0.1:8765/#api=http%3A%2F%2F127.0.0.1%3A8766%2F&k=TESTSCHLUESSEL-NUR-LOKAL
Daten liegen nur im Speicher. Admin-PIN: 4711. Tablet „Seico".
Schalter „Paketnummern" umschalten: http://127.0.0.1:8766/?paket=an  bzw.  ?paket=aus
„Paketnummern nur mit PIN": ?paketpin=an  bzw.  ?paketpin=aus
Nachtlauf der Dauerbestellungen sofort ausführen: http://127.0.0.1:8766/?dauer=nachziehen
"""
import random
import datetime as dt
import hashlib
import http.server
import json

SCHLUESSEL = {"TESTSCHLUESSEL-NUR-LOKAL": "Seico", "GESPERRT-TESTSCHLUESSEL": None}
PIN = "4711"
KONFIG = {
    "mitarbeiter": ["Test-Anna", "Test-Ben"],
    "fahrzeuge": ["Seico", "Borco Neu", "Borco Alt"],
    "maerkte": [
        {"name": "REWE Groß Ilsede", "tage": [2], "fahrzeug": "Seico"},
        {"name": "Stadtmarkt Celle", "tage": [3, 6], "fahrzeug": "Borco Neu"},
        {"name": "Stadtmarkt Wolfsburg", "tage": [3, 6], "fahrzeug": "Seico"},
        {"name": "Uetze", "tage": [4], "fahrzeug": "Seico"},
        {"name": "Hildesheim", "tage": [6], "fahrzeug": "Borco Alt"},
    ],
    "paketnummern": True,
    "paketPin": True,
}
BESTELLUNGEN = {}
PROTOKOLL = []


def jetzt():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def heute():
    return dt.date.today().isoformat()


def leer(id_, **felder):
    b = {"id": id_, "datum": "", "markt": "", "kunde": "", "bestellung": "", "kontakt": "", "kommentar": "",
         "status": "offen", "erfasstVon": "", "erfasstAm": jetzt(), "erfasstUeber": "", "geaendertVon": "",
         "geaendertAm": "", "abgeholtAm": "", "storniertVon": "", "storniertAm": "", "paket": "", "paketVon": "",
         "dauer": False, "folge": "", "sonder": False}
    b.update(felder)
    return b


def reserve_einrichten():
    """Reservefahrzeug wie im Blatt „Konfiguration" ohne Markt/Tage + Sondertermine mit Fahrzeug „Anhänger":
    Hildesheim in 3 Tagen (in der Auswahl sichtbar) und in 20 Tagen; „Reserve fern" nur in 20 Tagen (noch unsichtbar)."""
    t = dt.date.today()
    nah, fern = (t + dt.timedelta(days=3)).isoformat(), (t + dt.timedelta(days=20)).isoformat()
    hild = next(m for m in KONFIG["maerkte"] if m["name"] == "Hildesheim")
    uetze = next(m for m in KONFIG["maerkte"] if m["name"] == "Uetze")
    hild["zusatz"] = [nah, fern]
    hild["fahrzeugAm"] = {nah: "Anhänger", fern: "Anhänger"}
    uetze["zusatz"] = [fern]
    uetze["fahrzeugAm"] = {fern: "Reserve fern"}
    KONFIG["reserve"] = [{"name": "Anhänger", "tage": [nah, fern]}, {"name": "Reserve fern", "tage": [fern]}]


def startdaten():
    t = dt.date.today()
    for i in range(1, 8):
        d = t + dt.timedelta(days=i - 1)
        wt = (d.weekday() + 1) % 7  # Python: Mo=0 → JS: So=0
        for m in KONFIG["maerkte"]:
            if wt in m["tage"]:
                id_ = "B-TEST%04d" % (len(BESTELLUNGEN) + 1)
                BESTELLUNGEN[id_] = leer(id_, datum=d.isoformat(), markt=m["name"], kunde="Testkunde %d" % (len(BESTELLUNGEN) + 1),
                                         bestellung="1 kg Testfisch\n2 Probe-Makrelen", erfasstVon="Test-Anna", erfasstUeber="Seico")


def sonder_einrichten():
    """Zwei Sonderabholungen zum Ausprobieren: Halle am nächsten Sonntag, Zuhause am nächsten Montag."""
    t = dt.date.today()
    for ort, wt, kunde in (("Halle", 6, "Freund Jonas"), ("Zuhause", 0, "Nachbarin")):  # Python: So=6, Mo=0
        d = t + dt.timedelta(days=1)
        while d.weekday() != wt:
            d += dt.timedelta(days=1)
        id_ = "B-SOND%04d" % (len(BESTELLUNGEN) + 1)
        BESTELLUNGEN[id_] = leer(id_, datum=d.isoformat(), markt=ort, kunde=kunde, bestellung="2 Lachs ganz",
                                 erfasstVon="Test-Anna", erfasstUeber="Seico", sonder=True)


def pruefen(a):
    for f in ("markt", "datum", "kunde", "bestellung", "mitarbeiter"):
        if not str(a.get(f, "")).strip():
            raise ValueError("Bitte alle Pflichtangaben ausfüllen.")
    if a["mitarbeiter"] not in KONFIG["mitarbeiter"]:
        raise ValueError("Unbekannter Mitarbeiter: " + a["mitarbeiter"])
    m = next((x for x in KONFIG["maerkte"] if x["name"] == a["markt"]), None)
    sonder = a.get("sonder") is True
    if sonder:
        if m:
            raise ValueError("„" + a["markt"] + "“ ist ein Markt. Für eine Sonderabholung bitte einen anderen Ort eintragen.")
        if len(a["markt"]) > 60:
            raise ValueError("Der Ort ist zu lang (höchstens 60 Zeichen).")
    elif not m:
        raise ValueError("Unbekannter Markt: " + a["markt"])
    d = dt.date.fromisoformat(a["datum"])
    if not sonder and (d.weekday() + 1) % 7 not in m["tage"] and a["datum"] not in m.get("zusatz", []) and a.get("abweichend") is not True:
        raise ValueError("Das Datum passt nicht zu den Markttagen.")
    if d < dt.date.today():
        raise ValueError("Das Datum liegt in der Vergangenheit.")


def dauer_nachziehen():
    """Wie dauerNachziehen_ in Code.gs: Abholtag heute oder früher, noch keine Folgebestellung → Kopie eine Woche später."""
    n = 0
    for b in list(BESTELLUNGEN.values()):
        if not b.get("dauer") or b.get("folge") or b["datum"] > heute():
            continue
        d = dt.date.fromisoformat(b["datum"]) + dt.timedelta(days=7)
        while d < dt.date.today():
            d += dt.timedelta(days=7)
        id_ = "B-" + "".join(random.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8))
        BESTELLUNGEN[id_] = leer(id_, datum=d.isoformat(), markt=b["markt"], kunde=b["kunde"], bestellung=b["bestellung"],
                                 kontakt=b["kontakt"], kommentar=b["kommentar"], erfasstVon="Dauerbestellung",
                                 erfasstUeber="Dauerbestellung", dauer=True)
        b["folge"] = id_
        PROTOKOLL.append(("Dauerbestellung angelegt", id_, "aus " + b["id"]))
        n += 1
    return n


def bearbeiten(a):
    if a.get("schluessel") not in SCHLUESSEL or SCHLUESSEL[a.get("schluessel")] is None:
        return {"ok": False, "code": "schluessel", "fehler": "Dieses Tablet ist nicht (mehr) freigeschaltet."}
    tablet = SCHLUESSEL[a["schluessel"]]
    aktion = a.get("aktion")
    try:
        if aktion == "laden":
            liste = sorted((b for b in BESTELLUNGEN.values() if b["datum"] >= heute()), key=lambda b: b["id"])
            stand = hashlib.md5(json.dumps([KONFIG, liste], sort_keys=True).encode()).hexdigest()
            antwort = {"ok": True, "stand": stand, "tablet": {"name": tablet}}
            if a.get("stand") == stand:
                antwort["unveraendert"] = True
            else:
                antwort.update(konfig=KONFIG, bestellungen=liste)
            return antwort
        if aktion == "neu":
            if a["id"] in BESTELLUNGEN:
                return {"ok": True, "bestellung": BESTELLUNGEN[a["id"]]}
            pruefen(a)
            b = leer(a["id"], **{k: str(a.get(k, "")).strip() for k in ("datum", "markt", "kunde", "bestellung", "kontakt", "kommentar")},
                     erfasstVon=a["mitarbeiter"], erfasstUeber=tablet, sonder=a.get("sonder") is True)
            BESTELLUNGEN[b["id"]] = b
            PROTOKOLL.append(("Erstellt", b["id"], tablet))
            return {"ok": True, "bestellung": b}
        if aktion == "pin":
            return {"ok": True, "richtig": a.get("pin") == PIN}
        b = BESTELLUNGEN.get(a.get("id"))
        if not b:
            raise ValueError("Diese Bestellung wurde nicht gefunden.")
        if aktion == "aendern":
            if b["status"] == "storniert":
                raise ValueError("Diese Bestellung ist storniert.")
            pruefen(a)
            b.update({k: str(a.get(k, "")).strip() for k in ("datum", "markt", "kunde", "bestellung", "kontakt", "kommentar")})
            b.update(geaendertVon=a["mitarbeiter"], geaendertAm=jetzt(), sonder=a.get("sonder") is True)
        elif aktion == "stornieren":
            if a.get("mitarbeiter") not in KONFIG["mitarbeiter"]:
                raise ValueError("Bitte antippen, wer storniert.")
            b.update(status="storniert", storniertVon=a["mitarbeiter"], storniertAm=jetzt())
        elif aktion == "status":
            if b["status"] == "storniert" and a["status"] == "abgeholt":
                raise ValueError("Die Bestellung wurde inzwischen storniert.")
            if b["status"] == "storniert":
                b.update(storniertVon="", storniertAm="")
            b.update(status=a["status"], abgeholtAm=(a.get("zeit") or jetzt()) if a["status"] == "abgeholt" else "")
        elif aktion == "dauer":
            if a.get("pin") != PIN:
                raise ValueError("Falsche Admin-PIN – Dauerbestellung nicht geändert.")
            an = a.get("an") is True
            b["dauer"] = an
            weitere = []
            folge = b.get("folge")
            while not an and folge and folge in BESTELLUNGEN:
                f = BESTELLUNGEN[folge]
                if f.get("dauer"):
                    f["dauer"] = False
                    weitere.append(f)
                folge = f.get("folge")
            PROTOKOLL.append(("Dauerbestellung " + ("eingerichtet" if an else "beendet"), b["id"], tablet))
            antwort = {"ok": True, "bestellung": b}
            if weitere:
                antwort["weitere"] = weitere
            return antwort
        elif aktion == "paket":
            if not KONFIG["paketnummern"]:
                raise ValueError("Paketnummern sind gerade ausgeschaltet (Tabelle, Blatt „Einstellungen“).")
            roh = str(a.get("paket", "")).strip()
            if roh and not (roh.isdigit() and 1 <= int(roh) <= 999):
                raise ValueError("Paketnummer bitte als Zahl von 1 bis 999.")
            if a.get("mitarbeiter") not in KONFIG["mitarbeiter"]:
                raise ValueError("Bitte antippen, wer die Paketnummer einträgt.")
            nr = int(roh) if roh else ""
            b["paket"] = nr
            b["paketVon"] = a["mitarbeiter"] if nr != "" else ""
            PROTOKOLL.append(("paket %s von %s" % (nr, a["mitarbeiter"]), b["id"], tablet))
            doppelt = [{"kunde": x["kunde"], "markt": x["markt"]} for x in BESTELLUNGEN.values()
                       if nr != "" and x["id"] != b["id"] and x["datum"] == b["datum"] and x.get("paket") == nr and x["status"] != "storniert"]
            antwort = {"ok": True, "bestellung": b}
            if doppelt:
                antwort["doppelt"] = doppelt
            return antwort
        else:
            return {"ok": False, "fehler": "Unbekannte Aktion"}
        PROTOKOLL.append((aktion, b["id"], tablet))
        return {"ok": True, "bestellung": b}
    except ValueError as e:
        return {"ok": False, "fehler": str(e)}


class Handler(http.server.BaseHTTPRequestHandler):
    def _antworten(self, obj):
        daten = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(daten)))
        self.end_headers()
        self.wfile.write(daten)

    def do_GET(self):
        if "paket=an" in self.path or "paket=aus" in self.path:
            KONFIG["paketnummern"] = "paket=an" in self.path
        if "paketpin=an" in self.path or "paketpin=aus" in self.path:
            KONFIG["paketPin"] = "paketpin=an" in self.path
        if "dauer=nachziehen" in self.path:
            PROTOKOLL.append(("Nachtlauf", "", "%d Dauerbestellung(en) angelegt" % dauer_nachziehen()))
        self._antworten({"paketnummern": KONFIG["paketnummern"], **{"ok": True, "info": "Test-Backend läuft", "protokoll": PROTOKOLL[-20:]}})

    def do_POST(self):
        laenge = int(self.headers.get("Content-Length", 0))
        anfrage = json.loads(self.rfile.read(laenge) or b"{}")
        antwort = bearbeiten(anfrage)
        # Wie Code.gs: Messwerte der Schritte (hier nur zum Anschauen ausgedacht).
        antwort["zeit"] = {"server": 900, "schritte": {"start": 150, "tablet": 20, "konfig": 30, "suchen": 200, "schreiben": 350, "protokoll": 150}}
        self._antworten(antwort)


if __name__ == "__main__":
    reserve_einrichten()
    startdaten()
    sonder_einrichten()
    print("Test-Backend auf http://127.0.0.1:8766/  (%d Testbestellungen)" % len(BESTELLUNGEN))
    http.server.ThreadingHTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
