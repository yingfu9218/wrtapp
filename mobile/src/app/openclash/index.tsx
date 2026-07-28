import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity,
  ExternalLink,
  FileCog,
  Globe2,
  Play,
  Power,
  RefreshCcw,
  Shield,
  Sparkles,
} from 'lucide-react-native';

import { Chip, PrimaryButton } from '@/components/buttons';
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
import type { ClashMode } from '@/types/router';

function formatRate(bytes?: number) {
  if (bytes == null) return '—';
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB/s`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${bytes.toFixed(0)} B/s`;
}

export default function OpenClashScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getOpenClash(), repository);
  const [action, setAction] = useState<string | null>(null);
  const setData = state.setData;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const poll = async () => {
        try {
          const next = await repository!.getOpenClash();
          if (active) setData(next);
        } catch {
          // 保留最后一次成功数据；手动下拉刷新仍会展示具体错误。
        } finally {
          if (active) timer = setTimeout(poll, 3000);
        }
      };
      timer = setTimeout(poll, 3000);
      return () => {
        active = false;
        if (timer) clearTimeout(timer);
      };
    }, [repository, setData]),
  );

  if (state.loading && !state.data) {
    return <Screen><TopBar title="OpenClash" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="OpenClash" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;

  const runAction = async (
    label: string,
    operation: () => Promise<void>,
    success?: string,
  ) => {
    setAction(label);
    try {
      await operation();
      if (success) Alert.alert('操作已提交', success);
      await state.reload();
    } catch (reason) {
      Alert.alert('操作失败', reason instanceof Error ? reason.message : 'OpenClash 操作失败');
    } finally {
      setAction(null);
    }
  };

  const changeMode = (mode: ClashMode) => {
    if (mode === data.mode) return;
    runAction('mode', () => repository!.setOpenClashMode(mode));
  };

  const toggle = () => {
    const next = data.running ? 'stop' : 'start';
    Alert.alert(
      data.running ? '停止 OpenClash？' : '启动 OpenClash？',
      data.running
        ? '代理流量将回到路由器原始转发路径。'
        : '将使用 OpenClash 当前配置启动服务。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: data.running ? '确认停止' : '确认启动',
          style: data.running ? 'destructive' : 'default',
          onPress: () =>
            runAction('power', () => repository!.openClashAction(next)),
        },
      ],
    );
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title="OpenClash" />

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroIdentity}>
            <View style={styles.heroIcon}>
              <Shield size={25} color={colors.ink} />
            </View>
            <View>
              <AppText kind="headline" style={styles.white}>
                {data.running ? '服务运行中' : '服务已停止'}
              </AppText>
              <AppText kind="caption" style={styles.heroMuted}>
                {data.version || '版本未知'} · 控制器
                {data.controllerReachable ? '可访问' : '不可访问'}
              </AppText>
            </View>
          </View>
          <Pressable
            disabled={action === 'power'}
            onPress={toggle}
            style={[
              styles.power,
              data.running ? styles.powerOn : styles.powerOff,
            ]}>
            <Power size={20} color={colors.surface} />
          </Pressable>
        </View>
        <View style={styles.metrics}>
          <Metric label="活动连接" value={String(data.connections ?? '—')} />
          <Metric
            label="代理流量"
            value={`↓${formatRate(data.downloadBytesPerSecond)}\n↑${formatRate(data.uploadBytesPerSecond)}`}
          />
          <Metric
            label="延迟"
            value={data.latencyMs == null ? '—' : `${data.latencyMs} ms`}
          />
        </View>
      </View>

      <SectionHeader title="运行模式" />
      <View style={styles.modeSelector}>
        {[
          ['rule', '规则'],
          ['global', '全局'],
          ['direct', '直连'],
        ].map(([mode, label]) => (
          <Chip
            key={mode}
            label={label}
            selected={data.mode === mode}
            onPress={() => changeMode(mode as ClashMode)}
          />
        ))}
      </View>

      <Card style={styles.configCard}>
        <View style={styles.configTop}>
          <View style={styles.configIcon}>
            <FileCog size={20} color={colors.blueDark} />
          </View>
          <View style={styles.configCopy}>
            <Muted>当前配置</Muted>
            <AppText style={styles.configName}>
              {data.activeConfig || '未识别配置文件'}
            </AppText>
          </View>
          <View style={styles.liveBadge}>
            <AppText kind="caption" style={styles.liveText}>
              {data.running ? '生效中' : '未运行'}
            </AppText>
          </View>
        </View>
      </Card>

      <SectionHeader title="快捷操作" />
      <View style={styles.actionGrid}>
        <ActionTile
          icon={<RefreshCcw size={21} color={colors.blueDark} />}
          label="更新订阅"
          onPress={() =>
            runAction(
              'update',
              () => repository!.updateOpenClashConfig(data.activeConfig),
              'OpenClash 已开始后台更新当前配置，可稍后下拉刷新查看结果。',
            )
          }
        />
        <ActionTile
          icon={<Sparkles size={21} color={colors.blueDark} />}
          label="清理 DNS"
          onPress={() =>
            runAction(
              'dns',
              () => repository!.flushOpenClashDns(),
              'DNS 缓存清理命令已执行。',
            )
          }
        />
        <ActionTile
          icon={<Play size={21} color={colors.blueDark} />}
          label="重启服务"
          onPress={() =>
            runAction('restart', () => repository!.openClashAction('restart'))
          }
        />
        <ActionTile
          icon={<Globe2 size={21} color={colors.blueDark} />}
          label="LuCI 管理"
          onPress={() =>
            router.push({
              pathname: '/luci',
              params: {
                title: 'OpenClash 高级管理',
                path: '/cgi-bin/luci/admin/services/openclash',
              },
            })
          }
        />
      </View>

      <Card style={styles.logCard}>
        <View style={styles.logHeader}>
          <View style={styles.logTitle}>
            <Activity size={16} color={colors.blueDark} />
            <AppText kind="caption" style={styles.logLabel}>最近日志</AppText>
          </View>
          <Pressable onPress={state.reload}>
            <RefreshCcw size={16} color={colors.muted} />
          </Pressable>
        </View>
        <AppText kind="data" style={styles.log}>
          {data.recentLog || '暂无可读取的核心日志'}
        </AppText>
      </Card>

      <PrimaryButton
        label="在原始 LuCI 中打开全部设置"
        onPress={() =>
          router.push({
            pathname: '/luci',
            params: {
              title: 'OpenClash',
              path: '/cgi-bin/luci/admin/services/openclash',
            },
          })
        }
        icon={<ExternalLink size={18} color={colors.surface} />}
      />
    </Screen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <AppText kind="caption" style={styles.heroMuted}>{label}</AppText>
      <AppText kind="data" style={styles.metricValue}>{value}</AppText>
    </View>
  );
}

