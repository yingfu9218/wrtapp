import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Gauge,
  Network,
  Shield,
  Users,
} from 'lucide-react-native';

import { Card, ErrorState, LoadingState, Screen, SectionHeader } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii, space } from '@/theme/tokens';

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return `${days} 天 ${hours} 小时`;
}

function rate(value?: number) {
  return value == null ? '—' : value.toFixed(1);
}

export default function OverviewScreen() {
  const router = useRouter();
  const { repository, mode } = useRouterSession();
  const state = useAsyncData(
    () => repository!.getDashboard(),
    repository,
  );
  const setData = state.setData;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let inFlight = false;
      const poll = async () => {
        if (inFlight) return;
        inFlight = true;
        try {
          const live = await repository!.getDashboardLive();
          if (active) {
            setData((current) => (current ? { ...current, ...live } : current));
          }
        } catch {
          // 自动刷新失败时保留最近一次成功数据，手动下拉可查看具体错误。
        } finally {
          inFlight = false;
        }
      };
      const timer = setInterval(poll, 3000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [repository, setData]),
  );

  if (state.loading && !state.data) return <Screen><LoadingState /></Screen>;
  if (state.error && !state.data) {
    return <Screen><ErrorState message={state.error} onRetry={state.reload} /></Screen>;
  }
  const data = state.data!;
  const healthyServices = data.services
    .filter((item) => item.installed && item.running !== false)
    .map((item) => item.title)
    .join(' · ');

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <AppText kind="title">{data.routerName}</AppText>
          <Muted>
            {data.model} · 已运行 {formatUptime(data.uptimeSeconds)}
          </Muted>
        </View>
        {mode === 'demo' ? (
          <View style={styles.demoBadge}>
            <AppText kind="caption" style={styles.demoText}>演示</AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.wanCard}>
        <View style={styles.wanTop}>
          <View style={styles.statusLine}>
            <View style={[styles.statusDot, !data.wanConnected && styles.statusDotOff]} />
            <AppText style={styles.whiteText}>
              {data.wanConnected ? '互联网连接正常' : '互联网未连接'}
            </AppText>
          </View>
          <AppText kind="data" style={styles.darkMuted}>
            {data.latencyMs == null ? (data.uplinkViaLan ? 'LAN' : 'WAN') : `${data.latencyMs} ms`}
          </AppText>
        </View>
        <AppText kind="data" style={styles.darkMuted}>
          {data.wanAddress || '未获取公网地址'}
          {data.uplinkViaLan ? ' · 经 LAN 网关上网' : ''}
        </AppText>
        <View style={styles.trafficRow}>
          <View style={styles.trafficBox}>
            <View style={styles.trafficLabel}>
              <ArrowDown size={15} color="#7BC7ED" />
              <AppText kind="caption" style={styles.darkMuted}>下载</AppText>
            </View>
            <AppText kind="title" style={styles.trafficValue}>{rate(data.downloadMbps)}</AppText>
            <AppText kind="caption" style={styles.unit}>Mbps</AppText>
          </View>
          <View style={styles.trafficBox}>
            <View style={styles.trafficLabel}>
              <ArrowUp size={15} color="#7BC7ED" />
              <AppText kind="caption" style={styles.darkMuted}>上传</AppText>
            </View>
            <AppText kind="title" style={styles.trafficValue}>{rate(data.uploadMbps)}</AppText>
            <AppText kind="caption" style={styles.unit}>Mbps</AppText>
          </View>
        </View>
      </View>

      <SectionHeader
        title="设备健康"
        action={
          <Pressable onPress={() => router.push('/health' as Href)}>
            <AppText kind="caption" style={styles.sectionLink}>查看详情 ›</AppText>
          </Pressable>
        }
      />
      <View style={styles.metrics}>
        {[
          ['CPU', data.cpuPercent, '%'],
          ['内存', data.memoryPercent, '%'],
          ['温度', data.temperatureC, '°'],
        ].map(([label, value, unit], index) => (
          <View key={String(label)} style={[styles.metric, index === 1 && styles.metricMiddle]}>
            <Muted>{label}</Muted>
            <View style={styles.metricValueLine}>
              <AppText style={styles.metricValue}>{value ?? '—'}</AppText>
              <AppText kind="caption">{value == null ? '' : unit}</AppText>
            </View>
            <AppText kind="caption" style={styles.good}>
              {value == null ? '未提供' : '正常'}
            </AppText>
          </View>
        ))}
      </View>

      <SectionHeader title="快捷操作" />
      <View style={styles.quickGrid}>
        <QuickAction
          icon={<Users size={21} color={colors.blueDark} />}
          label="设备"
          detail={`${data.devices.length} 在线`}
          onPress={() => router.push('/(tabs)/devices')}
        />
        <QuickAction
          icon={<Gauge size={21} color={colors.blueDark} />}
          label="OpenClash"
          detail={data.capabilities.openClash ? '管理服务' : '未安装'}
          onPress={() =>
            data.capabilities.openClash && router.push('/openclash')
          }
        />
        <QuickAction
          icon={<Activity size={21} color={colors.blueDark} />}
          label="TimeControl"
          detail={data.capabilities.timeControl ? '设备规则' : '未安装'}
          onPress={() =>
            data.capabilities.timeControl && router.push('/timecontrol')
          }
        />
        <QuickAction
          icon={<Network size={21} color={colors.blueDark} />}
          label="诊断"
          detail="实时检查"
          onPress={() => router.push('/diagnostics' as Href)}
        />
      </View>

      {healthyServices ? (
        <Card style={styles.serviceStrip}>
          <Shield size={18} color={colors.blueDark} />
          <AppText kind="caption" style={styles.serviceText}>
            {healthyServices} 运行正常
          </AppText>
        </Card>
      ) : null}
    </Screen>
  );
}

