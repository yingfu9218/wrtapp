import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity,
  ChevronRight,
  Clock3,
  Plus,
  ShieldAlert,
  TimerReset,
  Users,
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
import type { TimeControlRule } from '@/types/router';

const dayLabels = ['一', '二', '三', '四', '五', '六', '日'];

function weekLabel(week: number[]) {
  if (week.length === 7) return '每天';
  if (week.join(',') === '1,2,3,4,5') return '工作日';
  return week.map((day) => `周${dayLabels[day - 1]}`).join('、');
}

export default function TimeControlScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getTimeControl(), repository);
  const [busyRule, setBusyRule] = useState<string | null>(null);
  const [chainOverride, setChainOverride] = useState<'forward' | 'input' | null>(null);
  const [resetHourOverride, setResetHourOverride] = useState<string | null>(null);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const focusedOnce = useRef(false);
  const reload = state.reload;

  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) reload().catch(() => undefined);
      else focusedOnce.current = true;
    }, [reload]),
  );

  if (state.loading && !state.data) {
    return <Screen><TopBar title="TimeControl" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="TimeControl" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  const chain = chainOverride ?? data.chain;
  const resetHour = resetHourOverride ?? String(data.quotaResetHour);
  if (!data.installed) {
    return (
      <Screen>
        <TopBar title="TimeControl" />
        <Card><AppText>当前固件未安装 luci-app-timecontrol。</AppText></Card>
      </Screen>
    );
  }

  const enabledCount = data.rules.filter((rule) => rule.enabled).length;
  const blockedCount = data.rules.filter((rule) => rule.blocked).length;
  const quotaCount = data.rules.filter((rule) => rule.quotaEnabled).length;

  const toggleRule = async (rule: TimeControlRule, enabled: boolean) => {
    setBusyRule(rule.section);
    try {
      await repository!.setTimeControlRuleEnabled(rule.section, enabled);
      await state.reload();
    } catch (reason) {
      Alert.alert('保存失败', reason instanceof Error ? reason.message : '无法修改规则');
    } finally {
      setBusyRule(null);
    }
  };

  const saveGlobals = async () => {
    const hour = Number(resetHour);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      Alert.alert('重置时间无效', '请输入 0 到 23 之间的整点小时。');
      return;
    }
    setSavingGlobal(true);
    try {
      await repository!.setTimeControlGlobals(chain, hour);
      await state.reload();
      setChainOverride(null);
      setResetHourOverride(null);
      Alert.alert('已保存', '全局管控强度和每日配额重置时间已写入 UCI。');
    } catch (reason) {
      Alert.alert('保存失败', reason instanceof Error ? reason.message : '无法保存全局设置');
    } finally {
      setSavingGlobal(false);
    }
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title="TimeControl" />

      <View style={[styles.hero, data.running ? styles.heroRunning : styles.heroStopped]}>
        <View style={styles.heroIcon}>
          <Clock3 size={25} color={data.running ? colors.green : colors.muted} />
        </View>
        <View style={styles.heroCopy}>
          <AppText kind="headline">
            {data.running ? '管控进程运行中' : '管控进程未运行'}
          </AppText>
          <AppText kind="caption" style={styles.heroNote}>
            {enabledCount
              ? `由 ${enabledCount} 条已启用设备规则驱动`
              : '启用至少一条设备规则后服务才会运行'}
          </AppText>
        </View>
        <View style={[styles.readOnlyBadge, data.running && styles.readOnlyBadgeOn]}>
          <AppText kind="caption" style={[styles.readOnlyText, data.running && styles.readOnlyTextOn]}>
            状态
          </AppText>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat icon={<Users size={18} color={colors.blueDark} />} value={String(enabledCount)} label="启用规则" />
        <Stat icon={<ShieldAlert size={18} color={colors.red} />} value={String(blockedCount)} label="当前阻止" />
        <Stat icon={<Activity size={18} color={colors.amber} />} value={String(quotaCount)} label="每日配额" />
      </View>

      <SectionHeader
        title="设备规则"
        action={
          <Pressable
            onPress={() => router.push('/timecontrol/rule')}
            style={styles.addButton}>
            <Plus size={16} color={colors.blueDark} />
            <AppText kind="caption" style={styles.addText}>添加</AppText>
          </Pressable>
        }
      />

      <View style={styles.rules}>
        {data.rules.map((rule) => (
          <Pressable
            key={rule.section}
            onPress={() =>
              router.push({
                pathname: '/timecontrol/rule',
                params: { section: rule.section },
              })
            }
            style={({ pressed }) => [
              styles.ruleCard,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.ruleIcon, rule.blocked && styles.ruleIconBlocked]}>
              <Clock3 size={20} color={rule.blocked ? colors.red : colors.blueDark} />
            </View>
            <View style={styles.ruleCopy}>
              <View style={styles.ruleTitleLine}>
                <AppText style={styles.ruleTitle}>{rule.comment}</AppText>
                {rule.blocked ? (
                  <View style={styles.blockedBadge}>
                    <AppText kind="caption" style={styles.blockedText}>阻止中</AppText>
                  </View>
                ) : null}
              </View>
              <AppText kind="caption" style={styles.ruleTime}>
                {rule.timeStart} – {rule.timeEnd} · {weekLabel(rule.week)}
              </AppText>
              {rule.quotaEnabled ? (
                <AppText kind="caption" style={styles.quota}>
                  今日 {rule.quotaUsedMinutes ?? 0} / {rule.quotaMinutes} 分钟
                </AppText>
              ) : null}
            </View>
            <Switch
              value={rule.enabled}
              disabled={busyRule === rule.section}
              onValueChange={(value) => toggleRule(rule, value)}
              onTouchEnd={(event) => event.stopPropagation()}
              trackColor={{ false: colors.line, true: colors.green }}
            />
            <ChevronRight size={16} color={colors.muted} />
          </Pressable>
        ))}
      </View>

      <SectionHeader title="全局设置" />
      <Card style={styles.globalCard}>
        <View style={styles.globalBlock}>
          <View style={styles.globalHeading}>
            <AppText style={styles.globalTitle}>管控强度</AppText>
            <Muted>映射 UCI 的 chain 字段</Muted>
          </View>
          <View style={styles.chips}>
            <Chip label="普通转发控制" selected={chain === 'forward'} onPress={() => setChainOverride('forward')} />
            <Chip label="强力输入控制" selected={chain === 'input'} onPress={() => setChainOverride('input')} />
          </View>
          {chain === 'input' ? (
            <AppText kind="caption" style={styles.warning}>
              强力控制可能使受管设备无法访问路由器管理页面。
            </AppText>
          ) : null}
        </View>
        <View style={styles.resetRow}>
          <View style={styles.resetIdentity}>
            <TimerReset size={20} color={colors.blueDark} />
            <View>
              <AppText style={styles.globalTitle}>每日配额重置</AppText>
              <Muted>{data.nextReset || '由路由器按整点执行'}</Muted>
            </View>
          </View>
          <View style={styles.hourInput}>
            <TextInput
              value={resetHour}
              onChangeText={setResetHourOverride}
              keyboardType="number-pad"
              maxLength={2}
              style={styles.hourText}
            />
            <AppText kind="caption">:00</AppText>
          </View>
        </View>
        <PrimaryButton label="保存全局设置" onPress={saveGlobals} loading={savingGlobal} />
      </Card>

      {data.logTail ? (
        <Card style={styles.logCard}>
          <Muted>最近服务日志</Muted>
          <AppText kind="data" style={styles.logText}>{data.logTail}</AppText>
        </Card>
      ) : null}
    </Screen>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <View style={styles.stat}>
      {icon}
      <AppText kind="headline">{value}</AppText>
      <Muted>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radii.lg,
    padding: 15,
  },
  heroRunning: { backgroundColor: colors.greenSoft },
  heroStopped: { backgroundColor: colors.surfaceSoft },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: { flex: 1, gap: 4 },
  heroNote: { color: colors.ink2 },
  readOnlyBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99, backgroundColor: colors.line },
  readOnlyBadgeOn: { backgroundColor: colors.green },
  readOnlyText: { color: colors.ink2, fontWeight: '700' },
  readOnlyTextOn: { color: colors.surface },
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
  },
  addButton: {
    height: 30,
    paddingHorizontal: 9,
    borderRadius: 15,
    backgroundColor: colors.surfaceBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  addText: { color: colors.blueDark, fontWeight: '700' },
  rules: { gap: 10 },
  ruleCard: {
    minHeight: 88,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ruleIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleIconBlocked: { backgroundColor: colors.redSoft },
  ruleCopy: { flex: 1, gap: 4 },
  ruleTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ruleTitle: { fontWeight: '700' },
  blockedBadge: { paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.redSoft, borderRadius: 8 },
  blockedText: { color: colors.red, fontSize: 9, fontWeight: '700' },
  ruleTime: { color: colors.ink2 },
  quota: { color: colors.amber },
  pressed: { opacity: 0.7 },
  globalCard: { gap: 16 },
  globalBlock: { gap: 10 },
  globalHeading: { gap: 2 },
  globalTitle: { fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  warning: { color: colors.red },
  resetRow: {
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resetIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hourInput: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceSoft,
  },
  hourText: { minWidth: 24, paddingVertical: 8, textAlign: 'right', color: colors.ink, fontSize: 14 },
  logCard: { backgroundColor: colors.surfaceSoft, borderWidth: 0, gap: 8 },
  logText: { color: colors.ink2, fontSize: 9, lineHeight: 14 },
});
