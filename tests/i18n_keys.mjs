// Translation key check (2026-12-09): every literal key the site's code asks for, t('a.b', ...) in the
// root JS files and data-i18n* attributes in index.html, must exist in lang/de.json, es.json and ru.json.
// Without it the German, Spanish and Russian pages quietly fall back to English.
//   node i18n_keys.mjs            (fails on any missing key)
//   node i18n_keys.mjs --list     (prints the missing keys with their English text, for translating)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['de', 'es', 'ru'];
const KEY = "([a-z][a-z0-9_]*(?:\\.[a-z0-9_]+)+)";
// t('key'), tr('key'), SC_I18N.t('key'), with an optional English default as the second argument
const CALL = new RegExp("(?:^|[^A-Za-z0-9_$.])(?:SC_I18N\\.)?tr?\\(\\s*(['\"])" + KEY + "\\1(?!\\s*\\+)(?:\\s*,\\s*(['\"])((?:\\\\.|(?!\\3).)*)\\3)?", 'g');
const ATTR = new RegExp('data-i18n(?:-placeholder|-aria|-html)?="' + KEY + '"', 'g');

const load = (l) => JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', l + '.json'), 'utf8'));
const has = (obj, key) => obj[key] !== undefined || key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj) !== undefined;
const get = (obj, key) => (obj[key] !== undefined ? obj[key] : key.split('.').reduce((o, k) => (o ? o[k] : undefined), obj));

export function usedKeys() {
  const keys = new Map();   // key -> English default from the code ('' when none)
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && f !== 'sw.js');
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(CALL)) if (!keys.get(m[2])) keys.set(m[2], (m[4] || '').replace(/\\'/g, "'"));
  }
  for (const m of fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(ATTR)) if (!keys.has(m[1])) keys.set(m[1], '');
  return keys;
}

const keys = usedKeys();
const en = load('en');
let missingTotal = 0;
const list = process.argv.includes('--list');
for (const l of LANGS) {
  const dict = load(l);
  const missing = [...keys.keys()].filter((k) => !has(dict, k)).sort();
  missingTotal += missing.length;
  console.log(`${missing.length ? 'FAIL' : 'PASS'}  lang/${l}.json has all ${keys.size} keys used in code${missing.length ? ` (${missing.length} missing)` : ''}`);
  for (const k of missing) console.log(list ? `  ${k}\t${get(en, k) || keys.get(k)}` : `  ${k}`);
}
// Keys with no English text at all would show the raw key to everyone
const noEnglish = [...keys.keys()].filter((k) => !has(en, k) && !keys.get(k));
console.log(`${noEnglish.length ? 'FAIL' : 'PASS'}  every key has English text (lang/en.json or a default in the code)`);
for (const k of noEnglish) console.log('  ' + k);
process.exit(missingTotal || noEnglish.length ? 1 : 0);
