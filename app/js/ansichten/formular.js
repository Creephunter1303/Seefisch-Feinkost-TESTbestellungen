// Neue Bestellung / Bestellung bearbeiten – eine Aufgabe pro Bildschirm.
// Eingaben werden laufend als Entwurf gesichert (Zurück-Taste, Absturz, Funkloch).

import { h, toast, vibrieren } from '../ui.js';
import { lesen, schreiben, loeschen, geraeteId } from '../speicher.js';
import { heuteIso, plusTage, VORLAUF_TAGE, TAGE_LANG, wochentag, wochenstart, tagMonat, datumKurz, datumVoll, uhrzeit } from '../datum.js';
import { vorbelegterMarkt, marktnamenDerAnsicht, marktFinden, termine, tageText, maerkteNachFahrzeug, findetStatt, istSondertermin, faelltAus, istSonderAnsicht } from '../logik.js';
import { bestellungPruefen, MAX_LAENGE, MAX_ORT } from '../pruefung.js';
import { Verbindungsfehler } from '../daten/fehler.js';
import { demoStreifen, unterKopf, namensGitter } from '../komponenten.js';

const ENTWURF = 'entwurf';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PFLICHTFELDER = ['markt', 'datum', 'kunde', 'bestellung', 'mitarbeiter'];
const TERMINE_ANFANGS = 6;

/** Bestell-ID entsteht schon auf dem Tablet – so legt erneutes Senden nichts doppelt an. */
export function neueBestellId() {
  const zahlen = new Uint8Array(8);
  crypto.getRandomValues(zahlen);
  return 'B-' + Array.from(zahlen, (n) => ALPHABET[n % ALPHABET.length]).join('');
}

function leereFelder() {
  return { id: neueBestellId(), markt: '', sonder: false, datum: '', abweichend: false, kunde: '', bestellung: '', kontakt: '', kommentar: '', mitarbeiter: '' };
}

function hatInhalt(f) {
  return !!(f.kunde || f.bestellung || f.kontakt || f.kommentar);
}

/** Ein Entwurf kann veraltet sein: Markt umbenannt, Abholtag inzwischen vorbei. */
function bereinigen(f, konfig) {
  // Sonderabholung: der Ort ist frei getippt (kein Markt der Tabelle), das Datum frei wählbar.
  if (f.sonder) {
    f.abweichend = false;
    if (f.datum && f.datum < heuteIso()) f.datum = '';
    if (f.mitarbeiter && !konfig.mitarbeiter.includes(f.mitarbeiter)) f.mitarbeiter = '';
    return f;
  }
  f.sonder = false;
  if (f.markt && !marktFinden(konfig, f.markt)) { f.markt = ''; f.datum = ''; }
  if (f.datum && f.datum < heuteIso()) f.datum = '';
  if (f.mitarbeiter && !konfig.mitarbeiter.includes(f.mitarbeiter)) f.mitarbeiter = '';
  // „Abweichend" gilt nur, solange der Tag wirklich kein Markttag ist (z. B. Sondertermin inzwischen eingetragen).
  const m = marktFinden(konfig, f.markt);
  f.abweichend = !!(f.abweichend && f.datum && m && !findetStatt(m, f.datum));
  return f;
}

function zustandBauen(modus, felder, wiederhergestellt, original) {
  return {
    modus, felder, original, wiederhergestellt,
    beruehrt: {}, versucht: false, sendet: false, fehlgeschlagen: false, meldung: null,
    weitereMaerkte: false, weitereTermine: false,
    // Abweichendes Datum: Eingabefeld offen? / Wert im Feld / Fehler dazu; Rückfrage vor dem Speichern.
    datumEingabe: false, datumEntwurf: '', datumEingabeFehler: '', bestaetigen: false, bestaetigt: false,
  };
}

export function formularNeuStarten(app) {
  const z = app.zustand;
  const e = lesen(ENTWURF);
  if (e && e.modus === 'neu' && e.felder && hatInhalt(e.felder)) {
    return zustandBauen('neu', bereinigen({ ...leereFelder(), ...e.felder }, z.konfig), e.zeit, null);
  }
  const f = leereFelder();
  f.markt = vorbelegterMarkt(z.konfig, z.ansicht) || '';
  f.sonder = istSonderAnsicht(z.ansicht);   // Ansicht „Sonderabholung" → gleich als Sonderabholung beginnen
  return zustandBauen('neu', f, null, null);
}

