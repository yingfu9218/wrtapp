import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Minus, Plus } from 'lucide-react-native';

import {
  Card,
  ErrorState,
  LoadingState,
  Screen,
  SectionHeader,
  TopBar,
} from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors } from '@/theme/tokens';
import type { AppFilterUser } from '@/types/router';

export default function AppFilterWhitelistScreen() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const kind = params.kind === 'access' ? 'access' : 'app';
  const { repository } = useRouterSession();
  const state = useAsyncData(
    () => repository!.getAppFilterWhitelist(kind),
    repository,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const title = kind === 'app' ? '应用过滤白名单' : '访问控制白名单';

  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }

  const { entries, users } = state.data;
  const listed = new Set(entries.map((entry) => entry.mac.toUpperCase()));
  const available = users.filter((user) => !listed.has(user.mac.toUpperCase()));

  const change = async (user: AppFilterUser, whitelisted: boolean) => {
    setBusy(user.mac);
    try {
      await repository!.setAppFilterWhitelisted(kind, user.mac, whitelisted);
    } catch (reason) {
      Alert.alert(
        '操作失败',
        reason instanceof Error ? reason.message : '无法更新白名单',
      );
    } finally {
      await state.reload().catch(() => undefined);
      setBusy(null);
    }
  };

  const renderList = (items: AppFilterUser[], whitelisted: boolean, empty: string) =>
    items.length ? (
      <Card style={styles.list}>
        {items.map((user, index) => (
          <View key={user.mac} style={[styles.row, index > 0 && styles.border]}>
            <View style={styles.copy}>
              <AppText style={styles.name}>{user.name}</AppText>
              <Muted>
                {user.mac}
                {user.online ? ' · 在线' : ''}
              </Muted>
            </View>
            {busy === user.mac ? (
              <ActivityIndicator color={colors.blue} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${whitelisted ? '移出' : '加入'}白名单 ${user.name}`}
                disabled={busy != null}
                hitSlop={6}
                onPress={() => change(user, !whitelisted)}
                style={styles.button}>
                {whitelisted ? (
                  <Minus size={18} color={colors.red} />
                ) : (
                  <Plus size={18} color={colors.blueDark} />
                )}
              </Pressable>
            )}
          </View>
        ))}
      </Card>
    ) : (
      <Card style={styles.empty}><Muted>{empty}</Muted></Card>
    );

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title={title} />
      <SectionHeader title="不受限制的设备" />
      {renderList(entries, true, '白名单为空，所有设备都按规则限制。')}
      <SectionHeader title="可添加的设备" />
      {renderList(available, false, '没有其他已识别的设备。')}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 0 },
  row: {
    minHeight: 60,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  border: { borderTopWidth: 1, borderTopColor: colors.line },
  copy: { flex: 1, gap: 3 },
  name: { fontWeight: '700' },
  button: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { alignItems: 'center', paddingVertical: 24 },
});
