// Rudolf Steiner's works (owner, 2026-12-05, app 1.0.1): the same index as sophiacommons.org/library. Lectures and
// topics come from the website's steiner_lectures.json (from rsarchive.org), audio from steiner_audio.json
// (rudolfsteineraudio.com), books from the steiner_books table. Titles and links only: the texts stay on rsarchive.org.
// The lecture file is about 3 MB, too big for AsyncStorage on Android, so it is kept as a file on the phone and
// refreshed once a week; the app works offline after the first load. The search follows library.js on the website.
import * as FileSystem from 'expo-file-system/legacy';

import { supabase } from '@/lib/supabase';

const SITE = 'https://sophiacommons.org';
const AUDIO_BASE = 'https://rudolfsteineraudio.com/';
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

export type Translation = { u: string; t: string; by: string };
export type Lecture = {
  d: string; t: string; b: string; bu: string; c: string; ga: string;
  de: string | null; en: Translation[]; k: string[];
  hay: string;   // folded title, book and city, for the search
};
export type Topic = { label: string; words: string[] };
export type Recording = { u: string; t: string; cw: string; g: string; img: string };
export type Book = { ga_number: string | null; title: string; author: string | null; archive_url: string | null; steinerbooks_url: string | null; amazon_url: string | null };
export type Library = { lectures: Lecture[]; topics: Record<string, Topic>; audio: Recording[]; books: Book[] };

/** Accent- and case-insensitive, as on the website */
export function fold(s: unknown): string {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss');
}
export function wordsOf(q: string): string[] {
  return fold(q).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter((w) => w.length > 1);
}
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Each word must start a word in the text ("bee" finds "Bees", not "Maccabees") */
export function hasAll(hay: string, words: string[]): boolean {
  const h = ' ' + hay;
  return words.every((w) => new RegExp('[^\\p{L}\\p{N}]' + escRe(w), 'u').test(h));
}
/** "GA 233", "cw233", "0233" -> "233" */
export function gaNorm(v: unknown): string {
  const m = String(v || '').trim().match(/^(?:ga|cw)?\s*0*(\d{1,3}[a-z]?)$/i);
  return m ? m[1].toLowerCase() : '';
}
export const safeUrl = (u: unknown) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : '');
export const audioUrl = (r: Recording) => AUDIO_BASE + String(r.u || '').replace(/^\/+/, '');
export const audioImage = (r: Recording) => (r.img ? AUDIO_BASE + String(r.img).replace(/^\/+/, '') : '');

// ---------- loading ----------

type LectureFile = { items?: Omit<Lecture, 'hay'>[]; topics?: Record<string, Topic> };

function cleanLectures(file: LectureFile): Lecture[] {
  return (file.items || [])
    // Only dated lectures with a title: drops the index's broken first row ("1884", dated "1883")
    .filter((l) => l && /^\d{4}-\d{2}-\d{2}$/.test(String(l.d)) && l.t && !/^\d{4}$/.test(String(l.t)))
    .map((l) => ({ ...l, b: l.b || '', c: l.c || '', ga: l.ga || '', en: l.en || [], k: l.k || [], hay: fold(l.t + ' ' + (l.b || '') + ' ' + (l.c || '')) }));
}

const cacheFile = (name: string) => (FileSystem.documentDirectory || '') + name;

/** The website's JSON file, from the phone when it is less than a week old, else from the website (kept for next time) */
async function cachedJson<T>(name: string): Promise<T> {
  const path = cacheFile(name);
  let stale: T | null = null;
  try {
    const info = await FileSystem.getInfoAsync(path);
    if (info.exists) {
      stale = JSON.parse(await FileSystem.readAsStringAsync(path)) as T;
      const age = Date.now() - (info.modificationTime || 0) * 1000;
      if (age < MAX_AGE_MS) return stale;
    }
  } catch { stale = null; }
  try {
    const r = await fetch(SITE + '/' + name);
    if (!r.ok) throw new Error(name + ' ' + r.status);
    const text = await r.text();
    const data = JSON.parse(text) as T;
    FileSystem.writeAsStringAsync(path, text).catch(() => {});
    return data;
  } catch (e) {
    if (stale) return stale;   // offline: last week's copy is fine
    throw e;
  }
}

async function fetchBooks(): Promise<Book[]> {
  const { data, error } = await supabase.from('steiner_books')
    .select('ga_number,title,author,archive_url,steinerbooks_url,amazon_url').order('ga_number', { ascending: true }).limit(1000);
  if (error) return [];
  return (data || []) as Book[];
}