export function formularBearbeitenStarten(app, b) {
  const z = app.zustand;
  const e = lesen(ENTWURF);
  if (e && e.modus === 'bearbeiten' && e.felder && e.felder.id === b.id) {
    return zustandBauen('bearbeiten', bereinigen({ ...e.felder }, z.konfig), e.zeit, b);
  }
  const f = {
    id: b.id, markt: b.markt, sonder: !!b.sonder, datum: b.datum, abweichend: true, kunde: b.kunde, bestellung: b.bestellung,
    kontakt: b.kontakt || '', kommentar: b.kommentar || '', mitarbeiter: '',
  };
  return zustandBauen('bearbeiten', bereinigen(f, z.konfig), null, b);
}

function entwurfSichern(fo) {
  schreiben(ENTWURF, { modus: fo.modus, felder: fo.felder, zeit: new Date().toISOString() });
}

function pruefen(app) {
  const fo = app.zustand.formular;
  return bestellungPruefen(fo.felder, app.zustand.konfig, { heute: heuteIso(), bearbeiten: fo.modus === 'bearbeiten' });
}

// ---------- Zeichnen ----------

export function formularZeichnen(app) {
  const z = app.zustand;
  const fo = z.formular;
  const neu = fo.modus === 'neu';
  const kopf = unterKopf(app, neu ? 'Neue Bestellung' : 'Bestellung bearbeiten', { zurueckText: 'Abbrechen' });
  bandSetzen(app, kopf);
  const wurzel = h('div', { class: 'bs bs-formular' },
    app.istDemo && demoStreifen(),
    kopf,
    h('div', { class: 'inhalt schmal formular' },
      fo.wiederhergestellt && h('div', { class: 'meldung info', id: 'entwurf-hinweis' },
        h('span', null, 'Entwurf von ' + uhrzeit(fo.wiederhergestellt) + ' Uhr wiederhergestellt.'),
        h('button', { type: 'button', class: 'knopf klein', onclick: () => entwurfVerwerfen(app) }, 'Verwerfen')),
      !neu && h('div', { class: 'meldung info' },
        h('span', null, 'Du bearbeitest die Bestellung von ', h('strong', null, fo.original.kunde), '.')),
      abschnittMarkt(app),
      abschnittDatum(app),
      textFeld(app, 'kunde', 'Kunde', { platzhalter: 'Name des Kunden', gross: 'words' }),
      textFeld(app, 'bestellung', 'Bestellung', { mehrzeilig: true, hinweis: 'eine Zeile pro Artikel', platzhalter: 'z. B.\n1 Räucheraal, ca. 500 g\n2 Makrelen geräuchert' }),
      textFeld(app, 'kontakt', 'Kontakt', { hinweis: 'optional · ab 50 € empfohlen', platzhalter: 'Telefon oder E-Mail' }),
      textFeld(app, 'kommentar', 'Kommentar', { hinweis: 'optional', mehrzeilig: true, platzhalter: 'Besonderheiten, Abholzeit …' }),
      abschnittMitarbeiter(app),
      h('div', { id: 'formular-meldung' }, meldungElement(fo)),
      h('div', { id: 'abweichend-frage' }, frageElement(app)),
      h('button', { type: 'button', class: 'knopf betont breit speichern-knopf', id: 'speichern-knopf', hidden: fo.bestaetigen, onclick: () => speichern(app) },
        speichernInhalt(fo))));
  // Fehler-/OK-Markierungen nach dem Einhängen setzen.
  queueMicrotask(() => PFLICHTFELDER.concat(['kontakt', 'kommentar']).forEach((n) => feldStatus(app, n)));
  return wurzel;
}

// Kein Sternchen für Pflichtfelder: freiwillige Felder tragen „optional“ im Hinweis.
function feldTitel(text, { hinweis = null, fuer = null } = {}) {
  return h(fuer ? 'label' : 'div', { class: 'feld-titel', for: fuer },
    h('span', null, text),
    hinweis && h('span', { class: 'feld-hinweis' }, hinweis),
    h('span', { class: 'ok-marke', 'aria-hidden': 'true' }, '✓'));
}

