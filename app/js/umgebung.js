// Läuft diese App als Testversion? Entschieden wird einmal in index.html (erster Teil der Adresse enthält „test").
import { APP_VERSION } from './version.js';
// Die Testversion liegt unter derselben Internetadresse wie die echte App und bekommt deshalb
// einen eigenen Speicher – sonst würde sie Verbindung (Tabelle!) und Einstellungen der echten App übernehmen.
export const TEST = document.documentElement.dataset.umgebung === 'test';

// Testversion: Versionsnummer gleich im violetten Schild oben („Testversion 0.9.6"), damit man nicht in die Einstellungen muss.
if (TEST) {
  const schild = document.querySelector('.testrahmen span');
  if (schild) schild.textContent = 'Testversion ' + APP_VERSION;
}
