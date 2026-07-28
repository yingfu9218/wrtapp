import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { RefreshCcw, Search } from 'lucide-react-native';

import { Chip } from '@/components/buttons';
import { ErrorState, LoadingState, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii, space } from '@/theme/tokens';
import type { SystemLogEntry } from '@/types/router';

type LogFilter = 'all' | 'kernel' | 'network' | 'service';

const networkPattern =
  /netifd|network|wan|lan|wlan|wireless|wifi|hostapd|odhcp|dnsmasq|dhcp|pppoe/i;

function matchesFilter(entry: SystemLogEntry, filter: LogFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'kernel') return entry.facility === 'kern';
  if (filter === 'network') return networkPattern.test(entry.message);
  return entry.facility !== 'kern' && !networkPattern.test(entry.message);
}

function formatLogTime(timestamp?: number): string {
  if (!timestamp) return '--:--:--';
  const date = new Date(timestamp);
  return date.toLocaleTimeString('zh-CN', { hour12: false });
}

function severityColor(severity: SystemLogEntry['severity']): string {
  if (['emerg', 'alert', 'crit', 'err'].includes(severity)) return '#FF7B7B';
  if (severity === 'warn') return '#F4B95E';
  if (severity === 'notice') return '#6FC7FF';
  return '#A9B8C4';
}

export default function SystemLogsScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getSystemLogs(500), repository);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LogFilter>('all');

  const entries = useMemo(() => state.data?.entries ?? [], [state.data?.entries]);
  const summary = useMemo(
    () => ({
      errors: entries.filter((entry) =>
        ['emerg', 'alert', 'crit', 'err'].includes(entry.severity),
      ).length,
      warnings: entries.filter((entry) => entry.severity === 'warn').length,
      info: entries.filter((entry) =>
        ['notice', 'info', 'debug'].includes(entry.severity),
      ).length,
    }),
    [entries],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter(
      (entry) =>
        matchesFilter(entry, filter) &&
        (!needle ||
          entry.message.toLowerCase().includes(needle) ||
          entry.facility.toLowerCase().includes(needle) ||
          entry.severity.toLowerCase().includes(needle)),
    );
  }, [entries, filter, query]);

  if (state.loading && !state.data) {
    return (
      <Screen>
        <TopBar title="系统日志" />
        <LoadingState label="正在读取路由器日志…" />
      </Screen>
    );
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="系统日志" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar
        title="系统日志"
        right={
          <Pressable
            accessibilityLabel="刷新系统日志"
            disabled={state.refreshing}
            onPress={state.reload}>
            <RefreshCcw
              size={19}
              color={colors.ink}
              opacity={state.refreshing ? 0.4 : 1}
            />
          </Pressable>
        }
      />

      <View style={styles.summary}>
        <View style={[styles.metric, styles.errorMetric]}>
          <AppText kind="data" style={styles.metricValue}>{summary.errors}</AppText>
          <Muted>错误</Muted>
        </View>
        <View style={[styles.metric, styles.warningMetric]}>
          <AppText kind="data" style={styles.metricValue}>{summary.warnings}</AppText>
          <Muted>警告</Muted>
        </View>
        <View style={[styles.metric, styles.infoMetric]}>
          <AppText kind="data" style={styles.metricValue}>{summary.info}</AppText>
          <Muted>信息</Muted>
        </View>
      </View>

      <View style={styles.search}>
        <Search size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索服务、接口或关键字"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
      </View>

      <View style={styles.filters}>
        {(
          [
            ['all', '全部'],
            ['kernel', '内核'],
            ['network', '网络'],
            ['service', '服务'],
          ] as const
        ).map(([value, label]) => (
          <Chip
            key={value}
            label={label}
            selected={filter === value}
            onPress={() => setFilter(value)}
          />
        ))}
      </View>

      <View style={styles.terminal}>
        <View style={styles.terminalHeader}>
          <AppText kind="data" style={styles.terminalTitle}>
            log.read · 最新 {entries.length} 条
          </AppText>
          <AppText kind="data" style={styles.terminalCount}>
            显示 {filtered.length}
          </AppText>
        </View>
        {filtered.slice(-250).map((entry) => (
          <View key={entry.id} style={styles.logEntry}>
            <AppText kind="data" style={styles.logMeta}>
              {formatLogTime(entry.timestamp)} {entry.facility}.
              <AppText
                kind="data"
                style={{ color: severityColor(entry.severity) }}>
                {entry.severity}
              </AppText>
            </AppText>
            <AppText kind="data" selectable style={styles.logMessage}>
              {entry.message}
            </AppText>
          </View>
        ))}
        {!filtered.length ? (
          <AppText kind="data" style={styles.empty}>
            没有符合当前筛选条件的日志
          </AppText>
        ) : null}
      </View>

      <Muted>
        日志通过 OpenWrt 官方 log.read 接口读取。此页面不提供“清空”操作，避免通过非标准命令改变路由器日志服务。
      </Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', gap: 10 },
  metric: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    gap: 5,
  },
  errorMetric: { backgroundColor: colors.redSoft },
  warningMetric: { backgroundColor: colors.amberSoft },
  infoMetric: { backgroundColor: colors.surfaceBlue },
  metricValue: { fontSize: 20, fontWeight: '700' },
  search: {
    height: 46,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 13,
  },
  searchInput: {
    flex: 1,
    color: colors.ink,
    fontSize: 13,
    paddingVertical: 0,
  },
  filters: { flexDirection: 'row', gap: 8 },
  terminal: {
    minHeight: 480,
    borderRadius: radii.lg,
    backgroundColor: '#101820',
    padding: 15,
    gap: 13,
  },
  terminalHeader: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#FFFFFF18',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  terminalTitle: { color: '#6FC7FF', fontWeight: '700' },
  terminalCount: { color: '#768691' },
  logEntry: { gap: space.xs },
  logMeta: { color: '#768691', fontSize: 10 },
  logMessage: { color: '#D4DEE5', fontSize: 11, lineHeight: 17 },
  empty: {
    color: '#768691',
    paddingVertical: 60,
    textAlign: 'center',
  },
});
