// Datenquelle Supabase (Function „bestellungen-test", supabase/functions/) – gleiche Schnittstelle wie das
// Google-Skript, deshalb nur andere Texte. Vorerst nur in der Testversion (siehe linkPruefen in index.js).

import { AppsScriptDaten } from './appsscript.js';

export const SUPABASE_ADRESSE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/bestellungen-test$/;
// Bis 0.10.2 hieß die Test-Schnittstelle noch „bestellungen" – die Adresse gehört jetzt zum Bereich „live".
export const SUPABASE_ADRESSE_ALT = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/bestellungen$/;

export class SupabaseDaten extends AppsScriptDaten {
  constructor(verbindung) {
    super(verbindung);
    this.istSupabase = true;
  }
}
