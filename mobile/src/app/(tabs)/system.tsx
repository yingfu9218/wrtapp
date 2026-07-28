import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import {
  CheckCircle2,
  ChevronRight,
  CirclePlus,
  Clock3,
  ExternalLink,
  FileText,
  HeartPulse,
  LogOut,
  Network,
  RefreshCcw,
  Router,
  RotateCcw,
  Wifi,
} from 'lucide-react-native';

import { Card, ErrorState, LoadingState, Screen, SectionHeader } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii, space } from '@/theme/tokens';

function formatBytes(value?: number): string {
  if (value == null || !Number.isFinite(value)) return '未知';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return days ? `${days} 天 ${hours} 小时` : `${hours} 小时`;
}

function scheduleLabel(
  rule: { enabled: boolean; hour: number; minute: number; weekdays: number[] },
): string {
  if (!rule.enabled) return '未启用';
  const time = `${String(rule.hour).padStart(2, '0')}:${String(rule.minute).padStart(2, '0')}`;
  if (rule.weekdays.length === 7) return `每天 ${time}`;
  return `每周 ${rule.weekdays.length} 天 · ${time}`;
}

export default function SystemScreen() {
  const router = useRouter();
  const {
    repository,
    disconnect,
    mode,
    profile,
    savedProfiles,
    connect,
  } = useRouterSession();
  const state = useAsyncData(() => repository!.getSystemOverview(), repository);
  const [switching, setSwitching] = useState<string | null>(null);

  if (state.loading && !state.data) return <Screen><LoadingState /></Screen>;
  if (state.error && !state.data) {
    return <Screen><ErrorState message={state.error} onRetry={state.reload} /></Screen>;
  }

  const data = state.data!;
  const storagePercent =
    data.storageTotalBytes && data.storageUsedBytes != null
      ? Math.min(100, Math.round((data.storageUsedBytes / data.storageTotalBytes) * 100))
      : 0;

  const logout = async () => {
    await disconnect();
    router.replace('/');
  };

  const switchRouter = async (target: (typeof savedProfiles)[number]) => {
    const key = `${target.baseUrl}:${target.username}`;
    if (
      target.baseUrl === profile?.baseUrl &&
      target.username === profile?.username
    ) return;
    setSwitching(key);
    try {
      await connect(target);
      Alert.alert('已切换路由器', target.name || target.baseUrl);
    } catch (reason) {
      Alert.alert(
        '切换失败',
        reason instanceof Error ? reason.message : '无法连接这台路由器',
      );
    } finally {
      setSwitching(null);
    }
  };

  const maintenanceRows = [
    {
      title: '系统日志',
      meta: '内核、系统与服务日志',
      Icon: FileText,
      href: '/system/logs',
    },
    {
      title: '定时重启',
      meta: scheduleLabel(data.scheduledReboot),
      Icon: Clock3,
      href: '/system/scheduled-reboot',
    },
  ] as const;

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={styles.heading}>
        <AppText kind="title">系统</AppText>
        <Muted>{data.firmware}</Muted>
      </View>

      <View style={styles.systemPanel}>
        <View style={styles.identityRow}>
          <View style={styles.identity}>
            <View style={styles.routerIcon}>
              <Router size={23} color={colors.surface} />
            </View>
            <View style={styles.identityCopy}>
              <AppText style={styles.panelTitle}>{data.routerName}</AppText>
              <AppText kind="caption" style={styles.panelMeta}>
                {data.model}
              </AppText>
            </View>
          </View>
          <View style={styles.onlineBadge}>
            <View style={styles.onlineDot} />
            <AppText kind="caption" style={styles.onlineText}>在线</AppText>
          </View>
        </View>
        <View style={styles.versionRow}>
          <AppText kind="caption" style={styles.panelMeta}>运行时间</AppText>
          <AppText kind="data" style={styles.versionValue}>
            {formatUptime(data.uptimeSeconds)}
          </AppText>
        </View>
      </View>

      <View style={styles.storage}>
        <View style={styles.storageTop}>
          <AppText style={styles.rowTitle}>存储空间</AppText>
          <Muted>
            {formatBytes(data.storageUsedBytes)} / {formatBytes(data.storageTotalBytes)}
          </Muted>
        </View>
        <View style={styles.storageTrack}>
          <View style={[styles.storageUsed, { width: `${storagePercent}%` }]} />
        </View>
      </View>

      <SectionHeader title="维护" />
      <Card style={styles.list}>
        {maintenanceRows.map(({ title, meta, Icon, href }, index) => (
          <Pressable
            key={href}
            onPress={() => router.push(href as Href)}
            style={[
              styles.row,
              index === maintenanceRows.length - 1 && styles.lastRow,
            ]}>
            <View style={styles.rowIcon}>
              <Icon size={19} color={colors.blueDark} />
            </View>
            <View style={styles.rowCopy}>
              <AppText style={styles.rowTitle}>{title}</AppText>
              <Muted>{meta}</Muted>
            </View>
            <ChevronRight size={18} color={colors.muted} />
          </Pressable>
        ))}
      </Card>

      <SectionHeader title="工具" />
      <View style={styles.toolGrid}>
        <Pressable onPress={() => router.push('/health' as Href)} style={styles.tool}>
          <HeartPulse size={22} color={colors.blueDark} />
          <AppText kind="caption" style={styles.toolLabel}>设备健康</AppText>
        </Pressable>
        <Pressable onPress={() => router.push('/diagnostics' as Href)} style={styles.tool}>
          <Network size={22} color={colors.blueDark} />
          <AppText kind="caption" style={styles.toolLabel}>网络诊断</AppText>
        </Pressable>
        <Pressable onPress={() => router.push('/wifi/scan' as Href)} style={styles.tool}>
          <Wifi size={22} color={colors.blueDark} />
          <AppText kind="caption" style={styles.toolLabel}>环境扫描</AppText>
        </Pressable>
      </View>

      <SectionHeader
        title="路由器账号"
        action={
          <Pressable
            onPress={() => router.push({ pathname: '/', params: { add: '1' } })}
            style={styles.addRouter}>
            <CirclePlus size={16} color={colors.blueDark} />
            <AppText kind="caption" style={styles.addRouterText}>添加</AppText>
          </Pressable>
        }
      />
      <Card style={styles.profileList}>
        {savedProfiles.map((item, index) => {
          const active =
            item.baseUrl === profile?.baseUrl &&
            item.username === profile?.username;
          const key = `${item.baseUrl}:${item.username}`;
          return (
            <Pressable
              key={key}
              disabled={active || switching === key}
              onPress={() => switchRouter(item)}
              style={[
                styles.profileRow,
                index === savedProfiles.length - 1 && styles.lastRow,
              ]}>
              <Router size={20} color={active ? colors.green : colors.blueDark} />
              <View style={styles.profileCopy}>
                <AppText style={styles.rowTitle}>
                  {item.name || item.baseUrl.replace(/^https?:\/\//, '')}
                </AppText>
                <Muted>{item.username} · {item.baseUrl}</Muted>
              </View>
              {active ? (
                <CheckCircle2 size={18} color={colors.green} />
              ) : (
                <AppText kind="caption" style={styles.switchText}>
                  {switching === key ? '连接中…' : '切换'}
                </AppText>
              )}
            </Pressable>
          );
        })}
        {!savedProfiles.length ? (
          <View style={styles.emptyProfiles}>
            <Muted>添加并记住路由器账号后，可在这里快速切换。</Muted>
          </View>
        ) : null}
      </Card>

      <Card style={styles.compactList}>
        <Pressable onPress={state.reload} style={styles.compactRow}>
          <RefreshCcw size={18} color={colors.blueDark} />
          <AppText style={styles.compactLabel}>刷新系统状态</AppText>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
        <Pressable
          disabled={mode === 'demo'}
          onPress={() => profile && Linking.openURL(`${profile.baseUrl}/cgi-bin/luci/`)}
          style={styles.compactRow}>
          <ExternalLink size={18} color={colors.blueDark} />
          <AppText style={styles.compactLabel}>打开 LuCI Web</AppText>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
        <Pressable onPress={logout} style={[styles.compactRow, styles.lastRow]}>
          <LogOut size={18} color={colors.red} />
          <AppText style={[styles.compactLabel, styles.logout]}>移除当前路由器</AppText>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
      </Card>

      <Pressable
        onPress={() => router.push('/system/reboot' as Href)}
        style={styles.rebootButton}>
        <RotateCcw size={19} color={colors.red} />
        <AppText style={styles.rebootText}>安全重启路由器</AppText>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 3 },
  systemPanel: {
    borderRadius: radii.xl,
    backgroundColor: colors.ink,
    padding: 16,
    gap: 13,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  identityCopy: { flex: 1, gap: 3 },
  routerIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#FFFFFF14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitle: { color: colors.surface, fontWeight: '700' },
  panelMeta: { color: '#AEBAC2' },
  onlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: '#26A66A22',
  },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#5EE09B' },
  onlineText: { color: '#5EE09B', fontWeight: '700' },
  versionRow: {
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: '#FFFFFF22',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  versionValue: { color: colors.surface },
  storage: {
    gap: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  storageTop: { flexDirection: 'row', justifyContent: 'space-between' },
  storageTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.surfaceSoft,
    overflow: 'hidden',
  },
  storageUsed: { height: 7, borderRadius: 4, backgroundColor: colors.blue },
  list: { paddingVertical: 0 },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1, gap: 3 },
  rowTitle: { fontWeight: '700' },
  lastRow: { borderBottomWidth: 0 },
  toolGrid: { flexDirection: 'row', gap: 10 },
  tool: {
    flex: 1,
    height: 72,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  toolLabel: { fontWeight: '700' },
  profileList: { paddingVertical: 0 },
  profileRow: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  profileCopy: { flex: 1, gap: 3 },
  switchText: { color: colors.blueDark, fontWeight: '700' },
  emptyProfiles: { paddingVertical: 17 },
  addRouter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addRouterText: { color: colors.blueDark, fontWeight: '700' },
  compactList: { paddingVertical: 0 },
  compactRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  compactLabel: { flex: 1, fontWeight: '600' },
  logout: { color: colors.red },
  rebootButton: {
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.redSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  rebootText: { color: colors.red, fontWeight: '700' },
});
