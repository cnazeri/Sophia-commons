// The first time the app opens, ask once: "Find anthroposophy near you?" (owner, 2026-12-29).
// Our own question comes first, so the phone's location pop-up (which iOS shows only once) appears only for people
// who want it. "Show me" opens the directory with Near me on, which asks for location; it is never stored.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { track } from '@/lib/analytics';
import { t } from '@/lib/i18n';
import { ASKED, shouldAskNear } from '@/lib/near-prompt-rule';

const KEY = 'sc_near_asked_v1';
let started = false;   // once per app run, even if Home mounts again

export async function askNearOnFirstOpen(): Promise<void> {
  if (started) return;
  started = true;
  try {
    if (!shouldAskNear(await AsyncStorage.getItem(KEY))) return;
    await AsyncStorage.setItem(KEY, ASKED);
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
    // A nicety: if the phone's storage fails, nothing is shown and the app works as before
  }
}
