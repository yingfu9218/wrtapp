import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { radii } from '@/theme/tokens';
import type { OpenClashLogEntry, OpenClashLogs } from '@/types/router';

const title = 'OpenClash 日志';

const levelColors: Record<OpenClashLogEntry['level'], string> = {
  error: '#FF7B7B',
  warning: '#F4B95E',
  info: '#6FC7FF',
  debug: '#A9B8C4',
};

export default function OpenClashLogsScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getOpenClashLogs(), repository);
  const [source, setSource] = useState<keyof OpenClashLogs>('plugin');
  const [problemsOnly, setProblemsOnly] = useState(false);

  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState label="正在读取日志…" /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }
  const entries = state.data[source].filter(
    (entry) => !problemsOnly || entry.level === 'error' || entry.level === 'warning',
  );

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title={title} />
      <View style={styles.chips}>
        <Chip
          label="插件日志"
          selected={source === 'plugin'}
          onPress={() => setSource('plugin')}
        />
        <Chip
          label="核心日志"
          selected={source === 'core'}
          onPress={() => setSource('core')}
        />
        <Chip
          label="仅警告和错误"
          selected={problemsOnly}
          onPress={() => setProblemsOnly(!problemsOnly)}
        />
      </View>
      <Muted>最新的在最前面，下拉刷新。链接路径和密钥已隐藏。</Muted>
      {entries.length ? (
        <View style={styles.terminal}>
          {entries.map((entry, index) => (
            <View key={`${source}-${index}`} style={styles.entry}>
              <AppText kind="data" style={styles.meta}>
                {entry.time}{' '}
                <AppText kind="data" style={{ color: levelColors[entry.level], fontSize: 10 }}>
                  {entry.level}
                </AppText>
              </AppText>
              <AppText kind="data" selectable style={styles.message}>
                {entry.message}
              </AppText>
            </View>
          ))}
        </View>
      ) : (
        <Card><Muted>{problemsOnly ? '没有警告或错误。' : '暂无日志。'}</Muted></Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  terminal: { borderRadius: radii.lg, backgroundColor: '#101820', padding: 15, gap: 12 },
  entry: { gap: 3 },
  meta: { color: '#768691', fontSize: 10 },
  message: { color: '#D4DEE5', fontSize: 11, lineHeight: 17 },
});
