import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RouterSessionProvider } from '@/state/router-session';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RouterSessionProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
          <Stack.Screen name="index" options={{ animation: 'none' }} />
          <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
          <Stack.Screen name="openclash/index" />
          <Stack.Screen name="openclash/dashboard" />
          <Stack.Screen name="openclash/proxies" />
          <Stack.Screen name="openclash/connections" />
          <Stack.Screen name="openclash/configs" />
          <Stack.Screen name="openclash/settings" />
          <Stack.Screen name="openclash/logs" />
          <Stack.Screen name="appfilter/index" />
          <Stack.Screen name="appfilter/rule" />
          <Stack.Screen name="appfilter/whitelist" />
          <Stack.Screen name="timecontrol/index" />
          <Stack.Screen name="ddns/index" />
          <Stack.Screen name="upnp/index" />
          <Stack.Screen name="wifi/edit" />
          <Stack.Screen name="wifi/scan" />
          <Stack.Screen name="health/index" />
          <Stack.Screen name="diagnostics/index" />
          <Stack.Screen name="system/logs" />
          <Stack.Screen name="system/scheduled-reboot" />
          <Stack.Screen name="system/reboot" />
          <Stack.Screen name="device" />
          <Stack.Screen name="luci" />
          <Stack.Screen
            name="timecontrol/rule"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
        </Stack>
      </RouterSessionProvider>
    </SafeAreaProvider>
  );
}
