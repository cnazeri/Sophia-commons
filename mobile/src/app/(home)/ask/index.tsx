// Ask (AI chat, design 2026-12-09; opened from the card on Home): practical questions about places,
// events, doctors and books, answered by the ai-chat function with links to their sources.
// 10 free questions per account, then the plan (/ask/plans). The conversation stays on the phone,
// in memory only (lib/ask-bar, so it survives closing the screen); the server keeps a count of questions,
// never the questions. Paid members also reach it from the Home bar, which passes the question as ?q= and a
// fresh k for each submit; it slides up over Home (presentation: modal in the layout).
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { LinkRow } from '@/components/link-row';
import { Body, Card, H1 } from '@/components/ui';
import { Fonts, MaxContentWidth, Radius, Spacing, isIOS } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { askOrPaywall, consentStep, limitAction, splitAnswer } from '@/lib/ai-answer';
import { agreeToAi, useAiConsent } from '@/lib/ai-consent';
import { setConversation, useConversation } from '@/lib/ask-bar';
import { askChat, type ChatErrorCode } from '@/lib/ai-chat';
import { track } from '@/lib/analytics';
import { setQuestionsLeft, useQuestionsLeft } from '@/lib/ask-count';
import { reportMessage } from '@/lib/ask-report';
import { useAuth } from '@/lib/auth';
import { sendFeedback } from '@/lib/feedback';
import { FREE_QUESTIONS } from '@/lib/chat-plans';
import { t } from '@/lib/i18n';
import { useChatPlan } from '@/lib/purchases';

const errorText = (code: ChatErrorCode) =>
  code === 'offline' ? t('ask.err_offline', 'No connection. Your question was not sent.')
    : code === 'timeout' ? t('ask.err_timeout', 'That took too long. Your question was not counted. Try again.')
      : t('ask.err_unavailable', 'AnthroChat could not answer just now. Your question was not counted. Try again in a moment.');
const KEEP = 24; // messages kept in the conversation

// Ask is a modal over Home: a screen on another tab (sign-in, the directory) would open behind it and look stuck,
// so close the panel first, then go there.
type Href = Parameters<typeof router.push>[0];
function leaveTo(href: Href): void {
  if (router.canDismiss()) router.dismiss();
  router.push(href);
}

function Answer({ text, question }: { text: string; question: string }) {
  const c = useTheme();
  const { session } = useAuth();
  const [reported, setReported] = useState(false);
  const { body, links } = splitAnswer(text);
  // Google Play's AI-generated content policy: a way to flag an answer without leaving the app (owner, 2026-12-23)
  const report = () => Alert.alert(
    t('ask.report_title', 'Report this answer?'),
    t('ask.report_body', 'Your question and this answer will be sent to us so we can look at what went wrong.'),
    [
      { text: t('ask.report_cancel', 'Cancel'), style: 'cancel' },
      {
        text: t('ask.report_send', 'Report'), style: 'destructive', onPress: async () => {
          try {
            await sendFeedback(reportMessage(question, text), '', session);
            setReported(true);
            track('chat_reported');
          } catch {
            Alert.alert(t('ask.report_failed', 'The report could not be sent. Try again in a moment.'));
          }
        },
      },
    ],
  );
  return (
    <View style={styles.answer}>
      {body ? <Text style={[styles.answerText, { color: c.text }]} selectable>{body}</Text> : null}
      {links.length ? (
        <Card style={styles.sources}>
          <View style={{ marginBottom: -1 }}>{links.map((l) => <LinkRow key={l.url} title={l.title} meta={l.url.replace(/^https:\/\/(www\.)?/, '').split('/')[0]} url={l.url} />)}</View>
        </Card>
      ) : null}
      {reported ? (
        <Text style={[styles.small, styles.report, { color: c.textMuted }]}>{t('ask.reported', 'Reported. Thank you.')}</Text>
      ) : (
        <Pressable onPress={report} accessibilityRole="button" accessibilityLabel={t('ask.report_title', 'Report this answer?')} hitSlop={12} style={styles.reportTap}>
          <Text style={[styles.small, { color: c.textMuted, textDecorationLine: 'underline' }]}>{t('ask.report', 'Report')}</Text>
        </Pressable>
      )}
    </View>
  );
}