function QuickAction({
  icon,
  label,
  detail,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  detail: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
      {icon}
      <AppText kind="caption" style={styles.quickLabel}>{label}</AppText>
      <AppText kind="caption" style={styles.quickDetail}>{detail}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerCopy: { gap: 3 },
  demoBadge: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.amberSoft,
  },
  demoText: { color: colors.amber, fontWeight: '700' },
  wanCard: {
    padding: 16,
    borderRadius: radii.xl,
    backgroundColor: colors.ink,
    gap: 14,
  },
  wanTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#48DB97' },
  statusDotOff: { backgroundColor: colors.red },
  whiteText: { color: colors.surface, fontWeight: '700' },
  darkMuted: { color: '#B6C2CA' },
  trafficRow: { flexDirection: 'row', gap: 12 },
  trafficBox: {
    flex: 1,
    minHeight: 70,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: '#273238',
  },
  trafficLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  trafficValue: { color: colors.surface, fontSize: 23, marginTop: 6 },
  unit: { position: 'absolute', left: 72, bottom: 14, color: '#91A0A8', fontSize: 8 },
  metrics: { flexDirection: 'row' },
  metric: { flex: 1, paddingHorizontal: 12, gap: 3 },
  metricMiddle: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.line },
  metricValueLine: { flexDirection: 'row', alignItems: 'baseline', gap: 1 },
  metricValue: { fontSize: 20 },
  good: { color: colors.green },
  quickGrid: { flexDirection: 'row', gap: 10 },
  quickAction: {
    flex: 1,
    minHeight: 82,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickLabel: { fontWeight: '700' },
  quickDetail: { color: colors.muted, fontSize: 9 },
  pressed: { opacity: 0.65 },
  serviceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 0,
    backgroundColor: colors.surfaceBlue,
    paddingVertical: 11,
  },
  serviceText: { color: colors.blueDark, fontWeight: '700' },
  sectionLink: { color: colors.blueDark, fontWeight: '700' },
});