function ActionTile({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}>
      {icon}
      <AppText kind="caption" style={styles.actionLabel}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radii.xl, backgroundColor: colors.ink, padding: 16, gap: 14 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroIdentity: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  white: { color: colors.surface },
  heroMuted: { color: '#A9B6BD' },
  power: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  powerOn: { backgroundColor: colors.green },
  powerOff: { backgroundColor: colors.muted },
  metrics: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#FFFFFF22', paddingTop: 12 },
  metric: { flex: 1, gap: 4 },
  metricValue: { color: colors.surface, fontWeight: '700' },
  modeSelector: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surfaceSoft,
  },
  configCard: { gap: 11 },
  configTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  configIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  configCopy: { flex: 1, gap: 3 },
  configName: { fontWeight: '700' },
  liveBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99, backgroundColor: colors.greenSoft },
  liveText: { color: colors.green, fontWeight: '700' },
  actionGrid: { flexDirection: 'row', gap: 10 },
  actionTile: {
    flex: 1,
    minHeight: 72,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  actionLabel: { fontWeight: '700', fontSize: 10 },
  pressed: { opacity: 0.65 },
  logCard: { borderWidth: 0, backgroundColor: colors.surfaceSoft, gap: 8 },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logLabel: { color: colors.blueDark, fontWeight: '700' },
  log: { color: colors.ink2, fontSize: 9 },
});