function abschnittMarkt(app) {
  const z = app.zustand;
  const fo = z.formular;
  const k = z.konfig;
  const eigeneNamen = z.ansicht.typ === 'alle' ? [] : marktnamenDerAnsicht(k, z.ansicht);
  // Märkte, die das Fahrzeug nur an einem Sondertermin anfährt, zählen auch zu den eigenen.
  if (z.ansicht.typ === 'fahrzeug') {
    k.maerkte.forEach((m) => {
      if (!eigeneNamen.includes(m.name) && Object.values(m.fahrzeugAm || {}).includes(z.ansicht.wert)) eigeneNamen.push(m.name);
    });
  }
  const eigene = k.maerkte.filter((m) => eigeneNamen.includes(m.name));
  const rest = k.maerkte.filter((m) => !eigeneNamen.includes(m.name));
  const zeigeRest = !eigene.length || fo.weitereMaerkte;
  // Eingeklappt, aber ein anderer Markt ist gewählt (z. B. beim Bearbeiten): den trotzdem zeigen.
  const gewaehlt = (m) => !fo.felder.sonder && fo.felder.markt === m.name;
  const sichtbarRest = zeigeRest ? rest : rest.filter(gewaehlt);

  const knopf = (m) => h('button', {
    type: 'button',
    class: 'auswahl' + (gewaehlt(m) ? ' gewaehlt' : ''),
    'aria-pressed': gewaehlt(m) ? 'true' : 'false',
    onclick: () => marktWaehlen(app, m.name),
  }, h('span', { class: 'auswahl-titel' }, (gewaehlt(m) ? '✓ ' : '') + m.name), h('small', null, tageText(m)));

  // Weitere Märkte nach Fahrzeug gruppiert, damit man nicht 13 Knöpfe absuchen muss.
  const gruppen = maerkteNachFahrzeug(k, sichtbarRest).flatMap(([fahrzeug, maerkte]) => [
    h('div', { class: 'gruppe-titel' }, fahrzeug),
    h('div', { class: 'auswahl-gitter' }, maerkte.map(knopf)),
  ]);

  return h('div', { class: 'feld', id: 'abschnitt-markt' },
    feldTitel('Markt'),
    eigene.length > 0 && h('div', { class: 'gruppe-titel' }, z.ansicht.typ === 'markt' ? 'Markt der aktuellen Ansicht' : 'Märkte von ' + z.ansicht.wert),
    eigene.length > 0 && h('div', { class: 'auswahl-gitter' }, eigene.map(knopf)),
    gruppen,
    eigene.length > 0 && (zeigeRest || rest.length > sichtbarRest.length) && h('button', {
      type: 'button', class: 'mehr-knopf',
      onclick: () => { fo.weitereMaerkte = !fo.weitereMaerkte; abschnittNeu(app, 'markt'); if (!fo.weitereMaerkte) abschnittZeigen('markt'); },
    }, zeigeRest ? '▴ Weniger Märkte anzeigen' : '▾ Andere Märkte anzeigen (' + (rest.length - sichtbarRest.length) + ')'),
    sonderAbschnitt(app),
    h('div', { class: 'feld-fehler', id: 'fehler-markt' }));
}

/**
 * Sonderabholung (z. B. in der Halle oder zu Hause, auch Sonntag/Montag): kein Markt aus der Tabelle,
 * stattdessen ein frei getippter Ort und ein frei gewähltes Datum. Die Bestellung ist sonst ganz normal.
 */
function sonderAbschnitt(app) {
  const fo = app.zustand.formular;
  const an = fo.felder.sonder === true;
  return h('div', { class: 'sonder-block' },
    h('div', { class: 'gruppe-titel' }, 'Sonderabholung'),
    h('button', {
      type: 'button',
      class: 'auswahl sonder-waehlen' + (an ? ' gewaehlt' : ''),
      'aria-pressed': an ? 'true' : 'false',
      onclick: () => sonderWaehlen(app),
    },
      h('span', { class: 'auswahl-titel' }, (an ? '✓ ' : '') + 'Sonderabholung'),
      h('small', null, an ? 'Ort und Tag selbst eintragen' : 'z. B. Halle oder Zuhause · jeder Tag')),
    an && ortFeld(app));
}

function ortFeld(app) {
  const fo = app.zustand.formular;
  const eingabe = h('input', {
    id: 'feld-ort', class: 'eingabe', type: 'text', maxlength: MAX_ORT, autocomplete: 'off', autocapitalize: 'words',
    enterkeyhint: 'done', placeholder: 'Ort, z. B. Halle oder Zuhause', 'aria-label': 'Ort der Abholung', value: fo.felder.markt,
  });
  eingabe.addEventListener('input', () => {
    fo.felder.markt = eingabe.value;
    entwurfSichern(fo);
    feldStatus(app, 'markt');
  });
  eingabe.addEventListener('blur', () => {
    if (eingabe.value.trim()) fo.beruehrt.markt = true;
    feldStatus(app, 'markt');
  });
  eingabe.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); eingabe.blur(); } });
  return h('div', { class: 'ort-feld' },
    h('label', { class: 'gruppe-titel', for: 'feld-ort' }, 'Wo wird abgeholt?'),
    eingabe);
}

