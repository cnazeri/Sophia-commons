// Anthroposophic remedies (owner, 2026-12-02): the same Weleda and WALA list as sophiacommons.org/remedies, bundled
// in the app (src/data/remedies.json, a copy of the website's remedies.json) so it works offline. Names, makers,
// forms, strengths, pack sizes and markets only. STRICT no-advice rule: never show what a remedy is for,
// indications or doses.
import data from '@/data/remedies.json';
import { t } from '@/lib/i18n';

export type Remedy = {
  key: string;
  name: string;
  maker: string;
  forms: string[];
  potencies?: string[];
  packs?: string[];
  markets?: string[];
  source: string;
  verified: string;
  source2?: string;
};

export const MAKERS = ['Weleda', 'WALA'] as const;

// The catalog's form names, mapped to the website's keys ('dilution (drops)' is shown as "Drops")
const FORM_KEYS: Record<string, string> = {
  'globuli': 'globuli', 'dilution (drops)': 'drops', 'ampoules': 'ampoules', 'tablets': 'tablets',
  'trituration (powder)': 'powder', 'ointment': 'ointment', 'cream': 'cream', 'gel': 'gel', 'oil': 'oil',
  'essence (for compresses)': 'essence', 'eye drops': 'eye_drops', 'nasal spray': 'nasal_spray',
  'mouth spray': 'mouth_spray', 'suppositories': 'suppositories',
};
// English labels in the filter's display order
const FORM_EN: Record<string, string> = {
  globuli: 'Globuli', drops: 'Drops', ampoules: 'Ampoules', tablets: 'Tablets', powder: 'Powder', ointment: 'Ointment',
  cream: 'Cream', gel: 'Gel', oil: 'Oil', essence: 'Essence', eye_drops: 'Eye drops', nasal_spray: 'Nasal spray',
  mouth_spray: 'Mouth spray', suppositories: 'Suppositories',
};
const MARKET_EN: Record<string, string> = { DE: 'Germany', AT: 'Austria', CH: 'Switzerland', UK: 'United Kingdom', US: 'United States' };

/** Accent- and case-insensitive: "schmerzol" finds "Schmerzöl", "ss" finds the German sharp s */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss');
}

export const formKey = (raw: string) => FORM_KEYS[raw] || '';
export function formLabel(raw: string): string {
  const k = formKey(raw);
  return k ? t('remedies.form_' + k, FORM_EN[k]) : raw;
}
export const marketLabel = (code: string) => t('remedies.market_' + code, MARKET_EN[code] || code);
const uniq = (list: string[]) => list.filter((x, i) => list.indexOf(x) === i);
export const formLabels = (r: Remedy) => uniq(r.forms.map(formLabel));

// Sorted by name once; each row keeps its search text
type Row = Remedy & { hay: string };
export const REMEDIES: Row[] = (data as Remedy[])
  .filter((r) => r && r.name && r.maker)
  .map((r) => ({ ...r, forms: r.forms || [], hay: fold(r.name + ' ' + r.maker) }))
  .sort((a, b) => fold(a.name).localeCompare(fold(b.name)) || a.maker.localeCompare(b.maker));

/** The form keys that occur in the list, in display order */
export const FORM_FILTERS: string[] = Object.keys(FORM_EN).filter((k) => REMEDIES.some((r) => r.forms.some((f) => formKey(f) === k)));
export const formFilterLabel = (k: string) => t('remedies.form_' + k, FORM_EN[k] || k);

export function filterRemedies(q: string, maker: string, form: string): Row[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return REMEDIES.filter((r) =>
    (!maker || r.maker === maker)
    && (!form || r.forms.some((f) => formKey(f) === form))
    && words.every((w) => r.hay.includes(w)));
}

/** Only https links are opened */
export const safeUrl = (u?: string) => (u && /^https:\/\//.test(u) ? u : '');
