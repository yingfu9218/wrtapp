import { Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { WebView } from 'react-native-webview';

import { Card, Screen, TopBar } from '@/components/layout';
import { AppText } from '@/components/text';
import { useRouterSession } from '@/state/router-session';
import { colors } from '@/theme/tokens';

export default function LuciScreen() {
  const params = useLocalSearchParams<{ title?: string; path?: string }>();
  const { repository, mode } = useRouterSession();
  const rpc = repository?.rpc;
  const path =
    typeof params.path === 'string' && params.path.startsWith('/cgi-bin/luci/')
      ? params.path
      : '/cgi-bin/luci/';
  const uri = rpc ? new URL(path, `${rpc.baseUrl}/`).toString() : '';
  const cookie = rpc
    ? `sysauth_http=${rpc.sessionId}; sysauth_https=${rpc.sessionId}`
    : '';

  if (mode === 'demo' || !rpc) {
    return (
      <Screen>
        <TopBar title={params.title || 'LuCI'} />
        <Card style={styles.message}>
          <AppText>演示模式没有可打开的 LuCI 页面。</AppText>
        </Card>
      </Screen>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <Screen>
        <TopBar title={params.title || 'LuCI'} />
        <Card style={styles.message}>
          <AppText>
            Web 端受浏览器同源策略限制，不能安全注入路由器会话。请在 iOS 或 Android 开发构建中使用内嵌 LuCI。
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <TopBar title={params.title || 'LuCI'} />
      </View>
      <WebView
        source={{ uri, headers: { Cookie: cookie } }}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface, paddingTop: 52 },
  top: { paddingHorizontal: 20, paddingBottom: 6 },
  webview: { flex: 1 },
  message: { backgroundColor: colors.surfaceSoft },
});
