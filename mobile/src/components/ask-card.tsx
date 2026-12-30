// Home's way into AnthroChat (design 2026-12-09, "Way in #1"; made more prominent and renamed AnthroChat, owner
// 2026-12-29): a gold card under Near me with two example questions and a Start a chat button.
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { GOLD_TINT } from '@/components/redesign';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useQuestionsLeft } from '@/lib/ask-count';
import { FREE_QUESTIONS } from '@/lib/chat-plans';
import { headingFont } from '@/lib/heading-font';
import { t } from '@/lib/i18n';
import { useChatPlan } from '@/lib/purchases';

// Opens AnthroChat and sends the example question straight away (the screen waits for sign-in if needed)
const askNow = (q: string) => router.push({ pathname: '/ask', params: { q, k: String(Date.now()) } });

export function AskCard() {
  const c = useTheme();
  const plan = useChatPlan();
  const left = useQuestionsLeft();
  const title = t('ask.card_title', 'AnthroChat');
  const sub = t('ask.card_sub', 'Chat with AI about anthroposophy');
  const free = plan.active ? '' : left === null || left === FREE_QUESTIONS
    ? t('ask.card_free', '{n} free questions.', { n: FREE_QUESTIONS })
    : t('ask.card_left', '{n} free questions left.', { n: left });
  const examples = [
    t('ask.starter_school', 'Is there a Waldorf school near me?'),
    t('ask.starter_book', 'Which Rudolf Steiner book should I read first?'),
  ];
  const start = t('ask.card_start', 'Start a chat');
  return (
    <View style={[styles.card, { backgroundColor: GOLD_TINT, borderColor: c.gold }]}>
      <Pressable onPress={() => router.push('/ask')} accessibilityRole="button" accessibilityLabel={title + '. ' + sub}
        style={({ pressed }) => [styles.head, { opacity: pressed ? 0.85 : 1 }]}>
        <View style={[styles.icon, { backgroundColor: c.gold }]}><Icon name="chat" size={26} color={c.onGold} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.title, { color: c.text, fontFamily: headingFont(title) }]}>{title}</Text>
          <Text style={[styles.sub, { color: c.textSecondary }]}>{sub}</Text>
        </View>
      </Pressable>
      <View style={styles.examples}>
        {examples.map((q) => (
          <Pressable key={q} onPress={() => askNow(q)} accessibilityRole="button" accessibilityHint={t('ask.card_example_hint', 'Asks this in AnthroChat')}
            style={({ pressed }) => [styles.example, { backgroundColor: c.elevated, borderColor: c.border, opacity: pressed ? 0.85 : 1 }]}>
            <Text style={[styles.exampleText, { color: c.text }]}>{q}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.footer}>
        <Pressable onPress={() => router.push('/ask')} accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: c.gold, opacity: pressed ? 0.88 : 1 }]}>
          <Text style={[styles.buttonText, { color: c.onGold }]}>{start}</Text>
        </Pressable>
        {free ? <Text style={[styles.free, { color: c.goldText }]}>{free}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: 18, padding: Spacing.lg, gap: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, lineHeight: 28 },
  sub: { fontFamily: Fonts.body, fontSize: 14.5, lineHeight: 20 },
  examples: { gap: Spacing.sm },
  example: { borderWidth: 1, borderRadius: Radius.pill, minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: 10 },
  exampleText: { fontFamily: Fonts.bodySemi, fontSize: 14.5 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  button: { minHeight: 48, borderRadius: Radius.pill, paddingHorizontal: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: Fonts.bodyBold, fontSize: 16 },
  free: { fontFamily: Fonts.bodySemi, fontSize: 14, flexShrink: 1 },
});
