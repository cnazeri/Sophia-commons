import { Stack } from 'expo-router';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function StackLayout() {
  const c = useTheme();
  return (
    <Stack screenOptions={{
      headerBackButtonDisplayMode: 'minimal',   // just the arrow: iOS showed the previous route name ("< index")
      headerStyle: { backgroundColor: c.background }, headerTintColor: c.goldText, headerShadowVisible: false,
      headerTitleStyle: { fontFamily: Fonts.bodyBold, color: c.text }, contentStyle: { backgroundColor: c.background },
    }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="list" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="mine" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="password" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="account" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="home" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="privacy" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="feedback" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="sign-in" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="article/[id]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="admin/index" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="admin/[kind]" options={{ title: '', headerBackTitle: '' }} />
    </Stack>
  );
}
