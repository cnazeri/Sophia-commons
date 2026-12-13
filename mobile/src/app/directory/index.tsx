// Directory: search by name, town or country, filter by category.
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import { Chips } from '@/components/chips';
import { DirectoryMap } from '@/components/directory-map';
import { Icon } from '@/components/icon';
import { CategoryTiles } from '@/components/redesign';
import { ListingCard } from '@/components/listing-card';
import { Body, H1, Wordmark } from '@/components/ui';
import { Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CATEGORIES, type Listing, nearListings, searchListings } from '@/lib/directory';
import { REMEDIES } from '@/lib/remedies';
import { track, trackSearch } from '@/lib/analytics';
import { t } from '@/lib/i18n';
import { useChatPlan } from '@/lib/purchases';

export default function DirectoryScreen() {
  const c = useTheme();
  // Home opens the directory on a category, a search word or Near me (redesign, owner 2026-11-24)
  const params = useLocalSearchParams<{ cat?: string; q?: string; near?: string }>();
  const paid = useChatPlan().active;
  const [q, setQ] = useState(params.q || '');
  const [cat, setCat] = useState<string>(params.cat || 'all');
  const [rows, setRows] = useState<(Listing & { km?: number })[] | null>(null);
  const [near, setNear] = useState<{ lat: number; lng: number } | null>(null);
  const [locMsg, setLocMsg] = useState('');
  const [error, setError] = useState('');
  const [view, setView] = useState<'list' | 'map'>('list');

  // Search shortly after typing stops
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      (near && !q ? nearListings(near.lat, near.lng, cat === 'all' ? null : cat) : searchListings(q, cat === 'all' ? null : cat))
        .then((r) => { if (alive) { setRows(r); setError(''); } })
        .catch((e: Error) => { if (alive) setError(e.message); });
    }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, cat, near]);
  useEffect(() => { trackSearch('directory', q); }, [q]);

  // Location is asked for only when "Near me" is tapped, and never stored
  // Every tap looks up the location again (it used to switch Near me off when it was already on, which looked
  // like nothing happened, owner 2026-11-30). Typing a search shows search results instead.
  const locating = useRef(false);
  const findNear = async () => {
    if (locating.current) return;
    locating.current = true;
    setLocMsg(t('app.locating', 'Finding your location...'));
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { setLocMsg(t('app.location_denied', 'Location is off for Anthroposophy.world. You can still search by town.')); return; }
      // A fresh position first (the last known one can be hours old); fall back to it after 8 seconds
      const fresh = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      const timeout = new Promise<null>((r) => setTimeout(() => r(null), 8000));
      const pos = (await Promise.race([fresh, timeout])) || (await Location.getLastKnownPositionAsync().catch(() => null));
      if (!pos) { setLocMsg(t('app.location_unavailable', 'Your location is not available right now. You can still search by town.')); return; }
      setLocMsg('');
      setQ(''); setRows(null); setView('list');
      setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      track('near_me');
    } catch {
      setLocMsg(t('app.location_unavailable', 'Your location is not available right now. You can still search by town.'));
    } finally {
      locating.current = false;
    }
  };

  // A new link from Home while this tab is already open: take its category or search word (React's pattern for
  // adjusting state when an input changes, without an effect)
  const [seen, setSeen] = useState({ cat: params.cat, q: params.q });
  if (params.cat !== seen.cat || params.q !== seen.q) {
    setSeen({ cat: params.cat, q: params.q });
    if (params.cat) setCat(params.cat);
    if (params.q) setQ(params.q);
  }
  // Near me from Home asks for the location once (after the screen is up, never during a render)
  // Home sends a new value with each tap, so a second tap from Home looks up the location again
  const asked = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!params.near || asked.current === params.near) return;
    asked.current = params.near;
    const timer = setTimeout(() => { findNear(); }, 0);
    return () => clearTimeout(timer);
  }, [params.near]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <FlatList
        data={view === 'map' ? [] : rows || []}
        keyExtractor={(l) => l.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.head}>
            <Wordmark post />
            <H1>{t('app.directory_title', 'Find anthroposophy near you')}</H1>
            {cat === 'medicine' ? <RemediesCard /> : null}
            <View style={styles.searchRow}>
              <View style={[styles.searchBox, { backgroundColor: c.elevated, borderColor: c.border }]}>
                <Icon name="search" size={18} color={c.goldText} />
                <TextInput value={q} onChangeText={setQ} placeholder={t('app.search_placeholder', 'School, farm, group, town or country')}
                  placeholderTextColor={c.textMuted} returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
                  accessibilityLabel={t('app.search_placeholder', 'School, farm, group, town or country')}
                  style={[styles.search, { color: c.text }]} />
              </View>
              <Pressable onPress={findNear} accessibilityRole="button" accessibilityState={{ selected: !!near }}
                accessibilityLabel={t('app.near_me', 'Near me')}
                style={({ pressed }) => [styles.nearBtn, { backgroundColor: near ? c.gold : c.elevated, borderColor: near ? c.gold : c.border, opacity: pressed ? 0.85 : 1 }]}>
                <Icon name="pin" size={18} color={near ? c.onGold : c.goldText} />
                <Text style={[styles.nearText, { color: near ? c.onGold : c.text }]}>{t('app.near_me', 'Near me')}</Text>
              </Pressable>
            </View>
            {paid && q.trim() ? (
              <Pressable onPress={() => router.push({ pathname: '/ask', params: { q: q.trim(), k: String(Date.now()) } })} accessibilityRole="button"
                hitSlop={6} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ fontFamily: Fonts.bodyBold, fontSize: 14.5, color: c.goldText }}>{t('ask.ask_instead', 'Ask this as a question instead')}</Text>
              </Pressable>
            ) : null}
            {near && !q ? <Body muted>{t('app.near_me_showing', 'Showing the places nearest to you. Type above to search instead.')}</Body> : null}
            {locMsg ? <Body muted>{locMsg}</Body> : null}
            <CategoryTiles selected={cat} onPick={(k) => setCat(cat === k ? 'all' : k)} />
            {cat !== 'all' ? <Chips value={cat} onChange={setCat} items={[{ key: 'all', label: t('app.filter_all', 'All categories') }, ...CATEGORIES.filter((x) => x.key === cat || x.key === 'online').map((x) => ({ key: x.key, label: t('app.cat_' + x.key, x.label) }))]} /> : null}
            <Chips value={view} onChange={(v) => setView(v as 'list' | 'map')} items={[
              { key: 'list', label: t('app.view_list', 'List') }, { key: 'map', label: t('app.view_map', 'Map') }]} />
            {view === 'map' ? <DirectoryMap cat={cat === 'all' ? null : cat} q={q} near={near} /> : null}
            {!rows && !error && view === 'list' ?<ActivityIndicator style={{ marginTop: 40 }} color={c.goldText} /> : null}
          </View>
        }
        renderItem={({ item }) => <View style={styles.item}><ListingCard l={item} km={item.km} /></View>}
        ListEmptyComponent={rows && view === 'list' ? <Body muted style={{ paddingVertical: Spacing.lg }}>{error ? t('app.load_error_dir', 'Could not load the directory. Try again in a moment.') : t('app.no_results', 'Nothing found. Try another word or category.')}</Body> : undefined}
      />
    </SafeAreaView>
  );
}

