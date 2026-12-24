import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';

import { PrimaryButton } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useConfirmedAction } from '@/hooks/use-confirmed-action';
import { useFocusPolling } from '@/hooks/use-focus-polling';
import { formatBytes } from '@/lib/format';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';

const title = '活动连接';
const maxRows = 100;

export default function OpenClashConnectionsScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(
    () => repository!.getOpenClashConnections(),
    repository,
  );
  const { busy, execute } = useConfirmedAction(state.reload);
  const [query, setQuery] = useState('');

  useFocusPolling(async () => {
    state.setData(await repository!.getOpenClashConnections());
  });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (state.data ?? []).filter(
      (row) =>
        !needle ||
        [row.target, row.source, row.rule, row.chain].some((value) =>
          value.toLowerCase().includes(needle),
        ),
    );
  }, [query, state.data]);

  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState label="正在读取连接…" /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title={title} />
      <View style={styles.search}>
        <Search size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索域名、设备 IP、规则或节点"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
      </View>
      <Muted>
        共 {state.data.length} 条连接
        {query.trim() ? `，匹配 ${rows.length} 条` : ''}
        {rows.length > maxRows ? `，显示最近 ${maxRows} 条` : ''}
      </Muted>
      {rows.length ? (
        <Card style={styles.list}>
          {rows.slice(0, maxRows).map((row, index) => (
            <View key={row.id} style={[styles.row, index > 0 && styles.border]}>
              <View style={styles.copy}>
                <AppText kind="caption" style={styles.target} numberOfLines={1}>
                  {row.target}
                </AppText>
                <Muted>
                  {row.source} · {row.network}
                  {row.rule ? ` · ${row.rule}` : ''}
                </Muted>
                <AppText kind="caption" style={styles.chain}>
                  {row.chain}
                </AppText>
                <AppText kind="data" style={styles.traffic}>
                  ↓{formatBytes(row.downloadBytes)}  ↑{formatBytes(row.uploadBytes)}
                </AppText>
              </View>
              {busy === row.id ? (
                <ActivityIndicator size="small" color={colors.blue} />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`关闭连接 ${row.target}`}
                  disabled={busy != null}
                  hitSlop={8}
                  onPress={() =>
                    execute({
                      key: row.id,
                      run: () => repository!.closeOpenClashConnections(row.id),
                    })
                  }
                  style={styles.close}>
                  <X size={16} color={colors.red} />
                </Pressable>
              )}
            </View>
          ))}
        </Card>
      ) : (
        <Card><Muted>{query.trim() ? '没有匹配的连接。' : '当前没有活动连接。'}</Muted></Card>
      )}
      {state.data.length ? (
        <PrimaryButton
          danger
          label="关闭全部连接"
          loading={busy === 'all'}
          disabled={busy != null}
          onPress={() =>
            execute({
              key: 'all',
              confirm: {
                title: '关闭全部连接？',
                message: '经过 OpenClash 的下载、视频和通话会立即中断，应用通常会自动重连。',
                label: '全部关闭',
                danger: true,
              },
              run: () => repository!.closeOpenClashConnections(),
            })
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    height: 46,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 13,
  },
  input: { flex: 1, color: colors.ink, fontSize: 13, paddingVertical: 0 },
  list: { paddingVertical: 0 },
  row: { paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 10 },
  border: { borderTopWidth: 1, borderTopColor: colors.line },
  copy: { flex: 1, gap: 2 },
  target: { fontWeight: '700' },
  chain: { color: colors.blueDark },
  traffic: { color: colors.ink2, fontSize: 11 },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
