import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  CheckCircle2,
  Cpu,
  HardDrive,
  Radio,
  Thermometer,
  Wifi,
} from 'lucide-react-native';

import { Card, ErrorState, LoadingState, Screen, SectionHeader, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';

function uptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days} 天 ${hours} 小时 ${minutes} 分钟`;
}

export default function HealthScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getDashboard(), repository);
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
          // 静默轮询不覆盖当前可用数据。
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

  if (state.loading && !state.data) {
    return <Screen><TopBar title="设备健康" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="设备健康" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  const availableMetrics = [
    data.cpuPercent,
    data.memoryPercent,
    data.temperatureC,
  ].filter((value) => value != null).length;

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title="设备健康" />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <CheckCircle2 size={27} color={colors.green} />
        </View>
        <View style={styles.heroCopy}>
          <AppText kind="headline">
            {data.wanConnected ? '路由器运行正常' : 'WAN 连接异常'}
          </AppText>
          <Muted>
            已运行 {uptime(data.uptimeSeconds)} · {availableMetrics}/3 项资源指标可读
          </Muted>
        </View>
      </View>

      <SectionHeader title="实时资源" />
      <View style={styles.metricGrid}>
        <Metric
          icon={<Cpu size={21} color={colors.blueDark} />}
          label="CPU"
          value={data.cpuPercent == null ? '未提供' : `${data.cpuPercent}%`}
        />
        <Metric
          icon={<HardDrive size={21} color={colors.blueDark} />}
          label="内存"
          value={data.memoryPercent == null ? '未提供' : `${data.memoryPercent}%`}
        />
        <Metric
          icon={<Thermometer size={21} color={colors.blueDark} />}
          label="温度"
          value={data.temperatureC == null ? '未提供' : `${data.temperatureC}°C`}
        />
      </View>

      <SectionHeader title="网络状态" />
      <Card style={styles.infoCard}>
        <InfoRow
          icon={<Wifi size={18} color={colors.blueDark} />}
          title={data.uplinkViaLan ? '上行网络（经 LAN 网关）' : 'WAN 接口'}
          detail={data.wanConnected ? data.wanAddress || '已连接' : '未连接'}
          good={data.wanConnected}
        />
        <InfoRow
          icon={<Radio size={18} color={colors.blueDark} />}
          title="无线网络"
          detail={`${data.wifi.filter((item) => item.enabled).length} / ${data.wifi.length} 个 AP 正在广播`}
          good={data.wifi.some((item) => item.enabled)}
          last
        />
      </Card>

      <SectionHeader title="服务状态" />
      <Card style={styles.infoCard}>
        {data.services
          .filter((service) => service.installed)
          .map((service, index, services) => (
            <InfoRow
              key={service.id}
              icon={<CheckCircle2 size={18} color={colors.blueDark} />}
              title={service.title}
              detail={
                service.running == null
                  ? '已安装'
                  : service.running
                    ? '运行中'
                    : '已停止'
              }
              good={service.running !== false}
              last={index === services.length - 1}
            />
          ))}
      </Card>

      <Card style={styles.note}>
        <AppText kind="caption" style={styles.noteText}>
          本页只展示路由器实时提供的数据。当前固件没有 24
          小时资源历史接口，因此不会用模拟图表代替真实监控记录。
        </AppText>
      </Card>
    </Screen>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.metric}>
      {icon}
      <Muted>{label}</Muted>
      <AppText kind="data" style={styles.metricValue}>{value}</AppText>
    </View>
  );
}

function InfoRow({
  icon,
  title,
  detail,
  good,
  last,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  good: boolean;
  last?: boolean;
}) {
  return (
    <View style={[styles.infoRow, last && styles.lastRow]}>
      {icon}
      <View style={styles.infoCopy}>
        <AppText style={styles.infoTitle}>{title}</AppText>
        <Muted>{detail}</Muted>
      </View>
      <View style={[styles.dot, !good && styles.dotWarning]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radii.lg,
    backgroundColor: colors.greenSoft,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroIcon: {
    width: 50,
    height: 50,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: { flex: 1, gap: 4 },
  metricGrid: { flexDirection: 'row', gap: 10 },
  metric: {
    flex: 1,
    minHeight: 108,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    padding: 12,
    justifyContent: 'center',
    gap: 6,
  },
  metricValue: { fontSize: 15, fontWeight: '700' },
  infoCard: { paddingVertical: 0 },
  infoRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lastRow: { borderBottomWidth: 0 },
  infoCopy: { flex: 1, gap: 3 },
  infoTitle: { fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  dotWarning: { backgroundColor: colors.amber },
  note: { borderWidth: 0, backgroundColor: colors.surfaceBlue },
  noteText: { color: colors.blueDark, lineHeight: 19 },
});