function sonderWaehlen(app) {
  const fo = app.zustand.formular;
  const an = fo.felder.sonder === true;
  fo.felder.sonder = !an;
  fo.felder.markt = '';
  fo.felder.datum = '';          // bewusst neu wählen – ein Markttag von vorhin passt hier nicht
  fo.felder.abweichend = false;
  fo.beruehrt.markt = false;
  fo.beruehrt.datum = false;
  fo.weitereTermine = false;
  fo.datumEingabe = false;
  fo.datumEingabeFehler = '';
  entwurfSichern(fo);
  abschnittNeu(app, 'markt');
  abschnittNeu(app, 'datum');
  if (fo.felder.sonder) { const feld = document.getElementById('feld-ort'); if (feld) feld.focus(); }
}

function marktWaehlen(app, name) {
  const fo = app.zustand.formular;
  const m = marktFinden(app.zustand.konfig, name);
  fo.felder.markt = name;
  fo.felder.sonder = false;
  fo.beruehrt.markt = true;
  // Termin passt nicht zum neuen Markt → leeren, aber nicht rot markieren: rot erst beim Speichern.
  if (fo.felder.datum && m && !findetStatt(m, fo.felder.datum)) { fo.felder.datum = ''; fo.beruehrt.datum = false; }
  fo.felder.abweichend = false;
  fo.weitereTermine = false;
  fo.datumEingabe = false;
  entwurfSichern(fo);
  abschnittNeu(app, 'markt');
  abschnittNeu(app, 'datum');
}

/** Nach dem Einklappen nicht irgendwo weiter unten im Formular stehen bleiben. */
function abschnittZeigen(name) {
  const el = document.getElementById('abschnitt-' + name);
  const kopf = document.querySelector('.kopf');
  const oben = el ? el.getBoundingClientRect().top - (kopf ? kopf.offsetHeight : 0) - 8 : 0;
  if (oben < 0) window.scrollBy(0, oben);
}

/** Abholtag einer Sonderabholung: freies Datum, auch Sonntag oder Montag. Gilt sofort bei „change". */
function sonderDatumFeld(app) {
  const fo = app.zustand.formular;
  const heute = heuteIso();
  const eingabe = h('input', {
    type: 'date', id: 'feld-sonderdatum', class: 'eingabe', min: heute, max: plusTage(heute, VORLAUF_TAGE), value: fo.felder.datum,
    'aria-label': 'Abholtag der Sonderabholung',
  });
  eingabe.addEventListener('change', () => {
    const t = eingabe.value;
    fo.datumEingabeFehler = '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) fo.datumEingabeFehler = 'Bitte ein Datum wählen.';
    else if (t < heute) fo.datumEingabeFehler = 'Das Datum liegt in der Vergangenheit.';
    else if (t > plusTage(heute, VORLAUF_TAGE)) fo.datumEingabeFehler = 'Höchstens 2 Monate im Voraus.';
    else { fo.felder.datum = t; fo.felder.abweichend = false; fo.beruehrt.datum = true; entwurfSichern(fo); }
    abschnittNeu(app, 'datum');
  });
  return [
    eingabe,
    fo.felder.datum && h('p', { class: 'sonder-datum-text' }, datumVoll(fo.felder.datum)),
    fo.datumEingabeFehler && h('div', { class: 'feld-fehler' }, fo.datumEingabeFehler),
  ];
}

