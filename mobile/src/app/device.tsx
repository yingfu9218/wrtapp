import { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Cable,
  Clock3,
  Radio,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react-native';

import { PrimaryButton } from '@/components/buttons';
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
import { colors, radii } from '@/theme/tokens';

export default function DeviceScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { repository } = useRouterSession();
  const state = useAsyncData(async () => {
    const dashboard = await repository!.getDashboard();
    const device = dashboard.devices.find((item) => item.id === id);
    if (!device) throw new Error('当前设备列表中已找不到这台设备');
    const timeControl = dashboard.capabilities.timeControl
      ? await repository!.getTimeControl().catch(() => null)
      : null;
    const rule = timeControl?.rules.find(
      (item) => item.mac.toUpperCase() === device.mac.toUpperCase(),
    );
    return { dashboard, device, rule };
  }, `${repository?.mode}:${id}`);
  const focusedOnce = useRef(false);
  const reload = state.reload;

  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) reload().catch(() => undefined);
      else focusedOnce.current = true;
    }, [reload]),
  );

  if (state.loading && !state.data) {
    return <Screen><TopBar title="设备详情" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="设备详情" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }

  const { dashboard, device, rule } = state.data!;
  const ConnectionIcon = device.connection === 'wireless' ? Wifi : Cable;

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title="设备详情" />

      <View style={styles.hero}>
        <View style={styles.deviceIcon}>
          <Smartphone size={30} color={colors.blueDark} />
        </View>
        <View style={styles.heroCopy}>
          <AppText kind="headline">{device.name}</AppText>
          <View style={styles.statusLine}>
            <View style={styles.onlineDot} />
            <Muted>路由器已发现</Muted>
            {rule ? <ShieldCheck size={15} color={colors.green} /> : null}
          </View>
        </View>
      </View>

      <SectionHeader title="网络信息" />
      <Card style={styles.infoCard}>
        <InfoRow label="MAC 地址" value={device.mac} />
        <InfoRow label="IPv4" value={device.ipv4 || '未分配'} />
        <InfoRow label="IPv6" value={device.ipv6 || '未分配'} />
        <InfoRow
          label="连接方式"
          value={device.connection === 'wireless' ? '无线 Wi-Fi' : '有线网络'}
          icon={<ConnectionIcon size={17} color={colors.blueDark} />}
        />
        {device.interfaceName ? (
          <InfoRow label="无线接口" value={device.interfaceName} />
        ) : null}
        {device.signalDbm != null ? (
          <InfoRow
            label="信号强度"
            value={`${device.signalDbm} dBm`}
            icon={<Radio size={17} color={colors.blueDark} />}
            last
          />
        ) : null}
      </Card>

      <SectionHeader title="上网管控" />
      {dashboard.capabilities.timeControl ? (
        <Card style={styles.controlCard}>
          <View style={styles.controlIdentity}>
            <View style={styles.controlIcon}>
              <Clock3 size={20} color={colors.blueDark} />
            </View>
            <View style={styles.controlCopy}>
              <AppText style={styles.controlTitle}>
                {rule ? rule.comment : '尚未设置 TimeControl'}
              </AppText>
              <Muted>
                {rule
                  ? `${rule.timeStart}–${rule.timeEnd} · ${rule.enabled ? '已启用' : '已停用'}`
                  : '可为这台设备设置阻止时段和每日配额'}
              </Muted>
            </View>
          </View>
          <PrimaryButton
            label={rule ? '编辑设备规则' : '添加设备规则'}
            onPress={() =>
              router.push({
                pathname: '/timecontrol/rule',
                params: rule
                  ? { section: rule.section }
                  : { mac: device.mac, name: device.name },
              })
            }
          />
        </Card>
      ) : (
        <Card>
          <Muted>当前固件未安装 TimeControl，暂无可执行的设备管控操作。</Muted>
        </Card>
      )}

      <Pressable onPress={state.reload} style={styles.refresh}>
        <AppText kind="caption" style={styles.refreshText}>重新读取设备状态</AppText>
      </Pressable>
    </Screen>
  );
}

function InfoRow({
  label,
  value,
  icon,
  last,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
  last?: boolean;
}) {
  return (
    <View style={[styles.infoRow, last && styles.lastRow]}>
      <Muted>{label}</Muted>
      <View style={styles.infoValue}>
        {icon}
        <AppText kind="data">{value}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 16,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceBlue,
  },
  deviceIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: { flex: 1, gap: 6 },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.green },
  infoCard: { paddingVertical: 0 },
  infoRow: {
    minHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  lastRow: { borderBottomWidth: 0 },
  infoValue: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 7,
  },
  controlCard: { gap: 15 },
  controlIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  controlIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlCopy: { flex: 1, gap: 4 },
  controlTitle: { fontWeight: '700' },
  refresh: { alignItems: 'center', paddingVertical: 8 },
  refreshText: { color: colors.blueDark, fontWeight: '700' },
});
