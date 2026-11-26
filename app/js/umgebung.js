// Läuft diese App als Testversion? Entschieden wird einmal in index.html (erster Teil der Adresse enthält „test").
// Die Testversion liegt unter derselben Internetadresse wie die echte App und bekommt deshalb
// einen eigenen Speicher – sonst würde sie Verbindung (Tabelle!) und Einstellungen der echten App übernehmen.
export const TEST = document.documentElement.dataset.umgebung === 'test';
