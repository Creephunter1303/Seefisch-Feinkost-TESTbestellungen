// Datenquelle Supabase (Function „bestellungen", supabase/functions/bestellungen) – gleiche Schnittstelle wie das
// Google-Skript, deshalb nur andere Texte. Vorerst nur in der Testversion (siehe linkPruefen in index.js).

import { AppsScriptDaten } from './appsscript.js';

export const SUPABASE_ADRESSE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/bestellungen$/;

export class SupabaseDaten extends AppsScriptDaten {
  constructor(verbindung) {
    super(verbindung);
    this.istSupabase = true;
  }
}