function abschnittDatum(app) {
  const fo = app.zustand.formular;
  if (fo.felder.sonder) {
    return h('div', { class: 'feld', id: 'abschnitt-datum' },
      feldTitel('Abholtag', { hinweis: 'jeder Tag möglich, auch Sonntag oder Montag' }),
      sonderDatumFeld(app),
      h('div', { class: 'feld-fehler', id: 'fehler-datum' }));
  }
  const m = marktFinden(app.zustand.konfig, fo.felder.markt);
  let inhalt;
  if (!m) {
    inhalt = h('div', { class: 'feld-leer' }, 'Bitte zuerst oben den Markt antippen.');
  } else {
    const heute = heuteIso();
    const alle = termine(m, heute, plusTage(heute, VORLAUF_TAGE));
    // Ausfalltage bleiben sichtbar (gesperrt, „fällt aus") – sonst fragt man sich, wo der Samstag geblieben ist.
    (m.ausfall || []).forEach((t) => { if (t >= heute && faelltAus(m, t) && !alle.includes(t)) alle.push(t); });
    alle.sort();
    // Beim Bearbeiten: bisherigen Termin anbieten, auch wenn er außerhalb des Zeitfensters liegt.
    // Ebenso ein von Hand eingetragenes abweichendes Datum – an seiner Stelle in der Reihenfolge.
    if (fo.felder.datum && !alle.includes(fo.felder.datum)) { alle.push(fo.felder.datum); alle.sort(); }
    const index = alle.indexOf(fo.felder.datum);
    // Eingeklappt: die ersten Termine, dazu ein schon gewählter späterer Termin.
    const sichtbar = fo.weitereTermine ? alle
      : alle.slice(0, TERMINE_ANFANGS).concat(index >= TERMINE_ANFANGS ? [alle[index]] : []);
    inhalt = [
      h('div', { class: 'auswahl-gitter termine' }, sichtbar.map((t) => terminKnopf(app, t))),
      alle.length > TERMINE_ANFANGS && h('button', {
        type: 'button', class: 'mehr-knopf',
        onclick: () => {
          fo.weitereTermine = !fo.weitereTermine;
          if (!fo.weitereTermine) fo.datumEingabe = false;
          abschnittNeu(app, 'datum');
          if (!fo.weitereTermine) abschnittZeigen('datum');
        },
      }, fo.weitereTermine ? '▴ Weniger Termine anzeigen'
        : '▾ Weitere Termine anzeigen (bis ' + datumKurz(alle[alle.length - 1]) + ')'),
      // Sicherheitsnetz: Markt findet ausnahmsweise an einem anderen Tag statt und steht nicht in der Liste.
      (fo.weitereTermine || alle.length <= TERMINE_ANFANGS) && !fo.datumEingabe && h('button', {
        type: 'button', class: 'mehr-knopf',
        onclick: () => {
          fo.datumEingabe = true;
          fo.datumEntwurf = fo.felder.abweichend ? fo.felder.datum : '';
          fo.datumEingabeFehler = '';
          abschnittNeu(app, 'datum');
          const feld = document.getElementById('feld-abweichend');
          if (feld) feld.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
      }, 'Abweichendes Datum eintragen …'),
      fo.datumEingabe && abweichendEingabe(app, m),
    ];
  }
  return h('div', { class: 'feld', id: 'abschnitt-datum' },
    feldTitel('Abholtag', { hinweis: m ? 'nur Markttage von ' + m.name : null }),
    inhalt,
    h('div', { class: 'feld-fehler', id: 'fehler-datum' }));
}

function terminKnopf(app, t) {
  const fo = app.zustand.formular;
  const gewaehlt = fo.felder.datum === t;
  const m = marktFinden(app.zustand.konfig, fo.felder.markt);
  // Von Hand eingetragener Tag außerhalb der Markttage: rot, damit er nicht für einen normalen Termin gehalten wird.
  const abweichend = gewaehlt && !!m && !findetStatt(m, t);
  if (!abweichend && m && faelltAus(m, t)) {
    return h('button', { type: 'button', class: 'auswahl termin faellt-aus', disabled: true },
      h('span', { class: 'auswahl-titel' }, TAGE_LANG[wochentag(t)]),
      h('small', null, tagMonat(t)),
      h('small', { class: 'aus' }, 'fällt aus'));
  }
  // Kunden sagen „diese Woche Samstag" / „nächste Woche Samstag" – darum immer der Wochentag
  // (nicht „Morgen") und ein Fähnchen für heute, diese bzw. nächste Woche. „Heute" warnt davor,
  // versehentlich den heutigen Tag statt denselben Tag nächste Woche zu wählen.
  const heute = heuteIso();
  const woche = wochenstart(heute);
  const marke = abweichend ? 'abweichend' : t === heute ? 'heute' : wochenstart(t) === woche ? 'diese Woche' : wochenstart(t) === plusTage(woche, 7) ? 'nächste Woche' : null;
  return h('button', {
    type: 'button',
    class: 'auswahl termin' + (gewaehlt ? ' gewaehlt' : '') + (abweichend ? ' abweichend' : '') + (m && istSondertermin(m, t) ? ' sonder' : ''),
    'aria-pressed': gewaehlt ? 'true' : 'false',
    onclick: () => {
      if (abweichend) return; // bleibt gewählt; ändern über einen anderen Termin oder „Abweichendes Datum"
      fo.felder.datum = t;
      fo.felder.abweichend = false;
      fo.datumEingabe = false;
      fo.beruehrt.datum = true;
      entwurfSichern(fo);
      abschnittNeu(app, 'datum');
    },
  },
    marke && h('span', { class: 'termin-marke' + (abweichend ? ' rot' : marke === 'nächste Woche' ? ' naechste' : '') }, marke),
    h('span', { class: 'auswahl-titel' }, (gewaehlt ? '✓ ' : '') + TAGE_LANG[wochentag(t)]),
    h('small', null, tagMonat(t)),
    m && istSondertermin(m, t) && h('small', { class: 'sonder' }, 'Sondertermin'));
}

/** Eingabe für einen Tag außerhalb der Markttage – das gewählte Datum gilt sofort (kein „Übernehmen"). */
function abweichendEingabe(app, m) {
  const fo = app.zustand.formular;
  const heute = heuteIso();
  const eingabe = h('input', {
    type: 'date', id: 'feld-abweichend', class: 'eingabe', min: heute, max: plusTage(heute, VORLAUF_TAGE), value: fo.datumEntwurf,
  });
  // „change" kommt erst, wenn das Datum vollständig gewählt ist (Kalender bestätigt bzw. Feld fertig getippt).
  eingabe.addEventListener('change', () => {
    if (!eingabe.value) return;
    fo.datumEntwurf = eingabe.value;
    abweichendUebernehmen(app, m);
  });
  return h('div', { class: 'abweichend-eingabe' },
    h('label', { class: 'abweichend-titel', for: 'feld-abweichend' }, 'Abweichendes Datum'),
    h('p', { class: 'abweichend-text' }, 'Nur wenn ' + m.name + ' ausnahmsweise an einem anderen Tag stattfindet.'),
    h('div', { class: 'abweichend-zeile' }, eingabe),
    h('div', { class: 'feld-fehler' }, fo.datumEingabeFehler));
}

function abweichendUebernehmen(app, m) {
  const fo = app.zustand.formular;
  const t = fo.datumEntwurf;
  const heute = heuteIso();
  let fehler = '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) fehler = 'Bitte ein Datum wählen.';
  else if (t < heute) fehler = 'Das Datum liegt in der Vergangenheit.';
  else if (t > plusTage(heute, VORLAUF_TAGE)) fehler = 'Höchstens 2 Monate im Voraus.';
  else if ([0, 1].includes(wochentag(t))) fehler = 'Sonntag und Montag sind nicht möglich.';
  fo.datumEingabeFehler = fehler;
  if (!fehler) {
    const normal = findetStatt(m, t);
    fo.felder.datum = t;
    fo.felder.abweichend = !normal;
    fo.beruehrt.datum = true;
    fo.datumEingabe = false;
    entwurfSichern(fo);
    if (normal) toast(datumKurz(t) + ' ist ein normaler Markttag von ' + m.name + ' – als normaler Termin gewählt.');
  }
  abschnittNeu(app, 'datum');
}

/** Text für Band und Rückfrage, solange ein abweichender Tag gewählt ist – sonst null. */
function abweichendInfo(app) {
  const fo = app.zustand.formular;
  if (!fo || !fo.felder.abweichend || !fo.felder.datum) return null;
  return { tag: fo.felder.datum, markt: fo.felder.markt };
}

/** Rotes Band unter der Kopfleiste (bleibt beim Scrollen sichtbar). */
function bandSetzen(app, kopf = document.querySelector('.bs-formular .kopf.unter')) {
  if (!kopf) return;
  const info = abweichendInfo(app);
  let band = kopf.querySelector('.abweichend-band');
  kopf.classList.toggle('mit-band', !!info);
  if (!info) { if (band) band.remove(); return; }
  if (!band) { band = h('div', { class: 'abweichend-band', role: 'status' }); kopf.append(band); }
  band.textContent = '⚠ Bestellung für abweichenden Markttag: ' + datumVoll(info.tag) + ' – kein regulärer Markttag von ' + info.markt;
}

/** Rückfrage vor dem Speichern (zweite Sicherung nach dem roten Band). */
function frageElement(app) {
  const fo = app.zustand.formular;
  const info = abweichendInfo(app);
  if (!fo.bestaetigen || !info) return null;
  return h('div', { class: 'abweichend-frage', role: 'alertdialog', 'aria-label': 'Bestellung für abweichenden Markttag' },
    h('p', { class: 'storno-frage' }, 'Bestellung für abweichenden Markttag speichern?'),
    h('p', { class: 'abweichend-text' }, h('strong', null, datumVoll(info.tag)), ' ist kein regulärer Markttag von ', h('strong', null, info.markt), '.'),
    h('div', { class: 'knopf-reihe' },
      h('button', {
        type: 'button', class: 'knopf',
        onclick: () => {
          fo.bestaetigen = false;
          frageAktualisieren(app);
          const el = document.getElementById('abschnitt-datum');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
      }, 'Zurück – Datum ändern'),
      h('button', {
        type: 'button', class: 'knopf rot',
        onclick: () => { fo.bestaetigen = false; fo.bestaetigt = true; frageAktualisieren(app); speichern(app); },
      }, 'Ja, für ' + datumKurz(info.tag) + ' speichern')));
}

function frageAktualisieren(app) {
  const fo = app.zustand.formular;
  if (!abweichendInfo(app)) fo.bestaetigen = false;
  const ziel = document.getElementById('abweichend-frage');
  if (ziel) ziel.replaceChildren(...[frageElement(app)].filter(Boolean));
  const knopf = document.getElementById('speichern-knopf');
  if (knopf) knopf.hidden = fo.bestaetigen;
}

function textFeld(app, name, titel, { mehrzeilig = false, hinweis = null, platzhalter = '', gross = 'sentences' }) {
  const fo = app.zustand.formular;
  const attrs = {
    id: 'feld-' + name, class: 'eingabe', name, placeholder: platzhalter, maxlength: MAX_LAENGE[name],
    autocomplete: 'off', autocapitalize: gross, value: fo.felder[name],
  };
  const eingabe = mehrzeilig ? h('textarea', { ...attrs, rows: 3 }) : h('input', { ...attrs, type: 'text', enterkeyhint: 'next' });
  eingabe.addEventListener('input', () => {
    fo.felder[name] = eingabe.value;
    entwurfSichern(fo);
    feldStatus(app, name);
  });
  eingabe.addEventListener('blur', () => {
    if (eingabe.value.trim()) fo.beruehrt[name] = true;
    feldStatus(app, name);
  });
  if (!mehrzeilig) {
    // Enter springt ins nächste Feld statt versehentlich zu speichern.
    eingabe.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const felder = [...document.querySelectorAll('.formular .eingabe')];
      const naechstes = felder[felder.indexOf(eingabe) + 1];
      if (naechstes) naechstes.focus(); else eingabe.blur();
    });
  }
  return h('div', { class: 'feld', id: 'abschnitt-' + name },
    feldTitel(titel, { hinweis, fuer: 'feld-' + name }),
    eingabe,
    h('div', { class: 'feld-fehler', id: 'fehler-' + name }));
}

