import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  ChevronRight,
  ExternalLink,
  ListChecks,
  Plus,
  ShieldCheck,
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
import { formatWeekdays, weekdayOptions } from '@/components/schedule';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { AppFilterRule, AppFilterRuleKind } from '@/types/router';

const kinds: [AppFilterRuleKind, string, string][] = [
  ['app', '应用过滤', '在指定时段内阻止所选应用，其他上网不受影响。'],
  ['access', '访问控制', '按时段、每日时长或流量限制设备的全部上网。'],
];

const luciPages: [string, string][] = [
  ['高级设置', '/cgi-bin/luci/admin/services/oaf/advanced'],
  ['特征库', '/cgi-bin/luci/admin/services/oaf/feature'],
];

function describeSchedule(rule: AppFilterRule): string {
  if (rule.kind === 'access' && rule.limitMode !== 'range') {
    const unit = rule.limitMode === 'duration' ? '分钟' : 'MB';
    if (new Set(rule.dailyLimits).size === 1) {
      return `每天 ${rule.dailyLimits[0]} ${unit}`;
    }
    return weekdayOptions
      .filter(([day]) => rule.dailyLimits[day] > 0)
      .map(([day, label]) => `周${label} ${rule.dailyLimits[day]}`)
      .join(' · ')
      .concat(` ${unit}`);
  }
  return rule.periods
    .map((item) => `${formatWeekdays(item.weekdays)} ${item.start}–${item.end}`)
    .join('；');
}