let loading: Promise<Library> | null = null;
/** Loads the whole library once per app session. Books and audio are optional; lectures are not. */
export function loadLibrary(): Promise<Library> {
  if (!loading) {
    loading = Promise.all([
      cachedJson<LectureFile>('steiner_lectures.json'),
      cachedJson<{ items?: Recording[] }>('steiner_audio.json').catch(() => ({ items: [] as Recording[] })),
      fetchBooks().catch(() => [] as Book[]),
    ]).then(([lec, aud, books]) => ({
      lectures: cleanLectures(lec),
      topics: lec.topics || {},
      audio: (aud.items || []).filter((a) => a && a.t && a.u),
      books: books.filter((b) => b && b.title),
    }));
    loading.catch(() => { loading = null; });   // let a later visit try again
  }
  return loading;
}

// ---------- search (same rules as library.js) ----------

/** Topics the search words name: "reincarnation" -> karma. Returns the topic ids and the words they used up. */
export function topicIds(words: string[], topics: Record<string, Topic>): { ids: Set<string>; covered: Set<string> } {
  const ids = new Set<string>(); const covered = new Set<string>();
  for (const id of Object.keys(topics)) {
    for (const phrase of topics[id].words || []) {
      const p = fold(phrase).split(/\s+/).filter(Boolean);
      if (!p.length || (p.length === 1 && p[0].length < 3)) continue;
      for (let i = 0; i + p.length <= words.length; i++) {
        const ok = p.every((pw, j) => {
          const w = words[i + j];
          return w === pw || (w.length >= 4 && (w.startsWith(pw) || pw.startsWith(w)));
        });
        if (ok) { ids.add(id); p.forEach((_, j) => covered.add(words[i + j])); }
      }
    }
  }
  return { ids, covered };
}

export type Filters = { q: string; topic: string; year: string; ga: string; day: string };
export const NO_FILTERS: Filters = { q: '', topic: '', year: '', ga: '', day: '' };
export const isFiltered = (f: Filters) => !!(f.q.trim() || f.topic || f.year || f.ga || f.day);

/** Lectures matching the filters: title, book or city matches first, then lectures on a topic the words name */
export function searchLectures(lib: Library, f: Filters): { lectures: Lecture[]; topics: string[] } {
  const words = wordsOf(f.q);
  const tm = topicIds(words, lib.topics);
  const rest = words.filter((w) => !tm.covered.has(w));
  const ga = gaNorm(f.ga);
  const base = lib.lectures.filter((l) => (!f.year || l.d.startsWith(f.year)) && (!ga || fold(l.ga) === ga)
    && (!f.topic || l.k.includes(f.topic)) && (!f.day || l.d.slice(5, 10) === f.day));
  const byTitle = base.filter((l) => hasAll(l.hay, words));
  const seen = new Set(byTitle);
  const byTopic = tm.ids.size ? base.filter((l) => !seen.has(l) && l.k.some((k) => tm.ids.has(k)) && hasAll(l.hay, rest)) : [];
  return { lectures: byTitle.concat(byTopic), topics: [...tm.ids] };
}

export function searchBooks(lib: Library, f: Filters): Book[] {
  const words = wordsOf(f.q); const ga = gaNorm(f.ga);
  return lib.books.filter((b) => (!ga || gaNorm(b.ga_number) === ga) && hasAll(fold(b.title), words));
}

export function searchAudio(lib: Library, f: Filters): Recording[] {
  const words = wordsOf(f.q); const ga = gaNorm(f.ga);
  return lib.audio.filter((a) => (!ga || gaNorm(a.cw) === ga) && hasAll(fold(a.t), words));
}

/** Month-day of today on the phone, e.g. "12-05" */
export function todayKey(now = new Date()): string {
  return String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}
export const onThisDay = (lib: Library, md = todayKey()) => lib.lectures.filter((l) => l.d.slice(5, 10) === md);

/** The first link to read a lecture: the German original first for German readers, else the first English text */
export function readLinks(l: Lecture, lang: string): { primary: { url: string; label: 'en' | 'de' } | null; other: { url: string; label: 'en' | 'de' } | null } {
  const en = safeUrl(l.en[0]?.u); const de = safeUrl(l.de);
  const a = en ? { url: en, label: 'en' as const } : null;
  const b = de ? { url: de, label: 'de' as const } : null;
  return lang === 'de' ? { primary: b || a, other: b ? a : null } : { primary: a || b, other: a ? b : null };
}