function abschnittMitarbeiter(app) {
  const z = app.zustand;
  const fo = z.formular;
  return h('div', { class: 'feld', id: 'abschnitt-mitarbeiter' },
    feldTitel(fo.modus === 'neu' ? 'Wer nimmt die Bestellung auf?' : 'Wer ändert die Bestellung?'),
    namensGitter(z.konfig.mitarbeiter, fo.felder.mitarbeiter, (n) => {
      fo.felder.mitarbeiter = n;
      fo.beruehrt.mitarbeiter = true;
      entwurfSichern(fo);
      abschnittNeu(app, 'mitarbeiter');
    }),
    h('div', { class: 'feld-fehler', id: 'fehler-mitarbeiter' }));
}

const ABSCHNITTE = { markt: abschnittMarkt, datum: abschnittDatum, mitarbeiter: abschnittMitarbeiter };

/** Einen Abschnitt neu aufbauen, ohne das restliche Formular (und die Tastatur) anzufassen. */
function abschnittNeu(app, name) {
  const alt = document.getElementById('abschnitt-' + name);
  if (!alt) return;
  alt.replaceWith(ABSCHNITTE[name](app));
  feldStatus(app, name);
  if (name === 'datum' || name === 'markt') {
    // Anderer Tag oder Markt: Band anpassen, eine frühere Bestätigung gilt nicht mehr.
    const fo = app.zustand.formular;
    fo.bestaetigen = false;
    fo.bestaetigt = false;
    bandSetzen(app);
    frageAktualisieren(app);
  }
  if (app.zustand.formular.versucht) meldungAktualisieren(app);
}

