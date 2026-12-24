import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { RefreshCcw } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import {
  Card,
  ErrorState,
  LoadingState,
  Screen,
  TopBar,
} from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors } from '@/theme/tokens';

const title = 'MetaCubeXD';

export default function OpenClashDashboardScreen() {
  const { repository, mode } = useRouterSession();
  const state = useAsyncData(
    () => repository!.getOpenClashDashboard(),
    repository,
  );
  const [webError, setWebError] = useState<string | null>(null);

  const retry = () => {
    setWebError(null);
    state.reload().catch(() => undefined);
  };

  const unavailable =
    mode === 'demo'
      ? ['演示模式不可用', '连接真实路由器后可以打开管理面板。']
      : Platform.OS === 'web'
        ? ['Web 端不可用', '请在 iOS 或 Android App 中打开管理面板。']
        : state.data?.state === 'missing'
          ? ['未安装 MetaCubeXD', '请在 OpenClash 的 LuCI 页面下载该面板后重试。']
          : state.data?.state === 'stopped'
            ? ['OpenClash 未运行', '管理面板由 Clash 核心提供，请先启动 OpenClash。']
            : null;
  if (unavailable) {
    return (
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <TopBar title={title} />
        <Card>
          <AppText kind="headline">{unavailable[0]}</AppText>
          <Muted>{unavailable[1]}</Muted>
        </Card>
      </Screen>
    );
  }
  if (state.loading || state.refreshing) {
    return <Screen><TopBar title={title} /><LoadingState label="正在连接控制器…" /></Screen>;
  }
  const error = webError ?? state.error;
  const { url, origin } = state.data ?? {};
  if (error || !url || !origin) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState
          message={error ?? '无法打开管理面板'}
          onRetry={retry}
        />
      </Screen>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.top}>
        <TopBar
          title={title}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="重新加载"
              hitSlop={8}
              onPress={retry}>
              <RefreshCcw size={18} color={colors.ink} />
            </Pressable>
          }
        />
      </View>
      <WebView
        source={{ uri: url }}
        originWhitelist={['http://*', 'https://*']}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        setSupportMultipleWindows={false}
        // 面板只在控制器来源内导航，外部链接交给系统浏览器。
        onShouldStartLoadWithRequest={(request) => {
          if (request.url.startsWith(`${origin}/`)) return true;
          if (/^https?:\/\//i.test(request.url)) {
            Linking.openURL(request.url).catch(() => undefined);
          }
          return false;
        }}
        onError={({ nativeEvent }) =>
          setWebError(nativeEvent.description || '管理面板加载失败')
        }
        onHttpError={({ nativeEvent }) => {
          // 只处理面板页面本身，忽略图标等子资源的错误。
          if (nativeEvent.url.startsWith(`${origin}/ui/metacubexd/`) &&
            /\/metacubexd\/(?:[?#]|$)/.test(nativeEvent.url)) {
            setWebError(`管理面板返回 HTTP ${nativeEvent.statusCode}`);
          }
        }}
        style={styles.webview}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  top: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6 },
  webview: { flex: 1 },
});
