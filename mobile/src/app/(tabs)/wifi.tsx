import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import {
  ChevronRight,
  LockKeyhole,
  Radio,
  ScanSearch,
  Wifi as WifiIcon,
} from 'lucide-react-native';

import { Card, ErrorState, LoadingState, Screen } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, space } from '@/theme/tokens';
import type { WifiNetwork } from '@/types/router';

export default function WifiScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getDashboard(), repository);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (state.loading && !state.data) return <Screen><LoadingState /></Screen>;
  if (state.error && !state.data) {
    return <Screen><ErrorState message={state.error} onRetry={state.reload} /></Screen>;
  }

  const changeEnabled = async (network: WifiNetwork, enabled: boolean) => {
    const apply = async () => {
      setBusyId(network.id);
      try {
        await repository!.setWifiEnabled(network, enabled);
        await state.reload();
      } catch (reason) {
        Alert.alert('修改失败', reason instanceof Error ? reason.message : '无法修改 Wi-Fi');
      } finally {
        setBusyId(null);
      }
    };
    if (!enabled) {
      Alert.alert(
        `关闭 ${network.ssid}？`,
        '如果手机正连接此 Wi-Fi，应用会立即与路由器断开。',
        [
          { text: '取消', style: 'cancel' },
          { text: '确认关闭', style: 'destructive', onPress: apply },
        ],
      );
    } else {
      await apply();
    }
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={styles.heading}>
        <AppText kind="title">无线网络</AppText>
        <Muted>读取 network.wireless 状态；开关会提交 UCI 并重载无线网络</Muted>
      </View>

      <Pressable
        onPress={() => router.push('/wifi/scan' as Href)}
        style={({ pressed }) => [styles.scanEntry, pressed && styles.pressed]}>
        <View style={styles.scanIcon}>
          <ScanSearch size={23} color={colors.green} />
        </View>
        <View style={styles.networkCopy}>
          <AppText kind="headline">环境扫描</AppText>
          <Muted>扫描周边网络、分析信道占用并应用推荐信道</Muted>
        </View>
        <ChevronRight size={19} color={colors.muted} />
      </Pressable>

      {(state.data?.wifi ?? []).map((network) => (
        <View key={network.id} style={styles.networkCard}>
          <View style={styles.networkTop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`编辑 Wi-Fi ${network.ssid}`}
              onPress={() =>
                router.push(
                  `/wifi/edit?id=${encodeURIComponent(network.id)}` as Href,
                )
              }
              style={({ pressed }) => [
                styles.networkIdentity,
                pressed && styles.pressed,
              ]}>
              <View style={styles.iconBox}>
                <WifiIcon size={23} color={colors.blueDark} />
              </View>
              <View style={styles.networkCopy}>
                <AppText kind="headline">{network.ssid}</AppText>
                <AppText kind="caption" style={styles.activeLabel}>
                  {network.enabled ? '广播中' : '已关闭'}
                </AppText>
              </View>
              <ChevronRight size={19} color={colors.muted} />
            </Pressable>
            <Switch
              value={network.enabled}
              disabled={busyId === network.id}
              onValueChange={(value) => changeEnabled(network, value)}
              trackColor={{ false: colors.line, true: colors.green }}
            />
          </View>
          <View style={styles.meta}>
            <View style={styles.metaItem}>
              <Radio size={16} color={colors.muted} />
              <AppText kind="caption" style={styles.metaText}>
                {network.band}
                {network.channel ? ` · 信道 ${network.channel}` : ''}
              </AppText>
            </View>
            <View style={styles.metaItem}>
              <LockKeyhole size={16} color={colors.muted} />
              <AppText kind="caption" style={styles.metaText}>
                {network.encryption}
              </AppText>
            </View>
          </View>
        </View>
      ))}

      {!state.data?.wifi.length ? (
        <Card style={styles.empty}>
          <WifiIcon size={26} color={colors.muted} />
          <AppText kind="caption" style={styles.emptyText}>
            未找到 AP 模式的无线接口
          </AppText>
        </Card>
      ) : null}

      <Card style={styles.notice}>
        <AppText kind="caption" style={styles.noticeText}>
          点击 Wi-Fi 名称可修改 SSID、加密方式、密码和隐藏广播。保存后无线网络会立即重载，当前连接可能短暂中断。
        </AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 3 },
  networkCard: {
    gap: space.lg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
    backgroundColor: colors.surface,
  },
  scanEntry: {
    borderRadius: 15,
    padding: 15,
    backgroundColor: colors.greenSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scanIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  networkTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  networkIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  networkCopy: { flex: 1, gap: 3 },
  activeLabel: { color: colors.green },
  meta: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { color: colors.ink2 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  emptyText: { color: colors.muted },
  notice: { borderWidth: 0, backgroundColor: colors.amberSoft },
  noticeText: { color: '#8C5C1C' },
  pressed: { opacity: 0.62 },
});
