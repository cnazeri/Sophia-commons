// Anthroposophic remedies: the Weleda and WALA list from sophiacommons.org/remedies, bundled in the app (works
// offline). Search by name or maker, filter by maker and form. Reached from the Anthroposophic medicine category in
// the Directory and from website links to /remedies (?q=, ?maker=, ?form= carry over).
// STRICT no-advice rule: never show what a remedy is for, indications or doses.
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { memo, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chips } from '@/components/chips';
import { Icon } from '@/components/icon';
import { Body, H1, Wordmark } from '@/components/ui';
import { Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { trackSearch } from '@/lib/analytics';
import { t } from '@/lib/i18n';
import { FORM_FILTERS, MAKERS, REMEDIES, type Remedy, filterRemedies, formFilterLabel, formLabels, marketLabel, safeUrl } from '@/lib/remedies';

export default function RemediesScreen() {
  const c = useTheme();
  const params = useLocalSearchParams<{ q?: string; maker?: string; form?: string }>();
  const [q, setQ] = useState(params.q || '');
  const [maker, setMaker] = useState((MAKERS as readonly string[]).includes(params.maker || '') ? params.maker! : '');
  const [form, setForm] = useState(FORM_FILTERS.includes(params.form || '') ? params.form! : '');
  const rows = useMemo(() => filterRemedies(q, maker, form), [q, maker, form]);
  useEffect(() => { trackSearch('remedies', q); }, [q]);

  const filtered = !!(q || maker || form);
  const clear = () => { setQ(''); setMaker(''); setForm(''); };

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.key}
      renderItem={({ item }) => <RemedyRow r={item} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={12}
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.head}>
          <Wordmark />
          <H1>{t('remedies.title', 'Anthroposophic remedies')}</H1>
          <Body>{t('remedies.intro', 'Search the anthroposophic remedies made by Weleda and WALA by name, maker or form.')}</Body>
          <View style={[styles.note, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Body style={{ color: c.text }}>{t('remedies.note', "Names and forms from the makers' catalogs. This list does not say what a remedy is for. Ask your doctor or pharmacist.")}</Body>
          </View>
          <View style={[styles.searchBox, { backgroundColor: c.elevated, borderColor: c.border }]}>
            <Icon name="search" size={18} color={c.goldText} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('remedies.search_ph', 'Arnica, Cardiodoron, WALA...')}
              placeholderTextColor={c.textMuted} returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
              autoCapitalize="none" accessibilityLabel={t('remedies.search_label', 'Search by name or maker')}
              style={[styles.search, { color: c.text }]} />
          </View>
          <Text style={[styles.label, { color: c.textMuted }]}>{t('remedies.maker', 'Maker')}</Text>
          <Chips value={maker} onChange={setMaker}
            items={[{ key: '', label: t('remedies.all_makers', 'All') }, ...MAKERS.map((m) => ({ key: m as string, label: m }))]} />
          <Text style={[styles.label, { color: c.textMuted }]}>{t('remedies.form', 'Form')}</Text>
          <Chips value={form} onChange={setForm}
            items={[{ key: '', label: t('remedies.all_forms', 'All forms') }, ...FORM_FILTERS.map((k) => ({ key: k, label: formFilterLabel(k) }))]} />
          <View style={styles.countRow}>
            <Text style={[styles.count, { color: c.textSecondary }]} accessibilityLiveRegion="polite">
              {rows.length
                ? t('remedies.count', 'Showing {n} of {total} remedies', { n: rows.length, total: REMEDIES.length })
                : t('remedies.none', 'No remedies match. Try a shorter word or clear the filters.')}
            </Text>
            {filtered ? (
              <Pressable onPress={clear} accessibilityRole="button" hitSlop={8} style={styles.clearBtn}>
                <Text style={[styles.clearText, { color: c.goldText }]}>{t('remedies.clear', 'Clear')}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      }
      ListFooterComponent={
        <View style={styles.foot}>
          <Body muted>{t('remedies.checked', 'Data checked December 2026. Product ranges differ by country.')}</Body>
          <Body muted>{t('remedies.foot', 'Product names, forms and pack sizes from Weleda and WALA, or from a pharmacy listing where marked. Weleda and WALA are trademarks of their owners; Anthroposophy.world is not connected with either company.')}</Body>
        </View>
      }
    />
  );
}

// One remedy: name, maker, forms, strengths, pack sizes, markets and a link to the maker's (or a pharmacy's) page
const RemedyRow = memo(function RemedyRow({ r }: { r: Remedy }) {
  const c = useTheme();
  const url = safeUrl(r.source);
  const linkText = r.verified === 'pharmacy' ? t('remedies.pharmacy_page', 'Pharmacy listing') : t('remedies.maker_page', "Maker's page");
  return (
    <View style={[styles.card, { backgroundColor: c.elevated, borderColor: c.border }]}>
      <View style={styles.cardHead}>
        <Text style={[styles.name, { color: c.text }]} accessibilityRole="header">{r.name}</Text>
        <Text style={[styles.maker, { color: c.goldText, borderColor: c.border }]}>{r.maker}</Text>
      </View>
      <Line label={t('remedies.forms', 'Forms')} values={formLabels(r)} />
      <Line label={t('remedies.potencies', 'Strengths')} values={r.potencies} />
      <Line label={t('remedies.packs', 'Pack sizes')} values={r.packs} />
      <Line label={t('remedies.markets', 'Sold in')} values={(r.markets || []).map(marketLabel)} />
      {url ? (
        <Pressable onPress={() => WebBrowser.openBrowserAsync(url)} accessibilityRole="link" accessibilityLabel={linkText + ': ' + r.name}
          hitSlop={6} style={({ pressed }) => [styles.link, { opacity: pressed ? 0.7 : 1 }]}>
          <Text style={[styles.linkText, { color: c.goldText }]}>{linkText}</Text>
          <Icon name="arrow" size={15} color={c.goldText} />
        </Pressable>
      ) : null}
    </View>
  );
});

function Line({ label, values }: { label: string; values?: string[] }) {
  const c = useTheme();
  if (!values || !values.length) return null;
  return (
    <Text style={[styles.line, { color: c.textSecondary }]}>
      <Text style={{ fontFamily: Fonts.bodyBold, color: c.text }}>{label}: </Text>{values.join(', ')}
    </Text>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.sm },
  head: { gap: Spacing.md, paddingBottom: Spacing.sm },
  note: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 14 },
  search: { flex: 1, minHeight: 46, fontFamily: Fonts.body, fontSize: 16 },
  label: { fontFamily: Fonts.bodyBold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', marginBottom: -4 },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  count: { flex: 1, fontFamily: Fonts.bodySemi, fontSize: 14 },
  clearBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  clearText: { fontFamily: Fonts.bodyBold, fontSize: 15 },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: 4 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginBottom: 2 },
  name: { flex: 1, fontFamily: Fonts.bodyBold, fontSize: 16, lineHeight: 21 },
  maker: { fontFamily: Fonts.bodyBold, fontSize: 12, borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  line: { fontFamily: Fonts.body, fontSize: 14, lineHeight: 20 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  linkText: { fontFamily: Fonts.bodyBold, fontSize: 15 },
  foot: { gap: Spacing.sm, paddingTop: Spacing.lg },
});
