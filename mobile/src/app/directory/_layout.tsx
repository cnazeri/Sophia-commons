import { Stack } from 'expo-router';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function DirectoryLayout() {
  const c = useTheme();
  return (
    <Stack screenOptions={{
      headerBackButtonDisplayMode: 'minimal',   // just the arrow: iOS showed the previous route name ("< index")
      headerStyle: { backgroundColor: c.background }, headerTintColor: c.goldText, headerShadowVisible: false,
      headerTitleStyle: { fontFamily: Fonts.bodyBold, color: c.text }, contentStyle: { backgroundColor: c.background },
    }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '', headerBackTitle: '' }} />
      <Stack.Screen name="remedies" options={{ title: '', headerBackTitle: '' }} />
    </Stack>
  );
}