export default function AppFilterScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getAppFilter(), repository);
  const [kind, setKind] = useState<AppFilterRuleKind>('app');
  const [busy, setBusy] = useState<string | null>(null);
  const firstFocus = useRef(true);
  const { reload } = state;

  useFocusEffect(
    useCallback(() => {
      // 首次加载由 useAsyncData 负责，从编辑页返回时再刷新。
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload().catch(() => undefined);
    }, [reload]),
  );

  if (state.loading && !state.data) {
    return <Screen><TopBar title="OpenAppFilter" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="OpenAppFilter" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  if (data.availability !== 'ready') {
    const outdated = data.availability === 'outdated';
    return (
      <Screen refreshing={state.refreshing} onRefresh={state.reload}>
        <TopBar title="OpenAppFilter" />
        <Card>
          <AppText kind="headline">
            {outdated ? '需要升级 OpenAppFilter' : 'OpenAppFilter 未安装'}
          </AppText>
          <Muted>
            {outdated
              ? '路由器上的 OpenAppFilter 早于 7.0，规则格式与当前 App 不兼容。请升级固件或 luci-app-oaf 后重试。'
              : '没有在路由器上找到 OpenAppFilter 的配置。'}
          </Muted>
        </Card>
      </Screen>
    );
  }

  const group = data[kind];
  const [, kindTitle, kindDescription] = kinds.find(([id]) => id === kind)!;

  const run = async (key: string, operation: () => Promise<void>) => {
    setBusy(key);
    try {
      await operation();
    } catch (reason) {
      Alert.alert(
        '操作失败',
        reason instanceof Error ? reason.message : '无法更新 OpenAppFilter',
      );
    } finally {
      await state.reload().catch(() => undefined);
      setBusy(null);
    }
  };

  const openRule = (rule?: AppFilterRule) =>
    router.push({
      pathname: '/appfilter/rule',
      params: { kind, ...(rule ? { id: String(rule.id) } : {}) },
    } as unknown as Href);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title="OpenAppFilter" />

      <Card style={styles.hero}>
        <View style={styles.icon}>
          <ShieldCheck size={24} color={colors.blueDark} />
        </View>
        <View style={styles.copy}>
          <AppText kind="headline">
            {data.running ? '服务运行中' : '服务未运行'}
          </AppText>
          <Muted>
            {[
              data.version && `版本 ${data.version}`,
              data.featureVersion && `特征库 ${data.featureVersion}`,
              data.appCount && `${data.appCount} 个应用`,
            ]
              .filter(Boolean)
              .join(' · ') || '版本未知'}
          </Muted>
          {data.deviceTime ? (
            <Muted>路由器时间 {data.deviceTime.replace('T', ' ')}</Muted>
          ) : null}
        </View>
      </Card>

      <View style={styles.chips}>
        {kinds.map(([id, label]) => (
          <Chip
            key={id}
            label={`${label} ${data[id].rules.length}`}
            selected={kind === id}
            onPress={() => setKind(id)}
          />
        ))}
      </View>

      <Card style={styles.row}>
        <View style={styles.copy}>
          <AppText style={styles.bold}>启用{kindTitle}</AppText>
          <Muted>{kindDescription}</Muted>
        </View>
        <Switch
          accessibilityLabel={`启用${kindTitle}`}
          value={group.enabled}
          disabled={busy != null}
          onValueChange={(enabled) =>
            run('master', () => repository!.setAppFilterEnabled(kind, enabled))
          }
          trackColor={{ false: colors.line, true: colors.green }}
        />
      </Card>

      <SectionHeader
        title="规则"
        action={
          <Pressable
            accessibilityRole="button"
            onPress={() => openRule()}
            style={styles.add}>
            <Plus size={16} color={colors.blueDark} />
            <AppText kind="caption" style={styles.link}>添加</AppText>
          </Pressable>
        }
      />
      {group.rules.length ? (
        <Card style={styles.list}>
          {group.rules.map((rule, index) => (
            <View
              key={rule.id}
              style={[styles.rule, index > 0 && styles.border]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => openRule(rule)}
                style={({ pressed }) => [styles.copy, pressed && styles.pressed]}>
                <AppText style={styles.bold}>{rule.name}</AppText>
                <Muted>
                  {rule.scope === 'all' ? '全部设备' : rule.userName || rule.mac}
                  {rule.kind === 'app' ? ` · ${rule.appIds.length} 个应用` : ''}
                </Muted>
                <Muted>{describeSchedule(rule) || '未设置时段'}</Muted>
              </Pressable>
              <Switch
                accessibilityLabel={`启用规则 ${rule.name}`}
                value={rule.enabled}
                disabled={busy != null}
                onValueChange={(enabled) =>
                  run(`rule-${rule.id}`, () =>
                    repository!.saveAppFilterRule({ ...rule, enabled }),
                  )
                }
                trackColor={{ false: colors.line, true: colors.green }}
              />
            </View>
          ))}
        </Card>
      ) : (
        <Card style={styles.empty}>
          <Muted>还没有{kindTitle}规则，点右上角“添加”创建。</Muted>
        </Card>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: '/appfilter/whitelist',
            params: { kind },
          } as unknown as Href)
        }
        style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
        <View style={styles.icon}>
          <ListChecks size={21} color={colors.blueDark} />
        </View>
        <View style={styles.copy}>
          <AppText style={styles.bold}>{kindTitle}白名单</AppText>
          <Muted>名单中的设备不受{kindTitle}规则限制</Muted>
        </View>
        <ChevronRight size={19} color={colors.muted} />
      </Pressable>

      <View style={styles.links}>
        {luciPages.map(([label, path]) => (
          <Pressable
            key={path}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/luci',
                params: { title: `OpenAppFilter ${label}`, path },
              })
            }
            style={styles.luci}>
            <ExternalLink size={16} color={colors.blueDark} />
            <AppText kind="caption" style={styles.link}>LuCI Web {label}</AppText>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 3 },
  bold: { fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  link: { color: colors.blueDark, fontWeight: '700' },
  list: { paddingVertical: 0 },
  rule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  border: { borderTopWidth: 1, borderTopColor: colors.line },
  empty: { alignItems: 'center', paddingVertical: 24 },
  entry: {
    minHeight: 68,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.lg,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  links: { flexDirection: 'row', gap: 10 },
  luci: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  pressed: { opacity: 0.62 },
});
