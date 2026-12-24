import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import {
  Cable,
  ChevronRight,
  FileCog,
  Globe2,
  LayoutDashboard,
  Network,
  Play,
  Power,
  RefreshCcw,
  ScrollText,
  Shield,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react-native';

import { Chip } from '@/components/buttons';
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
import { useConfirmedAction } from '@/hooks/use-confirmed-action';
import { useFocusPolling } from '@/hooks/use-focus-polling';
import { formatBytes } from '@/lib/format';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { ClashMode } from '@/types/router';

function formatRate(bytes?: number) {
  return bytes == null ? '—' : `${formatBytes(bytes)}/s`;
}

const sections: {
  href: string;
  title: string;
  detail: string;
  Icon: typeof Network;
}[] = [
  { href: '/openclash/proxies', title: '策略组与节点', detail: '切换节点、测试延迟', Icon: Network },
  { href: '/openclash/connections', title: '活动连接', detail: '查看命中规则和出口，关闭连接', Icon: Cable },
  { href: '/openclash/configs', title: '配置与订阅', detail: '切换配置，更新订阅、节点和规则提供者', Icon: FileCog },
  { href: '/openclash/settings', title: '运行设置', detail: 'TUN、绕过大陆、嗅探、日志级别', Icon: SlidersHorizontal },
  { href: '/openclash/logs', title: '日志', detail: '插件日志与核心日志', Icon: ScrollText },
  { href: '/openclash/dashboard', title: 'MetaCubeXD 管理面板', detail: '在 App 内打开完整的 Web 面板', Icon: LayoutDashboard },
];

export default function OpenClashScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getOpenClash(), repository);
  const { busy, execute } = useConfirmedAction(state.reload);

  useFocusPolling(async () => {
    state.setData(await repository!.getOpenClash());
  });

  if (state.loading && !state.data) {
    return <Screen><TopBar title="OpenClash" /><LoadingState /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title="OpenClash" />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data;

  const toggle = () =>
    execute({
      key: 'power',
      confirm: data.running
        ? {
            title: '停止 OpenClash？',
            message: '代理流量将回到路由器原始转发路径，现有代理连接会中断。',
            label: '确认停止',
            danger: true,
          }
        : {
            title: '启动 OpenClash？',
            message: '将使用当前配置启动服务，可能需要一分钟，期间网络可能短暂中断。',
            label: '确认启动',
          },
      run: () => repository!.openClashAction(data.running ? 'stop' : 'start'),
    });

  const changeMode = (mode: ClashMode, label: string) => {
    if (mode === data.mode) return;
    execute({
      key: 'mode',
      confirm: {
        title: `切换为${label}模式？`,
        message:
          mode === 'rule'
            ? '流量将按配置中的规则选择出口。'
            : mode === 'global'
              ? '所有流量都会经过 GLOBAL 策略组选择的节点。'
              : '所有流量都会直连，不经过代理。',
        label: '切换',
      },
      run: () => repository!.setOpenClashMode(mode),
    });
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
            <View style={styles.configCopy}>
              <AppText kind="headline" style={styles.white}>
                {data.running ? '服务运行中' : '服务已停止'}
              </AppText>
              <AppText kind="caption" style={styles.heroMuted}>
                插件 {data.pluginVersion || '未知'} · 核心 {data.coreVersion || '未知'}
              </AppText>
              {data.running && !data.controllerReachable ? (
                <AppText kind="caption" style={styles.heroWarning}>
                  手机无法访问控制器，节点和连接不可用
                </AppText>
              ) : null}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={data.running ? '停止 OpenClash' : '启动 OpenClash'}
            disabled={busy != null}
            onPress={toggle}
            style={[
              styles.power,
              data.running ? styles.powerOn : styles.powerOff,
            ]}>
            {busy === 'power' ? (
              <ActivityIndicator size="small" color={colors.surface} />
            ) : (
              <Power size={20} color={colors.surface} />
            )}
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
        <View style={styles.metrics}>
          <Metric label="核心内存" value={formatBytes(data.memoryBytes)} />
          <Metric
            label="累计流量"
            value={`↓${formatBytes(data.downloadTotalBytes)}\n↑${formatBytes(data.uploadTotalBytes)}`}
          />
          <Metric
            label="核心 CPU"
            value={data.cpuPercent == null ? '—' : `${data.cpuPercent.toFixed(1)}%`}
          />
        </View>
      </View>

      <SectionHeader title="代理模式" />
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
            onPress={() => changeMode(mode as ClashMode, label)}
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

      <SectionHeader title="管理" />
      <Card style={styles.menu}>
        {sections.map(({ href, title, detail, Icon }, index) => (
          <Pressable
            key={href}
            accessibilityRole="button"
            onPress={() => router.push(href as Href)}
            style={({ pressed }) => [
              styles.menuRow,
              index > 0 && styles.menuBorder,
              pressed && styles.pressed,
            ]}>
            <View style={styles.configIcon}>
              <Icon size={20} color={colors.blueDark} />
            </View>
            <View style={styles.configCopy}>
              <AppText style={styles.configName}>{title}</AppText>
              <Muted>{detail}</Muted>
            </View>
            <ChevronRight size={19} color={colors.muted} />
          </Pressable>
        ))}
      </Card>

      <SectionHeader title="快捷操作" />
      <View style={styles.actionGrid}>
        <ActionTile
          icon={<RefreshCcw size={21} color={colors.blueDark} />}
          label="更新订阅"
          loading={busy === 'update'}
          disabled={busy != null || !data.activeConfigSubscribed}
          onPress={() =>
            execute({
              key: 'update',
              confirm: {
                title: `更新 ${data.activeConfig}？`,
                message:
                  '路由器会重新下载订阅；内容有变化时 OpenClash 会重启，代理连接会短暂中断。',
                label: '更新',
              },
              run: async () =>
                (await repository!.updateOpenClashConfig(data.activeConfig!))
                  ? '订阅已更新，配置文件内容已变化。'
                  : '更新已执行，但配置文件没有变化：可能已是最新，也可能下载失败，请查看插件日志。',
            })
          }
        />
        <ActionTile
          icon={<Sparkles size={21} color={colors.blueDark} />}
          label="清理 DNS"
          loading={busy === 'dns'}
          disabled={busy != null || !data.controllerReachable}
          onPress={() =>
            execute({
              key: 'dns',
              confirm: {
                title: '清理 DNS 缓存？',
                message: '会清空核心的 DNS 与 Fake-IP 缓存，部分应用可能需要重新连接。',
                label: '清理',
              },
              run: async () => {
                await repository!.flushOpenClashDns();
                return 'DNS 与 Fake-IP 缓存已清理。';
              },
            })
          }
        />
        <ActionTile
          icon={<Play size={21} color={colors.blueDark} />}
          label="重启服务"
          loading={busy === 'restart'}
          disabled={busy != null || !data.running}
          onPress={() =>
            execute({
              key: 'restart',
              confirm: {
                title: '重启 OpenClash？',
                message: '代理连接会中断约一分钟。',
                label: '确认重启',
                danger: true,
              },
              run: async () => {
                await repository!.openClashAction('restart');
                return 'OpenClash 已重启，核心正在运行。';
              },
            })
          }
        />
        <ActionTile
          icon={<Globe2 size={21} color={colors.blueDark} />}
          label="LuCI Web"
          onPress={() =>
            router.push({
              pathname: '/luci',
              params: {
                title: 'OpenClash · LuCI Web',
                path: '/cgi-bin/luci/admin/services/openclash',
              },
            })
          }
        />
      </View>
      {data.activeConfig && !data.activeConfigSubscribed ? (
        <Muted>
          当前配置没有关联订阅，因此“更新订阅”不可用；节点和规则提供者可在“配置与订阅”中单独更新。
        </Muted>
      ) : null}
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
  loading,
  disabled,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionTile,
        disabled && !loading && styles.disabled,
        pressed && styles.pressed,
      ]}>
      {loading ? <ActivityIndicator color={colors.blueDark} /> : icon}
      <AppText kind="caption" style={styles.actionLabel}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radii.xl, backgroundColor: colors.ink, padding: 16, gap: 14 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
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
  heroWarning: { color: '#F4B95E' },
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
  menu: { paddingVertical: 0 },
  menuRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 11 },
  menuBorder: { borderTopWidth: 1, borderTopColor: colors.line },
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
  disabled: { opacity: 0.45 },
});
