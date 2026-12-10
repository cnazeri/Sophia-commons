import { Stack } from 'expo-router';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

export default function StackLayout() {
  const c = useTheme();
  return (
    <Stack screenOptions={{
      headerBackButtonDisplayMode: 'minimal',   // just the arrow: iOS showed the previous route name ("< index")
      headerStyle: { backgroundColor: c.background }, headerTintColor: c.goldText, headerShadowVisible: false,
      headerTitleStyle: { fontFamily: Fonts.bodyBold, color: c.text }, contentStyle: { backgroundColor: c.background },
    }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="article/[id]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="jobs/index" options={{ title: t('app.jobs', 'Jobs'), headerBackTitle: '' }} />
      <Stack.Screen name="jobs/[id]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="media/index" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="media/talks" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="media/blogs" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="media/podcasts" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="media/steiner" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="media/[kind]/[id]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/index" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/event" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/place" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/job" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/community" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/review" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="post/mine" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="admin/index" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="admin/[kind]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="community/[slug]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="day/[key]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="ask/index" options={{ title: t('ask.title', 'Ask'), headerBackTitle: '' }} />
      <Stack.Screen name="ask/plans" options={{ title: '', headerBackTitle: '' }} />
    </Stack>
  );
}
