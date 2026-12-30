// Home's way into AnthroChat (design 2026-12-09, "Way in #1"; renamed AnthroChat and made more prominent,
// owner 2026-12-29): a gold card under Near me with only the name and one line. The whole card opens the chat.
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { GOLD_TINT } from '@/components/redesign';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { headingFont } from '@/lib/heading-font';
import { t } from '@/lib/i18n';

export function AskCard() {
  const c = useTheme();
  const title = t('ask.card_title', 'AnthroChat');
  const sub = t('ask.card_sub', 'Chat with AI about anthroposophy');
  return (
    <Pressable onPress={() => router.push('/ask')} accessibilityRole="button" accessibilityLabel={title + '. ' + sub}
      style={({ pressed }) => [styles.card, { backgroundColor: GOLD_TINT, borderColor: c.gold, opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.icon, { backgroundColor: c.gold }]}><Icon name="chat" size={26} color={c.onGold} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.title, { color: c.text, fontFamily: headingFont(title) }]}>{title}</Text>
        <Text style={[styles.sub, { color: c.textSecondary }]}>{sub}</Text>
      </View>
      <Icon name="chevron" size={22} color={c.goldText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderWidth: 1.5, borderRadius: 18, padding: Spacing.lg },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, lineHeight: 28 },
  sub: { fontFamily: Fonts.body, fontSize: 14.5, lineHeight: 20 },
});