// Anthroposophic medicine opens with the Weleda and WALA remedies list (owner, 2026-12-02: an entrance, not a tab)
function RemediesCard() {
  const c = useTheme();
  const title = t('remedies.cat_title', 'Browse {n} remedies from Weleda and WALA', { n: REMEDIES.length });
  const text = t('remedies.cat_text', "Names, forms and pack sizes from the makers' catalogs. No advice, just the list.");
  return (
    <Pressable onPress={() => router.push('/directory/remedies')} accessibilityRole="link" accessibilityLabel={title + '. ' + text}
      style={({ pressed }) => [styles.remCard, { backgroundColor: c.elevated, borderColor: c.gold, opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.remIcon, { backgroundColor: c.surface }]}><Icon name="medicine" size={24} color={c.goldText} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.remTitle, { color: c.text }]}>{title}</Text>
        <Text style={[styles.remText, { color: c.textSecondary }]}>{text}</Text>
      </View>
      <Icon name="arrow" size={18} color={c.goldText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  head: { gap: Spacing.md, paddingBottom: Spacing.md },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 14 },
  search: { flex: 1, minHeight: 46, fontFamily: Fonts.body, fontSize: 16 },
  nearBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderRadius: Radius.pill },
  nearText: { fontFamily: Fonts.bodyBold, fontSize: 15 },
  item: { paddingBottom: Spacing.sm },
  remCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderWidth: 1, borderRadius: Radius.lg },
  remIcon: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  remTitle: { fontFamily: Fonts.bodyBold, fontSize: 16, lineHeight: 21 },
  remText: { fontFamily: Fonts.body, fontSize: 14, lineHeight: 19 },
});
