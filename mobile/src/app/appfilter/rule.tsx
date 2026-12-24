import { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react-native';

import { Chip, PrimaryButton } from '@/components/buttons';
import {
  Card,
  ErrorState,
  LoadingState,
  Screen,
  SectionHeader,
  TopBar,
} from '@/components/layout';
import { TimeRange, WeekdaySelector, weekdayOptions } from '@/components/schedule';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { maxAppFilterPeriods } from '@/lib/app-filter';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type {
  AccessLimitMode,
  AppFilterCategory,
  AppFilterPeriod,
  AppFilterRule,
  AppFilterRuleKind,
} from '@/types/router';

const limitModes: [AccessLimitMode, string][] = [
  ['range', '禁止时段'],
  ['duration', '每日时长'],
  ['flow', '每日流量'],
];

function emptyRule(kind: AppFilterRuleKind): AppFilterRule {
  return {
    kind,
    name: '',
    enabled: true,
    scope: 'all',
    mac: '',
    userName: '',
    periods: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], start: '00:00', end: '23:59' }],
    filterQuic: false,
    appIds: [],
    limitMode: 'range',
    dailyLimits: [0, 0, 0, 0, 0, 0, 0],
  };
}

export default function AppFilterRuleScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const kind: AppFilterRuleKind = params.kind === 'access' ? 'access' : 'app';
  const { repository } = useRouterSession();
  const state = useAsyncData(async () => {
    const [rule, users, categories] = await Promise.all([
      params.id
        ? repository!.getAppFilterRule(kind, Number(params.id))
        : emptyRule(kind),
      repository!.getAppFilterUsers(),
      kind === 'app'
        ? repository!.getAppFilterCategories()
        : ([] as AppFilterCategory[]),
    ]);
    return { rule, users, categories };
  }, repository);
  const [draft, setDraft] = useState<AppFilterRule | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);

  const title = `${params.id ? '编辑' : '添加'}${kind === 'app' ? '应用过滤' : '访问控制'}规则`;
  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }

  const { users, categories, rule: initial } = state.data;
  const rule = draft ?? initial;
  const update = (values: Partial<AppFilterRule>) =>
    setDraft((current) => ({ ...(current ?? initial), ...values }));
  const updatePeriod = (index: number, values: Partial<AppFilterPeriod>) =>
    update({
      periods: rule.periods.map((period, position) =>
        position === index ? { ...period, ...values } : period,
      ),
    });

  const submit = async (
    action: 'save' | 'delete',
    operation: () => Promise<void>,
  ) => {
    setBusy(action);
    try {
      await operation();
      router.back();
    } catch (reason) {
      Alert.alert(
        action === 'save' ? '保存失败' : '删除失败',
        reason instanceof Error ? reason.message : '无法更新规则',
      );
      setBusy(null);
    }
  };

  const confirmDelete = () =>
    Alert.alert('删除规则？', `“${rule.name}”将从路由器中移除，限制随即解除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () =>
          submit('delete', () =>
            repository!.deleteAppFilterRule(kind, initial.id!),
          ),
      },
    ]);

  const showPeriods = kind === 'app' || rule.limitMode === 'range';
  // 规则绑定的设备可能已不在路由器的用户列表里，仍需显示出来。
  const devices =
    rule.mac && !users.some((user) => user.mac === rule.mac)
      ? [{ mac: rule.mac, name: rule.userName || rule.mac, online: false }, ...users]
      : users;

  return (
    <Screen>
      <TopBar title={title} />

      <Card style={styles.form}>
        <View style={styles.field}>
          <Muted>规则名称</Muted>
          <TextInput
            accessibilityLabel="规则名称"
            value={rule.name}
            onChangeText={(name) => update({ name })}
            placeholder="例如：晚间禁用短视频"
            placeholderTextColor={colors.muted}
            maxLength={32}
            style={styles.textInput}
          />
        </View>
        <ToggleRow
          label="启用规则"
          value={rule.enabled}
          onChange={(enabled) => update({ enabled })}
        />
        {kind === 'app' ? (
          <ToggleRow
            label="同时过滤 QUIC"
            detail="阻止应用改走 QUIC 绕过识别，可能影响其他使用 QUIC 的网站"
            value={rule.filterQuic}
            onChange={(filterQuic) => update({ filterQuic })}
          />
        ) : null}
      </Card>

      <SectionHeader title="适用设备" />
      <View style={styles.chips}>
        <Chip
          label="全部设备"
          selected={rule.scope === 'all'}
          onPress={() => update({ scope: 'all' })}
        />
        <Chip
          label="指定设备"
          selected={rule.scope === 'single'}
          onPress={() => update({ scope: 'single' })}
        />
      </View>
      {rule.scope === 'single' ? (
        <Card style={styles.list}>
          {devices.map((user, index) => (
            <CheckRow
              key={user.mac}
              label={user.name}
              detail={`${user.mac}${user.online ? ' · 在线' : ''}`}
              checked={rule.mac === user.mac}
              border={index > 0}
              onPress={() => update({ mac: user.mac, userName: user.name })}
            />
          ))}
          {!devices.length ? (
            <View style={styles.empty}><Muted>路由器还没有识别到设备。</Muted></View>
          ) : null}
        </Card>
      ) : null}

      {kind === 'access' ? (
        <>
          <SectionHeader title="限制方式" />
          <View style={styles.chips}>
            {limitModes.map(([mode, label]) => (
              <Chip
                key={mode}
                label={label}
                selected={rule.limitMode === mode}
                onPress={() =>
                  mode !== rule.limitMode &&
                  update({
                    limitMode: mode,
                    // 时长和流量单位不同，切换时不沿用旧数值。
                    dailyLimits: [0, 0, 0, 0, 0, 0, 0],
                    periods: rule.periods.length
                      ? rule.periods
                      : emptyRule(kind).periods,
                  })
                }
              />
            ))}
          </View>
        </>
      ) : null}

      {showPeriods ? (
        <>
          <SectionHeader
            title={kind === 'app' ? '过滤时段' : '禁止上网时段'}
            action={
              rule.periods.length < maxAppFilterPeriods ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    update({
                      periods: [
                        ...rule.periods,
                        { weekdays: [1, 2, 3, 4, 5], start: '21:00', end: '23:00' },
                      ],
                    })
                  }
                  style={styles.add}>
                  <Plus size={16} color={colors.blueDark} />
                  <AppText kind="caption" style={styles.link}>添加</AppText>
                </Pressable>
              ) : null
            }
          />
          {rule.periods.map((period, index) => (
            <Card key={index} style={styles.period}>
              <View style={styles.between}>
                <AppText style={styles.bold}>时段 {index + 1}</AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`删除时段 ${index + 1}`}
                  hitSlop={10}
                  onPress={() =>
                    update({
                      periods: rule.periods.filter((_, item) => item !== index),
                    })
                  }>
                  <Trash2 size={18} color={colors.red} />
                </Pressable>
              </View>
              <WeekdaySelector
                selected={period.weekdays}
                onChange={(weekdays) => updatePeriod(index, { weekdays })}
              />
              <TimeRange
                start={period.start}
                end={period.end}
                onStart={(start) => updatePeriod(index, { start })}
                onEnd={(end) => updatePeriod(index, { end })}
              />
              {/^\d\d:\d\d$/.test(period.end) && period.start > period.end ? (
                <Muted>
                  跨午夜时段按所选当天计算：当天 00:00–{period.end} 和{' '}
                  {period.start}–24:00 生效，不会延续到未选中的次日。
                </Muted>
              ) : null}
            </Card>
          ))}
        </>
      ) : (
        <>
          <SectionHeader
            title={rule.limitMode === 'duration' ? '每日上网时长' : '每日流量'}
          />
          <Card style={styles.list}>
            {weekdayOptions.map(([day, label], index) => (
              <View
                key={day}
                style={[styles.limit, index > 0 && styles.border]}>
                <AppText style={styles.bold}>周{label}</AppText>
                <View style={styles.limitValue}>
                  <TextInput
                    accessibilityLabel={`周${label}限额`}
                    value={String(rule.dailyLimits[day])}
                    onChangeText={(text) =>
                      update({
                        dailyLimits: rule.dailyLimits.map((value, item) =>
                          item === day
                            ? Number(text.replace(/\D/g, '')) || 0
                            : value,
                        ),
                      })
                    }
                    keyboardType="number-pad"
                    maxLength={7}
                    selectTextOnFocus
                    style={styles.limitInput}
                  />
                  <Muted>{rule.limitMode === 'duration' ? '分钟' : 'MB'}</Muted>
                </View>
              </View>
            ))}
          </Card>
          <Muted>0 表示当天不限。超过限额后，设备当天将无法上网。</Muted>
        </>
      )}

      {kind === 'app' ? (
        <AppPicker
          categories={categories}
          selected={rule.appIds}
          onChange={(appIds) => update({ appIds })}
        />
      ) : null}

      <PrimaryButton
        label="保存规则"
        loading={busy === 'save'}
        disabled={busy != null}
        onPress={() => submit('save', () => repository!.saveAppFilterRule(rule))}
      />
      {initial.id != null ? (
        <PrimaryButton
          label="删除规则"
          danger
          loading={busy === 'delete'}
          disabled={busy != null}
          onPress={confirmDelete}
        />
      ) : null}
    </Screen>
  );
}

function AppPicker({
  categories,
  selected,
  onChange,
}: {
  categories: AppFilterCategory[];
  selected: number[];
  onChange: (value: number[]) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const chosen = useMemo(() => new Set(selected), [selected]);
  const keyword = query.trim().toLowerCase();
  const visible = categories
    .map((category) => ({
      ...category,
      matches: keyword
        ? category.apps.filter((app) => app.name.toLowerCase().includes(keyword))
        : category.apps,
    }))
    .filter((category) => category.matches.length);

  const setApps = (ids: number[], checked: boolean) => {
    const next = new Set(chosen);
    ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
    onChange([...next]);
  };

  return (
    <>
      <SectionHeader
        title="过滤应用"
        action={<Muted>已选 {selected.length}</Muted>}
      />
      <TextInput
        accessibilityLabel="搜索应用"
        value={query}
        onChangeText={setQuery}
        placeholder="搜索应用"
        placeholderTextColor={colors.muted}
        style={styles.search}
      />
      <Card style={styles.list}>
        {visible.map((category, index) => {
          const open = Boolean(keyword) || expanded === category.name;
          const count = category.apps.filter((app) => chosen.has(app.id)).length;
          const ids = category.matches.map((app) => app.id);
          const all = ids.every((id) => chosen.has(id));
          return (
            <View
              key={category.name}
              style={index > 0 ? styles.border : undefined}>
              <View style={styles.category}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  onPress={() => setExpanded(open ? null : category.name)}
                  style={styles.categoryHeader}>
                  {open ? (
                    <ChevronDown size={18} color={colors.muted} />
                  ) : (
                    <ChevronRight size={18} color={colors.muted} />
                  )}
                  <View style={styles.copy}>
                    <AppText style={styles.bold}>{category.name}</AppText>
                    <Muted>已选 {count} / {category.apps.length}</Muted>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setApps(ids, !all)}>
                  <AppText kind="caption" style={styles.link}>
                    {all ? '取消全选' : '全选'}
                  </AppText>
                </Pressable>
              </View>
              {open
                ? category.matches.map((app) => (
                    <CheckRow
                      key={app.id}
                      label={app.name}
                      checked={chosen.has(app.id)}
                      border
                      onPress={() => setApps([app.id], !chosen.has(app.id))}
                    />
                  ))
                : null}
            </View>
          );
        })}
        {!visible.length ? (
          <View style={styles.empty}>
            <Muted>{keyword ? '没有匹配的应用。' : '特征库中没有应用。'}</Muted>
          </View>
        ) : null}
      </Card>
    </>
  );
}

function ToggleRow({
  label,
  detail,
  value,
  onChange,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={[styles.toggle, styles.border]}>
      <View style={styles.copy}>
        <AppText style={styles.bold}>{label}</AppText>
        {detail ? <Muted>{detail}</Muted> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.line, true: colors.green }}
      />
    </View>
  );
}

function CheckRow({
  label,
  detail,
  checked,
  border,
  onPress,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  border?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={[styles.checkRow, border && styles.border]}>
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>
        {checked ? <Check size={14} color={colors.surface} /> : null}
      </View>
      <View style={styles.copy}>
        <AppText>{label}</AppText>
        {detail ? <Muted>{detail}</Muted> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { paddingVertical: 0 },
  field: { minHeight: 70, justifyContent: 'center', gap: 5 },
  textInput: { padding: 0, color: colors.ink, fontSize: 15 },
  toggle: {
    minHeight: 60,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  border: { borderTopWidth: 1, borderTopColor: colors.line },
  copy: { flex: 1, gap: 3 },
  bold: { fontWeight: '700' },
  link: { color: colors.blueDark, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { paddingVertical: 0 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  period: { gap: 13 },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  limit: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  limitValue: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  limitInput: {
    width: 96,
    height: 40,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 0,
    textAlign: 'right',
    color: colors.ink,
    fontFamily: 'monospace',
  },
  search: {
    height: 46,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    color: colors.ink,
  },
  category: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  categoryHeader: {
    flex: 1,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkRow: {
    minHeight: 50,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  empty: { alignItems: 'center', paddingVertical: 24 },
});
