// Rudolf Steiner's works (owner, 2026-12-05, app 1.0.1): the website's Steiner Library (sophiacommons.org/library)
// in the app. Three tabs: Lectures (search, topic chips, year, GA, "On this day"), Books, Audio. Titles and links
// only; reading and listening open rsarchive.org and rudolfsteineraudio.com in the in-app browser.
// Website links to /library?q=&topic=&year=&ga= land here with the search filled in (see +native-intent.tsx).
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chips } from '@/components/chips';
import { Icon } from '@/components/icon';
import { Body, H1 } from '@/components/ui';
import { Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { trackSearch } from '@/lib/analytics';
import { getLang, localDate, t } from '@/lib/i18n';
import {
  type Book, type Filters, type Lecture, type Library, type Recording, NO_FILTERS, audioImage, audioUrl, gaNorm, isFiltered,
  loadLibrary, onThisDay, readLinks, safeUrl, searchAudio, searchBooks, searchLectures,
} from '@/lib/steiner';

type Tab = 'lectures' | 'books' | 'audio';
type Row = { kind: 'lecture'; l: Lecture } | { kind: 'book'; b: Book } | { kind: 'audio'; a: Recording };
const PAGE = 40;
const open = (url: string) => { if (url) WebBrowser.openBrowserAsync(url); };
const niceDate = (d: string) => localDate(d + 'T12:00:00', { day: 'numeric', month: 'short', year: 'numeric' });

export default function SteinerWorks() {
  const c = useTheme();
  const params = useLocalSearchParams<{ q?: string; topic?: string; year?: string; ga?: string; tab?: string }>();
  const [lib, setLib] = useState<Library | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>(params.tab === 'books' || params.tab === 'audio' ? params.tab : 'lectures');
  const [f, setF] = useState<Filters>({
    ...NO_FILTERS, q: params.q || '', topic: params.topic || '',
    year: /^\d{4}$/.test(params.year || '') ? params.year! : '', ga: gaNorm(params.ga),
  });
  const [shown, setShown] = useState(PAGE);

  const fetchLib = () => loadLibrary().then(setLib).catch(() => setFailed(true));
  const retry = () => { setFailed(false); fetchLib(); };
  useEffect(() => { fetchLib(); }, []);
  useEffect(() => { trackSearch('steiner', f.q); }, [f.q]);
  const set = (patch: Partial<Filters>) => { setF((old) => ({ ...old, ...patch })); setShown(PAGE); };

  const lec = useMemo(() => (lib ? searchLectures(lib, f) : { lectures: [], topics: [] }), [lib, f]);
  const books = useMemo(() => (lib ? searchBooks(lib, f) : []), [lib, f]);
  const audio = useMemo(() => (lib ? searchAudio(lib, f) : []), [lib, f]);
  const today = useMemo(() => (lib ? onThisDay(lib) : []), [lib]);
  const topicItems = useMemo(() => (lib ? Object.keys(lib.topics)
    .sort((a, b) => lib.topics[a].label.localeCompare(lib.topics[b].label))
    .map((k) => ({ key: k, label: lib.topics[k].label })) : []), [lib]);

  const filtered = isFiltered(f);
  const all: Row[] = tab === 'lectures' ? lec.lectures.map((l) => ({ kind: 'lecture', l }))
    : tab === 'books' ? books.map((b) => ({ kind: 'book', b })) : audio.map((a) => ({ kind: 'audio', a }));
  // Lectures wait for a search (6,600 of them); books and audio are short enough to list
  const rows = tab === 'lectures' && !filtered ? [] : all.slice(0, shown);

  if (!lib) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {failed ? (
          <>
            <Body>{t('steiner_app.load_failed', "Rudolf Steiner's works could not be loaded. Check your connection and try again.")}</Body>
            <Pressable onPress={retry} accessibilityRole="button" style={[styles.btn, { backgroundColor: c.gold }]}>
              <Text style={[styles.btnText, { color: c.onGold }]}>{t('steiner_app.retry', 'Try again')}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={c.goldText} />
            <Body muted>{t('steiner_app.loading', 'Loading the lecture index...')}</Body>
          </>
        )}
      </View>
    );
  }

  const countText = tab === 'lectures'
    ? (filtered
      ? (lec.lectures.length
        ? t('steiner_app.found_lectures', 'Found {n} lectures', { n: lec.lectures.length.toLocaleString() })
          + (lec.topics.length ? ', ' + t('steiner_app.including', 'including lectures on {topics}', { topics: lec.topics.map((k) => lib.topics[k]?.label || k).join(', ') }) : '')
        : t('steiner_app.none', 'Nothing found. Try fewer or different words.'))
      : t('steiner_app.start', 'Type a word, pick a topic or a year to begin.'))
    : all.length ? t('steiner_app.count', '{n} found', { n: all.length }) : t('steiner_app.none', 'Nothing found. Try fewer or different words.');

  return (
    <FlatList
      data={rows}
      keyExtractor={(r, i) => r.kind + i}
      renderItem={({ item }) => item.kind === 'lecture' ? <LectureRow l={item.l} lib={lib} onTopic={(k) => set({ q: '', topic: k })} />
        : item.kind === 'book' ? <BookRow b={item.b} /> : <AudioRow a={item.a} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={10}
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.head}>
          <H1>{t('steiner_app.title', "Rudolf Steiner's works")}</H1>
          <Body>{t('steiner_app.intro', '{lectures} lectures, {books} books and {audio} free recordings. The texts are on the Rudolf Steiner Archive; tap Read to open them.',
            { lectures: lib.lectures.length.toLocaleString(), books: lib.books.length, audio: lib.audio.length })}</Body>
          <View style={[styles.searchBox, { backgroundColor: c.elevated, borderColor: c.border }]}>
            <Icon name="search" size={18} color={c.goldText} />
            <TextInput value={f.q} onChangeText={(q) => set({ q })} placeholder={t('steiner_app.search_ph', 'Bees, karma, Dornach...')}
              placeholderTextColor={c.textMuted} returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
              autoCapitalize="none" accessibilityLabel={t('steiner_app.search_label', "Search Rudolf Steiner's works")}
              style={[styles.search, { color: c.text }]} />
          </View>
          <Chips<Tab> value={tab} onChange={(k) => { setTab(k); setShown(PAGE); }} items={[
            { key: 'lectures', label: t('steiner_app.tab_lectures', 'Lectures') },
            { key: 'books', label: t('steiner_app.tab_books', 'Books') },
            { key: 'audio', label: t('steiner_app.tab_audio', 'Audio') },
          ]} />
          {tab === 'lectures' ? (
            <>
              <Text style={[styles.label, { color: c.textMuted }]}>{t('steiner_app.topic', 'Topic')}</Text>
              <Chips value={f.topic} onChange={(k) => set({ topic: k })}
                items={[{ key: '', label: t('steiner_app.all_topics', 'All topics') }, ...topicItems]} />
              <View style={styles.inputs}>
                <SmallInput label={t('steiner_app.year', 'Year')} value={f.year} placeholder={t('steiner_app.any', 'Any')} maxLength={4}
                  onChange={(v) => set({ year: v.replace(/\D/g, '') })} />
                <SmallInput label="GA" value={f.ga} placeholder={t('steiner_app.any', 'Any')} maxLength={5} onChange={(v) => set({ ga: v.trim() })} />
              </View>
            </>
          ) : (
            <SmallInput label="GA" value={f.ga} placeholder={t('steiner_app.any', 'Any')} maxLength={5} onChange={(v) => set({ ga: v.trim() })} />
          )}
          {tab === 'lectures' && !filtered && today.length ? (
            <View style={[styles.today, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={[styles.kicker, { color: c.goldText }]}>
                {t('steiner_app.on_this_day', 'On this day, {date}', { date: localDate(new Date().toISOString(), { day: 'numeric', month: 'long' }) })}
              </Text>
              <Body>{t('steiner_app.today_count', 'Rudolf Steiner gave {n} lectures on this date.', { n: today.length })}</Body>
              {today.slice(0, 3).map((l, i) => <LectureRow key={i} l={l} lib={lib} plain />)}
              {today.length > 3 ? (
                <Pressable onPress={() => set({ day: today[0].d.slice(5, 10) })} accessibilityRole="button" style={styles.moreLink}>
                  <Text style={[styles.linkText, { color: c.goldText }]}>{t('steiner_app.today_all', 'Show all {n}', { n: today.length })}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <View style={styles.countRow}>
            <Text style={[styles.count, { color: c.textSecondary }]} accessibilityLiveRegion="polite">{countText}</Text>
            {filtered ? (
              <Pressable onPress={() => set(NO_FILTERS)} accessibilityRole="button" hitSlop={8} style={styles.clearBtn}>
                <Text style={[styles.linkText, { color: c.goldText }]}>{t('steiner_app.clear', 'Clear')}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      }
      ListFooterComponent={
        <View style={styles.foot}>
          {all.length > rows.length && rows.length ? (
            <Pressable onPress={() => setShown((n) => n + PAGE)} accessibilityRole="button"
              style={[styles.btn, { backgroundColor: c.elevated, borderColor: c.border, borderWidth: 1 }]}>
              <Text style={[styles.btnText, { color: c.text }]}>{t('steiner_app.more', 'Show more')}</Text>
            </Pressable>
          ) : null}
          <Body muted>{t('steiner_app.source', 'Titles, dates and links from the Rudolf Steiner Archive (rsarchive.org). Audio read by Dale Brunsvold on rudolfsteineraudio.com.')}</Body>
        </View>
      }
    />
  );
}

function SmallInput({ label, value, placeholder, maxLength, onChange }: { label: string; value: string; placeholder: string; maxLength: number; onChange: (v: string) => void }) {
  const c = useTheme();
  return (
    <View style={styles.small}>
      <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.textMuted}
        keyboardType={label === 'GA' ? 'default' : 'number-pad'} maxLength={maxLength} autoCorrect={false} autoCapitalize="none"
        accessibilityLabel={label} style={[styles.smallInput, { color: c.text, backgroundColor: c.elevated, borderColor: c.border }]} />
    </View>
  );
}

// One lecture: title, date, city and GA volume, the book it is in, and Read links (German first for German readers)
const LectureRow = memo(function LectureRow({ l, lib, plain, onTopic }: { l: Lecture; lib: Library; plain?: boolean; onTopic?: (k: string) => void }) {
  const c = useTheme();
  const { primary, other } = readLinks(l, getLang());
  const langName = (x: 'en' | 'de') => (x === 'de' ? t('steiner_app.german', 'German original') : t('steiner_app.english', 'English'));
  const meta = [niceDate(l.d), l.c, l.ga ? 'GA ' + l.ga : ''].filter(Boolean).join(' · ');
  return (
    <View style={plain ? styles.plain : [styles.card, { backgroundColor: c.elevated, borderColor: c.border }]}>
      <Text style={[styles.name, { color: c.text }]}>{l.t}</Text>
      <Text style={[styles.meta, { color: c.textSecondary }]}>{meta}</Text>
      {l.b ? <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={2}>{l.b}</Text> : null}
      <View style={styles.links}>
        {primary ? (
          <Pressable onPress={() => open(primary.url)} accessibilityRole="link" accessibilityLabel={t('steiner_app.read', 'Read') + ': ' + l.t}
            style={({ pressed }) => [styles.readBtn, { backgroundColor: c.gold, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[styles.readText, { color: c.onGold }]}>{primary.label === 'de' && getLang() !== 'de' ? langName('de') : t('steiner_app.read', 'Read')}</Text>
          </Pressable>
        ) : null}
        {other ? (
          <Pressable onPress={() => open(other.url)} accessibilityRole="link" hitSlop={6} style={styles.textLink}>
            <Text style={[styles.linkText, { color: c.goldText }]}>{langName(other.label)}</Text>
          </Pressable>
        ) : null}
      </View>
      {!plain && onTopic && l.k.length ? (
        <View style={styles.tags}>
          {l.k.filter((k) => lib.topics[k]).slice(0, 3).map((k) => (
            <Pressable key={k} onPress={() => onTopic(k)} accessibilityRole="button" hitSlop={4}
              style={[styles.tag, { borderColor: c.border }]}>
              <Text style={[styles.tagText, { color: c.textSecondary }]}>{lib.topics[k].label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
});

const BookRow = memo(function BookRow({ b }: { b: Book }) {
  const c = useTheme();
  const read = safeUrl(b.archive_url); const buy = safeUrl(b.steinerbooks_url) || safeUrl(b.amazon_url);
  return (
    <View style={[styles.card, { backgroundColor: c.elevated, borderColor: c.border }]}>
      <Text style={[styles.name, { color: c.text }]}>{b.title}</Text>
      <Text style={[styles.meta, { color: c.textSecondary }]}>
        {[b.ga_number ? 'GA ' + String(b.ga_number).replace(/^GA\s*/i, '') : '', b.author && b.author !== 'Rudolf Steiner' ? b.author : ''].filter(Boolean).join(' · ')}
      </Text>
      <View style={styles.links}>
        {read ? (
          <Pressable onPress={() => open(read)} accessibilityRole="link" accessibilityLabel={t('steiner_app.read_free', 'Read free') + ': ' + b.title}
            style={({ pressed }) => [styles.readBtn, { backgroundColor: c.gold, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[styles.readText, { color: c.onGold }]}>{t('steiner_app.read_free', 'Read free')}</Text>
          </Pressable>
        ) : null}
        {buy ? (
          <Pressable onPress={() => open(buy)} accessibilityRole="link" hitSlop={6} style={styles.textLink}>
            <Text style={[styles.linkText, { color: c.goldText }]}>{t('steiner_app.buy', 'Buy the book')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const AudioRow = memo(function AudioRow({ a }: { a: Recording }) {
  const c = useTheme();
  const img = audioImage(a);
  return (
    <Pressable onPress={() => open(audioUrl(a))} accessibilityRole="link" accessibilityLabel={t('steiner_app.listen', 'Listen free') + ': ' + a.t}
      style={({ pressed }) => [styles.card, styles.audio, { backgroundColor: c.elevated, borderColor: c.border, opacity: pressed ? 0.85 : 1 }]}>
      {img ? <Image source={img} style={styles.cover} contentFit="cover" transition={150} accessibilityIgnoresInvertColors /> : null}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.name, { color: c.text }]}>{a.t}</Text>
        {a.cw ? <Text style={[styles.meta, { color: c.textSecondary }]}>GA {a.cw}</Text> : null}
        <View style={styles.links}>
          <Icon name="play" size={18} color={c.goldText} />
          <Text style={[styles.linkText, { color: c.goldText }]}>{t('steiner_app.listen', 'Listen free')}</Text>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, padding: Spacing.xl },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.sm },
  head: { gap: Spacing.md, paddingBottom: Spacing.sm, paddingTop: Spacing.sm },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 14 },
  search: { flex: 1, minHeight: 46, fontFamily: Fonts.body, fontSize: 16 },
  label: { fontFamily: Fonts.bodyBold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 },
  inputs: { flexDirection: 'row', gap: Spacing.md },
  small: { width: 120 },
  smallInput: { minHeight: 44, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, fontFamily: Fonts.body, fontSize: 16 },
  today: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  kicker: { fontFamily: Fonts.bodyBold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  count: { flex: 1, fontFamily: Fonts.bodySemi, fontSize: 14 },
  clearBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: 4 },
  plain: { gap: 3, paddingTop: Spacing.sm },
  name: { fontFamily: Fonts.bodyBold, fontSize: 16, lineHeight: 21 },
  meta: { fontFamily: Fonts.body, fontSize: 13.5, lineHeight: 19 },
  links: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: 6, flexWrap: 'wrap' },
  readBtn: { minHeight: 44, paddingHorizontal: 20, borderRadius: Radius.pill, justifyContent: 'center' },
  readText: { fontFamily: Fonts.bodyBold, fontSize: 15 },
  textLink: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: Fonts.bodyBold, fontSize: 15 },
  moreLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tag: { borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' },
  tagText: { fontFamily: Fonts.body, fontSize: 12.5 },
  audio: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  cover: { width: 64, height: 64, borderRadius: Radius.sm },
  btn: { minHeight: 48, borderRadius: Radius.pill, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: Fonts.bodyBold, fontSize: 16 },
  foot: { gap: Spacing.md, paddingTop: Spacing.lg },
});
