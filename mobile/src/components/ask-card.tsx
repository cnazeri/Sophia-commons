// Home's way into Ask (design 2026-12-09, "Way in #1"): a card under Near me.
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { GOLD_TINT } from '@/components/redesign';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useQuestionsLeft } from '@/lib/ask-count';
import { FREE_QUESTIONS } from '@/lib/chat-plans';
import { headingFont } from '@/lib/heading-font';
import { t } from '@/lib/i18n';
import { useChatPlan } from '@/lib/purchases';

export function AskCard() {
  const c = useTheme();
  const plan = useChatPlan();
  const left = useQuestionsLeft();
  const title = t('ask.card_title', 'Ask a question');
  const free = plan.active ? '' : ' ' + (left === null || left === FREE_QUESTIONS
    ? t('ask.card_free', '{n} free questions.', { n: FREE_QUESTIONS })
    : t('ask.card_left', '{n} free questions left.', { n: left }));
  const line = t('ask.card_body', 'Schools, farms, events, doctors or where to start reading.') + free;
  return (
    <Pressable onPress={() => router.push('/ask')} accessibilityRole="button" accessibilityLabel={title + '. ' + line}
      style={({ pressed }) => [styles.card, { backgroundColor: c.elevated, borderColor: c.border, opacity: pressed ? 0.88 : 1 }]}>
      <View style={[styles.icon, { backgroundColor: GOLD_TINT }]}><Icon name="chat" size={22} color={c.goldText} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.title, { color: c.text, fontFamily: headingFont(title) }]}>{title}</Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>{line}</Text>
      </View>
      <Icon name="chevron" size={18} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 72 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, lineHeight: 23 },
  body: { fontFamily: Fonts.body, fontSize: 13.5, lineHeight: 19 },
});