export default function AskScreen() {
  const c = useTheme();
  const { session } = useAuth();
  const plan = useChatPlan();
  const left = useQuestionsLeft();
  const msgs = useConversation();
  const step = consentStep(useAiConsent());
  const setMsgs = setConversation;
  const params = useLocalSearchParams<{ q?: string; k?: string }>();
  const handled = useRef<string | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // a ref, so a fast double tap can not send twice before the state updates
  const [note, setNote] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // Fuller questions than a search, to show what a conversation can do (owner, 2026-12-29)
  const starters = [
    t('ask.example_1', 'My child starts school next year. How is Waldorf different, and which schools are near me?'),
    t('ask.example_2', 'What did Steiner say about the Holy Nights? Point me to lectures I can read or listen to.'),
    t('ask.example_3', 'I want to learn biodynamic farming. Which farms near me take visitors, and are there courses coming up?'),
    t('ask.example_4', 'Which talks and Steiner lectures help me understand death and what comes after?'),
  ];

  const openPlans = () => { track('chat_paywall_shown'); router.push('/ask/plans'); };
  const mode = askOrPaywall({ paid: plan.active, left });

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || sending.current || !session || step !== 'ok') return;
    if (mode === 'paywall') { openPlans(); return; }
    sending.current = true;
    const before = msgs;
    const next = [...before, { role: 'user' as const, content: q }].slice(-KEEP);
    setMsgs(next);
    setDraft('');
    setNote(null);
    setBusy(true);
    const r = await askChat(next);
    setBusy(false);
    sending.current = false;
    if (r.kind === 'answer') {
      setMsgs((cur) => (cur === next ? [...next, { role: 'assistant' as const, content: r.answer }].slice(-KEEP) : cur));
      if (!plan.active) setQuestionsLeft(session.user.id, r.left);
      track('chat_asked', { paid: plan.active });
      return;
    }
    // The question did not count: take it back out so it can be asked again.
    setMsgs((cur) => (cur === next ? before : cur));
    setDraft(q);
    if (r.kind === 'limit') {
      const action = limitAction({ member: r.member, localActive: plan.active });
      if (action === 'month_limit') { setNote(t('ask.month_limit', 'You have used this month\'s questions. They start again on the 1st.')); return; }
      if (action === 'confirming') { setNote(t('ask.confirming', 'Your plan is being confirmed. Try again in a minute.')); return; }
      setQuestionsLeft(session.user.id, 0);
      openPlans();
    } else if (r.kind === 'signin') leaveTo('/saved/sign-in');
    else setNote(errorText(r.code));
  };

  useEffect(() => {
    // A question typed in the Home bar: send it once per submit (k), after sign-in if needed
    // ...and only after the person has agreed to send questions to the AI (Apple 5.1.2(i))
    if (!params.q || !params.k || handled.current === params.k || !session || step !== 'ok') return;
    handled.current = params.k;
    void send(params.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q, params.k, session, step]);

  if (!session) {
    return (
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.signedOut}>
        <H1>{t('ask.title_long', 'AnthroChat')}</H1>
        <Body>{t('ask.signin_body', 'Ask about schools, farms, events, doctors or books, and get an answer with links. Sign in or create a free account to start. Your first {n} questions are free.', { n: FREE_QUESTIONS })}</Body>
        <Button label={t('ask.signin_button', 'Sign in to ask')} onPress={() => leaveTo('/saved/sign-in')} />
      </ScrollView>
    );
  }

  if (step === 'wait') return <View style={{ flex: 1, backgroundColor: c.background }} />;

  if (step === 'ask') {
    // Apple 5.1.2(i): say an AI service gets the question (owner, 2026-12-23: no company name here; the privacy page names it) and get a clear yes before the first question leaves the phone
    return (
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.signedOut}>
        <H1>{t('ask.consent_title', 'Before you ask')}</H1>
        <Body>{t('ask.consent_body', 'Your questions are sent to an AI service that writes the answers. They are not used to train it, and we keep only a count of your questions.')}</Body>
        <Button label={t('ask.consent_agree', 'Agree and continue')} onPress={() => { agreeToAi(session.user.id); track('chat_consent_given'); }} />
        <Pressable onPress={() => (router.canDismiss() ? router.dismiss() : router.back())} accessibilityRole="button" hitSlop={8} style={styles.newChat}>
          <Text style={[styles.link, { color: c.goldText }]}>{t('ask.consent_later', 'Not now')}</Text>
        </Pressable>
      </ScrollView>
    );
  }

  const lastQ = [...msgs].reverse().find((m) => m.role === 'user')?.content ?? '';

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={isIOS ? 'padding' : undefined} keyboardVerticalOffset={isIOS ? 100 : 0}>
        <ScrollView ref={scroll} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
          keyboardDismissMode={isIOS ? 'interactive' : 'on-drag'} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          <View style={styles.inner}>
            {msgs.length === 0 ? (
              <View style={styles.intro}>
                <H1>{t('ask.intro_title', 'What are you looking for?')}</H1>
                <Body>{t('ask.intro_body', 'Ask about places, events, doctors or books. Every answer links to the listing or page it comes from.')}</Body>
                {starters.map((s) => (
                  <Pressable key={s} onPress={() => send(s)} accessibilityRole="button"
                    style={({ pressed }) => [styles.starter, { borderColor: c.goldText, backgroundColor: c.elevated, opacity: pressed ? 0.85 : 1 }]}>
                    <Text style={[styles.starterText, { color: c.text }]}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {msgs.map((m, i) => (m.role === 'user' ? (
              <View key={i} style={[styles.mine, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Text style={[styles.mineText, { color: c.text }]} selectable>{m.content}</Text>
              </View>
            ) : <Answer key={i} text={m.content} question={msgs[i - 1]?.content ?? ''} />))}
            {busy ? (
              <View style={styles.busy} accessibilityLiveRegion="polite">
                <ActivityIndicator color={c.goldText} />
                <Body muted>{t('ask.looking', 'Looking in the directory...')}</Body>
              </View>
            ) : null}
            {note ? <Text style={[styles.note, { color: c.goldText }]}>{note}</Text> : null}
            {msgs.length > 0 ? <Text style={[styles.small, { color: c.textMuted }]}>{t('ask.disclaimer', 'Answers can be wrong. Check the listing before you go. Not medical advice.')}</Text> : null}
            {lastQ && !busy ? (
              <Pressable onPress={() => leaveTo({ pathname: '/directory', params: { q: lastQ } })} accessibilityRole="button" hitSlop={8} style={styles.newChat}>
                <Text style={[styles.link, { color: c.goldText }]}>{t('ask.search_instead', 'Search the directory instead')}</Text>
              </Pressable>
            ) : null}
            {msgs.length > 0 && !busy ? (
              <Pressable onPress={() => { setMsgs([]); setNote(null); }} accessibilityRole="button" hitSlop={8} style={styles.newChat}>
                <Text style={[styles.link, { color: c.goldText }]}>{t('ask.new', 'New question')}</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>

        <View style={[styles.bar, { borderTopColor: c.border, backgroundColor: c.background }]}>
          <View style={styles.inner}>
            {mode === 'paywall' ? (
              <Button label={t('ask.keep_asking', 'Keep asking: see the plan')} onPress={openPlans} />
            ) : (
              <View style={styles.inputRow}>
                <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={() => send(draft)} returnKeyType="send" multiline={false}
                  placeholder={msgs.length ? t('ask.placeholder_more', 'Ask a follow-up') : t('ask.placeholder', 'Ask a question')}
                  placeholderTextColor={c.textMuted} accessibilityLabel={t('ask.placeholder', 'Ask a question')} maxLength={2000}
                  style={[styles.input, { color: c.text, backgroundColor: c.elevated, borderColor: c.border }]} />
                <Pressable onPress={() => send(draft)} disabled={busy || !draft.trim()} accessibilityRole="button" accessibilityLabel={t('ask.send', 'Send')}
                  style={({ pressed }) => [styles.send, { backgroundColor: c.gold, opacity: busy || !draft.trim() ? 0.5 : pressed ? 0.85 : 1 }]}>
                  <Icon name="arrow" size={20} color={c.onGold} />
                </Pressable>
              </View>
            )}
            <View style={styles.meta}>
              <Text style={[styles.small, { color: c.textMuted }]}>
                {mode === 'count' ? t('ask.left', '{n} of {total} free questions left', { n: left ?? 0, total: FREE_QUESTIONS }) : ''}
              </Text>
              <Text style={[styles.small, { color: c.textMuted }]}>{t('ask.not_medical', 'Not medical advice')}</Text>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  signedOut: { padding: Spacing.lg, gap: Spacing.md, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.md },
  intro: { gap: Spacing.sm },
  starter: { borderWidth: 1, borderRadius: Radius.pill, minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: 10 },
  starterText: { fontFamily: Fonts.bodySemi, fontSize: 15 },
  mine: { alignSelf: 'flex-end', maxWidth: '85%', borderWidth: 1, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10, marginTop: Spacing.sm },
  mineText: { fontFamily: Fonts.body, fontSize: 15.5, lineHeight: 22 },
  answer: { gap: Spacing.sm },
  answerText: { fontFamily: Fonts.body, fontSize: 15.5, lineHeight: 23 },
  sources: { paddingVertical: 0, gap: 0, overflow: 'hidden' },
  busy: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  note: { fontFamily: Fonts.bodySemi, fontSize: 14 },
  newChat: { minHeight: 44, justifyContent: 'center' },
  link: { fontFamily: Fonts.bodyBold, fontSize: 15 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Platform.OS === 'android' ? Spacing.sm : Spacing.xs },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 18, fontFamily: Fonts.body, fontSize: 16 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm, marginTop: -4 },
  small: { fontFamily: Fonts.body, fontSize: 12.5 },
  report: { alignSelf: 'flex-end' },
  reportTap: { alignSelf: 'flex-end', minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
});
