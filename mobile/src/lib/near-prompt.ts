// After a member signs in, ask once: "Find anthroposophy near you?" (owner, 2026-12-29).
// "Show me" opens the directory with Near me on; only then does the phone ask for location (it is never stored).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { track } from '@/lib/analytics';
import { t } from '@/lib/i18n';
import { markAsked, parseAsked, shouldAskNear } from '@/lib/near-prompt-rule';
import { supabase } from '@/lib/supabase';

const KEY = 'sc_near_asked_v1';

export async function askNearAfterSignIn(): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user?.id;
    const asked = parseAsked(await AsyncStorage.getItem(KEY));
    if (!uid || !shouldAskNear(asked, uid)) return;
    await AsyncStorage.setItem(KEY, JSON.stringify(markAsked(asked, uid)));
    Alert.alert(
      t('app.near_prompt_title', 'Find anthroposophy near you?'),
      t('app.near_prompt_text', 'See the Waldorf schools, farms and groups closest to you.'),
      [
        { text: t('app.near_prompt_no', 'Not now'), style: 'cancel', onPress: () => track('near_prompt_no') },
        {
          text: t('app.near_prompt_yes', 'Show me'),
          onPress: () => {
            track('near_prompt_yes');
            router.push({ pathname: '/directory', params: { near: String(Date.now()) } });
          },
        },
      ],
    );
  } catch {
    // The prompt is a nicety: if storage or the session read fails, sign-in still works and nothing is shown
  }
}
