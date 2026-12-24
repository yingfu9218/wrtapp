import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText, Muted } from '@/components/text';
import { colors, radii } from '@/theme/tokens';

/** 0 = 周日，与 OpenAppFilter 的星期编号一致；界面按周一开头展示。 */
export const weekdayOptions: [day: number, short: string][] = [
  [1, '一'],
  [2, '二'],
  [3, '三'],
  [4, '四'],
  [5, '五'],
  [6, '六'],
  [0, '日'],
];

export function formatWeekdays(days: number[]): string {
  if (days.length === 7) return '每天';
  const key = [...days].sort((a, b) => a - b).join(',');
  if (key === '1,2,3,4,5') return '工作日';
  if (key === '0,6') return '周末';
  return `周${weekdayOptions
    .filter(([day]) => days.includes(day))
    .map(([, label]) => label)
    .join('、')}`;
}

export function WeekdaySelector({
  selected,
  onChange,
}: {
  selected: number[];
  onChange: (value: number[]) => void;
}) {
  return (
    <View style={styles.weekdays}>
      {weekdayOptions.map(([day, label]) => {
        const active = selected.includes(day);
        return (
          <Pressable
            key={day}
            accessibilityRole="checkbox"
            accessibilityLabel={`周${label}`}
            accessibilityState={{ checked: active }}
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

export function TimeRange({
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
          accessibilityLabel="开始时间"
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
          accessibilityLabel="结束时间"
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

const styles = StyleSheet.create({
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
});
