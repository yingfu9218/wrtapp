import { useMemo, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { CalendarClock, CheckCircle2, Info } from 'lucide-react-native';

import { Chip, PrimaryButton } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen, SectionHeader, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { ScheduledRebootRule } from '@/types/router';

const weekdays = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 0, label: '日' },
] as const;
const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function timeText(rule: ScheduledRebootRule): string {
  return `${String(rule.hour).padStart(2, '0')}:${String(rule.minute).padStart(2, '0')}`;
}

function nextRun(rule: ScheduledRebootRule): Date | null {
  if (!rule.enabled || !rule.weekdays.length) return null;
  const now = new Date();
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(rule.hour, rule.minute, 0, 0);
    if (
      rule.weekdays.includes(candidate.getDay()) &&
      candidate.getTime() > now.getTime()
    ) {
      return candidate;
    }
  }
  return null;
}

export default function ScheduledRebootScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getScheduledReboot(), repository);
  const [editedDraft, setEditedDraft] = useState<ScheduledRebootRule | null>(null);
  const [editedTime, setEditedTime] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const draft = editedDraft ?? state.data;
  const time = editedTime ?? (state.data ? timeText(state.data) : '04:30');

  const upcoming = useMemo(() => (draft ? nextRun(draft) : null), [draft]);

  if (state.loading && !state.data) {
    return (
      <Screen>
        <TopBar title="定时重启" />
        <LoadingState label="正在读取 cron 计划…" />
      </Screen>
    );
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="定时重启" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  if (!draft) return null;

  const toggleDay = (day: number) => {
    setEditedDraft((current) => {
      const source = current ?? state.data;
      if (!source) return current;
      const selected = source.weekdays.includes(day);
      return {
        ...source,
        weekdays: selected
          ? source.weekdays.filter((item) => item !== day)
          : [...source.weekdays, day].sort((a, b) => a - b),
      };
    });
  };

  const save = async () => {
    const match = time.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    if (!match) {
      Alert.alert('时间格式错误', '请输入 00:00 至 23:59 的时间。');
      return;
    }
    if (draft.enabled && !draft.weekdays.length) {
      Alert.alert('请选择日期', '启用计划时至少需要选择一个重复日期。');
      return;
    }
    const nextDraft = {
      ...draft,
      hour: Number(match[1]),
      minute: Number(match[2]),
    };
    setSaving(true);
    try {
      await repository!.saveScheduledReboot(nextDraft);
      await state.reload();
      setEditedDraft(null);
      setEditedTime(null);
      Alert.alert('计划已保存', nextDraft.enabled ? '定时重启已生效。' : '定时重启已停用。');
    } catch (reason) {
      Alert.alert(
        '保存失败',
        reason instanceof Error ? reason.message : '无法写入 cron 计划',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <TopBar title="定时重启" />

      <View style={styles.nextCard}>
        <View style={styles.nextHeader}>
          <View style={styles.nextLabel}>
            <CalendarClock size={19} color="#A9DFFF" />
            <AppText kind="caption" style={styles.nextLabelText}>
              下次计划重启
            </AppText>
          </View>
          <View style={[styles.statusDot, !draft.enabled && styles.statusDotOff]} />
        </View>
        <AppText kind="data" style={styles.nextTime}>
          {upcoming
            ? `${weekdayNames[upcoming.getDay()]} ${String(upcoming.getHours()).padStart(2, '0')}:${String(upcoming.getMinutes()).padStart(2, '0')}`
            : '计划未启用'}
        </AppText>
        <AppText kind="caption" style={styles.nextMeta}>
          {draft.enabled
            ? '到达计划时间后由系统 cron 执行 /sbin/reboot'
            : '开启后才会写入可执行的 cron 任务'}
        </AppText>
      </View>

      <SectionHeader title="计划设置" />
      <Card style={styles.settings}>
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <AppText style={styles.settingTitle}>启用定时重启</AppText>
            <Muted>保存后立即重载 cron 服务</Muted>
          </View>
          <Switch
            value={draft.enabled}
            onValueChange={(enabled) =>
              setEditedDraft((current) => ({
                ...(current ?? draft),
                enabled,
              }))
            }
            trackColor={{ false: colors.line, true: colors.green }}
          />
        </View>

        <View style={styles.timeRow}>
          <View>
            <AppText style={styles.settingTitle}>重启时间</AppText>
            <Muted>使用路由器本地时区</Muted>
          </View>
          <TextInput
            value={time}
            onChangeText={setEditedTime}
            placeholder="04:30"
            placeholderTextColor={colors.muted}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            style={styles.timeInput}
          />
        </View>

        <View style={styles.daysBlock}>
          <AppText kind="caption" style={styles.daysLabel}>重复日期</AppText>
          <View style={styles.days}>
            {weekdays.map(({ value, label }) => (
              <Chip
                key={value}
                label={label}
                selected={draft.weekdays.includes(value)}
                onPress={() => toggleDay(value)}
              />
            ))}
          </View>
        </View>
      </Card>

      <SectionHeader title="执行说明" />
      <Card style={styles.conditions}>
        <View style={styles.conditionRow}>
          <CheckCircle2 size={19} color={colors.green} />
          <View style={styles.conditionCopy}>
            <AppText style={styles.settingTitle}>保留其它计划任务</AppText>
            <Muted>只更新带 WrtPilot 标记的两行，不覆盖用户现有 crontab</Muted>
          </View>
        </View>
        <View style={styles.conditionRow}>
          <Info size={19} color={colors.blueDark} />
          <View style={styles.conditionCopy}>
            <AppText style={styles.settingTitle}>按 cron 原生能力执行</AppText>
            <Muted>固件没有“空闲时再重启”或“提前通知”的标准接口，因此不提供无效开关</Muted>
          </View>
        </View>
      </Card>

      <PrimaryButton label="保存计划" onPress={save} loading={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  nextCard: {
    borderRadius: radii.xl,
    backgroundColor: colors.ink,
    padding: 18,
    gap: 12,
  },
  nextHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nextLabel: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  nextLabelText: { color: '#A9DFFF', fontWeight: '700' },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#5EE09B',
  },
  statusDotOff: { backgroundColor: colors.muted },
  nextTime: { color: colors.surface, fontSize: 27, fontWeight: '700' },
  nextMeta: { color: '#CBD5E1' },
  settings: { backgroundColor: colors.surfaceSoft, borderWidth: 0, gap: 16 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingCopy: { flex: 1, gap: 3 },
  settingTitle: { fontWeight: '700' },
  timeRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 14,
  },
  timeInput: {
    width: 90,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: 'monospace',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  daysBlock: { gap: 9 },
  daysLabel: { color: colors.ink2 },
  days: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  conditions: { gap: 14 },
  conditionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  conditionCopy: { flex: 1, gap: 3 },
});