/** Fehlertext und ✓-Marke eines Felds aktualisieren. */
function feldStatus(app, name) {
  const fo = app.zustand.formular;
  if (!fo) return;
  const el = document.getElementById('abschnitt-' + name);
  const fehlerEl = document.getElementById('fehler-' + name);
  if (!el || !fehlerEl) return;
  const fehler = pruefen(app)[name];
  const zeigen = fehler && (fo.versucht || fo.beruehrt[name]) ? fehler : '';
  el.classList.toggle('fehlerhaft', !!zeigen);
  el.classList.toggle('ok', !fehler && !!String(fo.felder[name] || '').trim());
  fehlerEl.textContent = zeigen;
}

function meldungElement(fo) {
  if (!fo.meldung) return null;
  return h('div', { class: 'meldung ' + fo.meldung.art, role: 'alert' }, fo.meldung.text);
}

function meldungAktualisieren(app) {
  const fo = app.zustand.formular;
  // Hinweis „markierte Angaben ergänzen" verschwindet, sobald alles stimmt.
  if (fo.meldung && fo.meldung.pruefung && !Object.keys(pruefen(app)).length) fo.meldung = null;
  const ziel = document.getElementById('formular-meldung');
  if (ziel) ziel.replaceChildren(...[meldungElement(fo)].filter(Boolean));
}

