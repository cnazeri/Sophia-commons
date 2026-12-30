// The Ask plan (paywall, design 2026-12-09): shown when the 10 free questions are used. Yearly $59.99
// (Save 28%) or monthly $6.99, up to 100 questions a month, auto-renewing. Store prices replace the
// US prices once they load. Restore purchases, Terms and Privacy as the stores require.
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { GOLD_TINT } from '@/components/redesign';
import { Body, H1 } from '@/components/ui';
import { Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { type ChatPlanId, FREE_QUESTIONS, planLines } from '@/lib/chat-plans';
import { t } from '@/lib/i18n';
import { buy, loadPackages, restore, type StorePackages, useChatPlan } from '@/lib/purchases';
import { SITE } from '@/lib/supabase';


function PlanOption({ id, on, onPick, save, meta }: { id: ChatPlanId; on: boolean; onPick: (id: ChatPlanId) => void; save: number; meta: string }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => onPick(id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
      style={[styles.option, { borderColor: on ? c.gold : c.border, borderWidth: on ? 2 : 1, backgroundColor: c.elevated }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.optionHead}>
          <Text style={[styles.optionTitle, { color: c.text }]}>{id === 'yearly' ? t('ask.yearly', 'Yearly') : t('ask.monthly', 'Monthly')}</Text>
          {id === 'yearly' ? (
            <View style={[styles.save, { backgroundColor: GOLD_TINT }]}>
              <Text style={[styles.saveText, { color: c.goldText }]}>{t('ask.save', 'Save {n}%', { n: save })}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.optionMeta, { color: c.textSecondary }]}>{meta}</Text>
      </View>
      <View style={[styles.radio, { borderColor: on ? c.gold : c.border, backgroundColor: on ? c.gold : 'transparent' }]}>
        {on ? <Icon name="check" size={14} color={c.onGold} /> : null}
      </View>
    </Pressable>
  );
}

export default function PlansScreen() {
  const c = useTheme();
  const plan = useChatPlan();
  const [pick, setPick] = useState<ChatPlanId>('yearly');
  const [pkgs, setPkgs] = useState<StorePackages>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => { loadPackages().then(setPkgs).catch(() => undefined); }, []);
  useEffect(() => { if (plan.active) router.back(); }, [plan.active]);

  // Store prices in the local currency once both load; US prices until then, never mixed.
  const lines = planLines({ monthly: pkgs.monthly?.product, yearly: pkgs.yearly?.product });
  const save = lines.save;

  const onBuy = async () => {
    setBusy(true);
    const r = await buy(pkgs[pick]);
    setBusy(false);
    if (r === 'bought' || r === 'cancelled') return;
    if (r === 'unavailable') Alert.alert(t('ask.plans_unavailable_title', 'Not available yet'), t('ask.plans_unavailable', 'The plan can not be bought in this version of the app yet.'));
    else if (r === 'signin') Alert.alert(t('ask.plans_failed', 'The purchase did not go through'), t('ask.plans_signin', 'Sign in again, then try once more. Nothing was charged.'));
    else if (r === 'not_confirmed') Alert.alert(t('ask.plans_failed', 'The purchase did not go through'), t('ask.plans_not_confirmed', 'The store did not confirm the plan. Try Restore purchases.'));
    else Alert.alert(t('ask.plans_failed', 'The purchase did not go through'), t('ask.plans_try_again', 'Please try again in a moment.'));
  };
  const onRestore = async () => {
    setBusy(true);
    const r = await restore();
    setBusy(false);
    if (r === 'none') Alert.alert(t('ask.restore_none_title', 'Nothing to restore'), t('ask.restore_none', 'No AnthroChat plan was found for this store account.'));
    else if (r === 'signin') Alert.alert(t('ask.restore_failed', 'Restore did not work'), t('ask.plans_signin', 'Sign in again, then try once more. Nothing was charged.'));
    else if (r === 'failed' || r === 'unavailable') Alert.alert(t('ask.restore_failed', 'Restore did not work'), t('ask.plans_try_again', 'Please try again in a moment.'));
  };

  const option = (id: ChatPlanId) => (
    <PlanOption key={id} id={id} on={pick === id} onPick={setPick} save={save}
      meta={id === 'yearly' ? (lines.perMonth ? t('ask.yearly_meta', '{price} a year, {month} a month', { price: lines.yearly, month: lines.perMonth })
        : t('ask.yearly_meta_short', '{price} a year', { price: lines.yearly }))
        : t('ask.monthly_meta', '{price} a month', { price: lines.monthly })} />
  );

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.page}>
      <View style={styles.inner}>
        <Text style={[styles.kicker, { color: c.goldText }]}>{t('ask.plans_kicker', "You've used your {n} free questions", { n: FREE_QUESTIONS })}</Text>
        <H1>{t('ask.plans_title', 'Keep asking')}</H1>
        <Body>{t('ask.plans_body', 'Up to 100 questions a month about schools, farms, events, doctors and books, each answer with links to its sources.')}</Body>

        {option('yearly')}
        {option('monthly')}

        <Button label={busy ? t('ask.plans_wait', 'One moment...') : t('ask.continue', 'Continue')} onPress={onBuy} disabled={busy} />
        <View style={styles.links}>
          <Pressable onPress={onRestore} disabled={busy} accessibilityRole="button" style={styles.link}>
            <Text style={[styles.linkText, { color: c.goldText }]}>{t('ask.restore', 'Restore purchases')}</Text>
          </Pressable>
          <Pressable onPress={() => WebBrowser.openBrowserAsync(SITE + '/terms')} accessibilityRole="link" style={styles.link}>
            <Text style={[styles.linkText, { color: c.goldText }]}>{t('app.terms', 'Terms')}</Text>
          </Pressable>
          <Pressable onPress={() => WebBrowser.openBrowserAsync(SITE + '/privacy')} accessibilityRole="link" style={styles.link}>
            <Text style={[styles.linkText, { color: c.goldText }]}>{t('app.privacy_title', 'Privacy')}</Text>
          </Pressable>
        </View>
        <Text style={[styles.fine, { color: c.textMuted }]}>
          {t('ask.plans_fine', 'The plan renews automatically until you cancel it in your store account settings, at least 24 hours before the period ends. Payment is charged to your store account.')}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.md },
  kicker: { fontFamily: Fonts.bodyBold, fontSize: 13, letterSpacing: 0.4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderRadius: 14, padding: Spacing.lg, minHeight: 72 },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  optionTitle: { fontFamily: Fonts.bodyBold, fontSize: 17 },
  optionMeta: { fontFamily: Fonts.body, fontSize: 14 },
  save: { borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  saveText: { fontFamily: Fonts.bodyBold, fontSize: 11.5 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', columnGap: Spacing.lg },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: Fonts.bodyBold, fontSize: 14 },
  fine: { fontFamily: Fonts.body, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
