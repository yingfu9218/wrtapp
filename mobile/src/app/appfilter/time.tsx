import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Plus, Trash2 } from 'lucide-react-native';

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
import type {
  AppFilterDailyLimit,
  AppFilterTimeMode,
  AppFilterTimeRule,
} from '@/types/router';

const weekdays: [number, string, string][] = [
  [1, '一', '周一'],
  [2, '二', '周二'],
  [3, '三', '周三'],
  [4, '四', '周四'],
  [5, '五', '周五'],
  [6, '六', '周六'],
  [0, '日', '周日'],
];

const modes: [AppFilterTimeMode, string][] = [
  [0, '固定时段'],
  [1, '动态循环'],
  [2, '每日限额'],
];

export default function AppFilterTimeScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(
    () => repository!.getAppFilterTimeRule(),
    repository,
  );
  const [rule, setRule] = useState<AppFilterTimeRule | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state.data) return;
    const next = state.data;
    const task = setTimeout(() => setRule(next), 0);
    return () => clearTimeout(task);
  }, [state.data]);

  if (state.loading && !state.data) {
    return <Screen><TopBar title="应用过滤时间规则" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="应用过滤时间规则" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  if (!rule) return null;

  const save = async () => {
    setSaving(true);
    try {
      await repository!.saveAppFilterTimeRule(rule);
      await state.reload();
      Alert.alert('已保存', '时间规则已写入 OpenAppFilter 并通知引擎重新加载。');
    } catch (reason) {
      Alert.alert(
        '保存失败',
        reason instanceof Error ? reason.message : '无法保存时间规则',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <TopBar title="应用过滤时间规则" />

      <Card style={styles.clock}>
        <View>
          <AppText style={styles.clockTitle}>路由器当前时间</AppText>
          <Muted>所有规则以路由器时区和系统时间执行</Muted>
        </View>
        <AppText kind="data" style={styles.clockValue}>
          {rule.currentTime || '未提供'}
        </AppText>
      </Card>

      <SectionHeader title="模式" />
      <View style={styles.chips}>
        {modes.map(([mode, label]) => (
          <Chip
            key={mode}
            label={label}
            selected={rule.mode === mode}
            onPress={() => setRule((value) => value && { ...value, mode })}
          />
        ))}
      </View>

      {rule.mode === 0 ? (
        <FixedPeriods rule={rule} setRule={setRule} />
      ) : rule.mode === 1 ? (
        <DynamicRule rule={rule} setRule={setRule} />
      ) : (
        <DailyLimits rule={rule} setRule={setRule} />
      )}

      <Card style={styles.note}>
        <AppText kind="caption" style={styles.noteText}>
          时间模式来自当前固件 OpenAppFilter 源码。固定时段最多 64
          条；动态循环只在所选时间范围内生效；每日限额按上午和下午分别累计。
        </AppText>
      </Card>

      <PrimaryButton
        label="保存时间规则"
        onPress={save}
        loading={saving}
      />
    </Screen>
  );
}

function FixedPeriods({
  rule,
  setRule,
}: {
  rule: AppFilterTimeRule;
  setRule: React.Dispatch<React.SetStateAction<AppFilterTimeRule | null>>;
}) {
  const updatePeriod = (
    index: number,
    update: Partial<AppFilterTimeRule['periods'][number]>,
  ) => {
    setRule((current) => {
      if (!current) return current;
      const periods = [...current.periods];
      periods[index] = { ...periods[index], ...update };
      return { ...current, periods };
    });
  };
  return (
    <>
      <SectionHeader
        title="禁止上网时段"
        action={
          <Pressable
            onPress={() =>
              setRule((current) =>
                current
                  ? {
                      ...current,
                      periods: [
                        ...current.periods,
                        {
                          start: '21:00',
                          end: '22:00',
                          weekdayList: [1, 2, 3, 4, 5],
                        },
                      ],
                    }
                  : current,
              )
            }
            style={styles.addButton}>
            <Plus size={16} color={colors.blueDark} />
            <AppText kind="caption" style={styles.addText}>添加</AppText>
          </Pressable>
        }
      />
      {rule.periods.map((period, index) => (
        <Card key={index} style={styles.periodCard}>
          <View style={styles.periodHeader}>
            <AppText style={styles.periodTitle}>时段 {index + 1}</AppText>
            <Pressable
              accessibilityLabel={`删除时段 ${index + 1}`}
              onPress={() =>
                setRule((current) =>
                  current
                    ? {
                        ...current,
                        periods: current.periods.filter(
                          (_, periodIndex) => periodIndex !== index,
                        ),
                      }
                    : current,
                )
              }>
              <Trash2 size={18} color={colors.red} />
            </Pressable>
          </View>
          <WeekdaySelector
            selected={period.weekdayList}
            onChange={(weekdayList) => updatePeriod(index, { weekdayList })}
          />
          <TimeRange
            start={period.start}
            end={period.end}
            onStart={(start) => updatePeriod(index, { start })}
            onEnd={(end) => updatePeriod(index, { end })}
          />
        </Card>
      ))}
      {!rule.periods.length ? (
        <Card style={styles.empty}>
          <Muted>尚未配置固定时段，请至少添加一条。</Muted>
        </Card>
      ) : null}
    </>
  );
}

function DynamicRule({
  rule,
  setRule,
}: {
  rule: AppFilterTimeRule;
  setRule: React.Dispatch<React.SetStateAction<AppFilterTimeRule | null>>;
}) {
  return (
    <>
      <Card style={styles.explanation}>
        <AppText kind="caption" style={styles.explanationText}>
          在每日有效范围内，过滤开启 {rule.denyMinutes} 分钟、关闭{' '}
          {rule.allowMinutes} 分钟并循环；有效范围外默认关闭过滤。
        </AppText>
      </Card>
      <SectionHeader title="生效日期" />
      <WeekdaySelector
        selected={rule.weekdayList}
        onChange={(weekdayList) =>
          setRule((current) => current && { ...current, weekdayList })
        }
      />
      <SectionHeader title="每日有效范围" />
      <TimeRange
        start={rule.startTime}
        end={rule.endTime}
        onStart={(startTime) =>
          setRule((current) => current && { ...current, startTime })
        }
        onEnd={(endTime) =>
          setRule((current) => current && { ...current, endTime })
        }
      />
      <View style={styles.durationRow}>
        <NumberField
          label="过滤开启"
          value={rule.denyMinutes}
          onChange={(denyMinutes) =>
            setRule((current) => current && { ...current, denyMinutes })
          }
        />
        <NumberField
          label="过滤关闭"
          value={rule.allowMinutes}
          onChange={(allowMinutes) =>
            setRule((current) => current && { ...current, allowMinutes })
          }
        />
      </View>
    </>
  );
}

function DailyLimits({
  rule,
  setRule,
}: {
  rule: AppFilterTimeRule;
  setRule: React.Dispatch<React.SetStateAction<AppFilterTimeRule | null>>;
}) {
  const update = (day: number, values: Partial<AppFilterDailyLimit>) => {
    setRule((current) => {
      if (!current) return current;
      const dailyLimits = [...current.dailyLimits];
      dailyLimits[day] = { ...dailyLimits[day], ...values };
      return { ...current, dailyLimits };
    });
  };
  return (
    <>
      <Card style={styles.explanation}>
        <AppText kind="caption" style={styles.explanationText}>
          每天分别累计上午和下午的上网时长，达到对应限额后限制访问。
        </AppText>
      </Card>
      <SectionHeader title="每周限额" />
      <Card style={styles.dailyList}>
        {weekdays.map(([day, , fullName], index) => {
          const limit = rule.dailyLimits[day];
          return (
            <View
              key={day}
              style={[
                styles.dailyRow,
                index === weekdays.length - 1 && styles.lastRow,
              ]}>
              <View style={styles.dailyHeader}>
                <AppText style={styles.dailyName}>{fullName}</AppText>
                <Switch
                  value={limit.enabled}
                  onValueChange={(enabled) => update(day, { enabled })}
                  trackColor={{ false: colors.line, true: colors.green }}
                />
              </View>
              <View style={styles.durationRow}>
                <NumberField
                  label="上午限额"
                  value={limit.morningMinutes}
                  disabled={!limit.enabled}
                  onChange={(morningMinutes) => update(day, { morningMinutes })}
                />
                <NumberField
                  label="下午限额"
                  value={limit.afternoonMinutes}
                  disabled={!limit.enabled}
                  onChange={(afternoonMinutes) =>
                    update(day, { afternoonMinutes })
                  }
                />
              </View>
            </View>
          );
        })}
      </Card>
    </>
  );
}

function WeekdaySelector({
  selected,
  onChange,
}: {
  selected: number[];
  onChange: (value: number[]) => void;
}) {
  return (
    <View style={styles.weekdays}>
      {weekdays.map(([day, label]) => {
        const active = selected.includes(day);
        return (
          <Pressable
            key={day}
            onPress={() =>
              onChange(
                active
                  ? selected.filter((value) => value !== day)
                  : [...selected, day],
              )
            }
            style={[styles.weekday, active && styles.weekdayActive]}>
            <AppText
              kind="caption"
              style={[styles.weekdayText, active && styles.weekdayTextActive]}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function TimeRange({
  start,
  end,
  onStart,
  onEnd,
}: {
  start: string;
  end: string;
  onStart: (value: string) => void;
  onEnd: (value: string) => void;
}) {
  return (
    <View style={styles.timeRow}>
      <View style={styles.timeField}>
        <Muted>开始</Muted>
        <TextInput
          value={start}
          onChangeText={onStart}
          placeholder="00:00"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          style={styles.timeInput}
        />
      </View>
      <AppText style={styles.timeDash}>—</AppText>
      <View style={styles.timeField}>
        <Muted>结束</Muted>
        <TextInput
          value={end}
          onChangeText={onEnd}
          placeholder="23:59"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          style={styles.timeInput}
        />
      </View>
    </View>
  );
}

function NumberField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.numberField, disabled && styles.disabled]}>
      <Muted>{label}（分钟）</Muted>
      <TextInput
        value={String(value)}
        onChangeText={(text) => onChange(Number(text.replace(/\D/g, '')) || 0)}
        editable={!disabled}
        keyboardType="number-pad"
        style={styles.numberInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.surfaceBlue,
    borderWidth: 0,
  },
  clockTitle: { fontWeight: '700', marginBottom: 3 },
  clockValue: { color: colors.blueDark, fontSize: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addText: { color: colors.blueDark, fontWeight: '700' },
  periodCard: { gap: 13 },
  periodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  periodTitle: { fontWeight: '700' },
  weekdays: { flexDirection: 'row', gap: 7 },
  weekday: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  weekdayText: { color: colors.ink2 },
  weekdayTextActive: { color: colors.surface, fontWeight: '700' },
  timeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  timeField: { flex: 1, gap: 6 },
  timeInput: {
    height: 46,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    color: colors.ink,
    fontFamily: 'monospace',
    fontSize: 16,
  },
  timeDash: { paddingBottom: 13, color: colors.muted },
  durationRow: { flexDirection: 'row', gap: 10 },
  numberField: { flex: 1, gap: 6 },
  numberInput: {
    height: 46,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    color: colors.ink,
    fontFamily: 'monospace',
  },
  disabled: { opacity: 0.45 },
  explanation: { borderWidth: 0, backgroundColor: colors.surfaceBlue },
  explanationText: { color: colors.blueDark, lineHeight: 19 },
  dailyList: { paddingVertical: 0 },
  dailyRow: {
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  dailyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dailyName: { fontWeight: '700' },
  lastRow: { borderBottomWidth: 0 },
  empty: { alignItems: 'center', paddingVertical: 24 },
  note: { borderWidth: 0, backgroundColor: colors.amberSoft },
  noteText: { color: '#8C5C1C', lineHeight: 19 },
});