function speichernInhalt(fo) {
  if (fo.sendet) return [h('span', { class: 'dreher', 'aria-hidden': 'true' }), ' Wird gespeichert …'];
  if (fo.fehlgeschlagen) return '↻ Erneut senden';
  return fo.modus === 'neu' ? 'Bestellung speichern' : 'Änderungen speichern';
}

function speichernKnopfAktualisieren(fo) {
  const k = document.getElementById('speichern-knopf');
  if (!k) return;
  k.disabled = fo.sendet;
  k.replaceChildren(...[].concat(speichernInhalt(fo)).map((x) => (typeof x === 'string' ? document.createTextNode(x) : x)));
}

function unveraendert(fo) {
  const o = fo.original;
  const f = fo.felder;
  return o && !!f.sonder === !!o.sonder && ['markt', 'datum', 'kunde', 'bestellung', 'kontakt', 'kommentar']
    .every((n) => String(f[n] || '').trim() === String(o[n] || '').trim());
}

async function speichern(app) {
  const z = app.zustand;
  const fo = z.formular;
  if (fo.sendet) return; // Schutz gegen Doppel-Tippen

  if (fo.modus === 'bearbeiten' && unveraendert(fo)) {
    loeschen(ENTWURF);
    app.zurueck();
    toast('Keine Änderungen – nichts gespeichert.');
    return;
  }

  const fehler = pruefen(app);
  if (Object.keys(fehler).length) {
    fo.versucht = true;
    fo.meldung = { art: 'fehler', text: '⚠ Bitte die markierten Angaben ergänzen.', pruefung: true };
    PFLICHTFELDER.concat(['kontakt', 'kommentar']).forEach((n) => feldStatus(app, n));
    meldungAktualisieren(app);
    vibrieren([60, 40, 60]);
    const erstes = document.querySelector('.feld.fehlerhaft');
    if (erstes) erstes.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // Abweichender Markttag: erst nach ausdrücklicher Bestätigung senden.
  if (fo.felder.abweichend && !fo.bestaetigt) {
    fo.bestaetigen = true;
    fo.meldung = null;
    meldungAktualisieren(app);
    frageAktualisieren(app);
    vibrieren([60, 40, 60]);
    const frage = document.getElementById('abweichend-frage');
    if (frage) frage.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  fo.sendet = true;
  fo.meldung = null;
  speichernKnopfAktualisieren(fo);
  meldungAktualisieren(app);

  // Fahrzeug, auf das dieses Tablet eingestellt ist: Das Backend trägt es beim abweichenden Markttag als Sondertermin ein.
  const fahrzeug = z.standard && z.standard.typ === 'fahrzeug' ? z.standard.wert : '';
  const daten = { ...fo.felder, tablet: app.tabletName(), geraet: geraeteId(), fahrzeug };
  try {
    if (fo.modus === 'neu') {
      const b = await app.speichernNeu(daten);
      loeschen(ENTWURF);
      z.formular = null;
      app.navigieren('bestaetigung', { bestaetigung: b }, { ersetzen: true });
    } else {
      await app.speichernAenderung(daten);
      loeschen(ENTWURF);
      z.formular = null;
      app.zurueck();
      toast('✓ Änderungen gespeichert.');
    }
  } catch (e) {
    fo.sendet = false;
    fo.fehlgeschlagen = e instanceof Verbindungsfehler;
    fo.meldung = {
      art: 'fehler',
      text: e instanceof Verbindungsfehler
        ? '⚠ Nicht gespeichert – ' + e.message + ' Deine Eingaben sind noch da. Bitte Verbindung prüfen und „Erneut senden" tippen.'
        : '⚠ Nicht gespeichert: ' + e.message,
    };
    speichernKnopfAktualisieren(fo);
    meldungAktualisieren(app);
    vibrieren([60, 40, 60]);
    const ziel = document.getElementById('formular-meldung');
    if (ziel) ziel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function entwurfVerwerfen(app) {
  const z = app.zustand;
  loeschen(ENTWURF);
  z.formular = z.formular.modus === 'neu' ? formularNeuStarten(app) : formularBearbeitenStarten(app, z.formular.original);
  app.render();
  toast('Entwurf verworfen.');
}
