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
import { Clock3, Trash2 } from 'lucide-react-native';

import { Chip, PrimaryButton } from '@/components/buttons';
import { Card, LoadingState, Screen, SectionHeader, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { TimeControlRuleDraft } from '@/types/router';

const dayLabels = ['一', '二', '三', '四', '五', '六', '日'];
const emptyDraft: TimeControlRuleDraft = {
  comment: '',
  mac: '',
  enabled: true,
  timeStart: '21:00',
  timeEnd: '07:00',
  week: [1, 2, 3, 4, 5, 6, 7],
  quotaEnabled: false,
  quotaMinutes: 120,
};

export default function TimeControlRuleScreen() {
  const router = useRouter();
  const { section, mac, name } = useLocalSearchParams<{
    section?: string;
    mac?: string;
    name?: string;
  }>();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getTimeControl(), repository);
  const [draftOverride, setDraftOverride] = useState<TimeControlRuleDraft | null>(null);
  const [quotaTextOverride, setQuotaTextOverride] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const existing = useMemo(
    () => state.data?.rules.find((rule) => rule.section === section),
    [section, state.data],
  );

  const baseDraft = useMemo<TimeControlRuleDraft>(() => {
    if (!existing) {
      return {
        ...emptyDraft,
        comment: name || '',
        mac: mac?.toUpperCase() || '',
      };
    }
    return {
      section: existing.section,
      uid: existing.uid,
      comment: existing.comment,
      mac: existing.mac,
      enabled: existing.enabled,
      timeStart: existing.timeStart,
      timeEnd: existing.timeEnd,
      week: existing.week,
      quotaEnabled: existing.quotaEnabled,
      quotaMinutes: existing.quotaMinutes,
    };
  }, [existing, mac, name]);
  const draft = draftOverride ?? baseDraft;
  const quotaText =
    quotaTextOverride ?? String(existing?.quotaMinutes ?? emptyDraft.quotaMinutes);

  if (state.loading && !state.data) {
    return <Screen><TopBar title={section ? '编辑规则' : '添加规则'} /><LoadingState /></Screen>;
  }

  const update = <K extends keyof TimeControlRuleDraft>(
    key: K,
    value: TimeControlRuleDraft[K],
  ) =>
    setDraftOverride((current) => ({
      ...(current ?? baseDraft),
      [key]: value,
    }));

  const toggleDay = (day: number) => {
    setDraftOverride((current) => {
      const source = current ?? baseDraft;
      return {
        ...source,
        week: source.week.includes(day)
          ? source.week.filter((value) => value !== day)
          : [...source.week, day].sort((a, b) => a - b),
      };
    });
  };

  const validate = () => {
    if (!draft.comment.trim()) return '请输入设备名称或规则备注';
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(draft.mac.trim())) {
      return '请输入有效的 MAC 地址，例如 AA:BB:CC:DD:EE:FF';
    }
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!timePattern.test(draft.timeStart) || !timePattern.test(draft.timeEnd)) {
      return '阻止时段必须使用 24 小时 HH:MM 格式';
    }
    if (!draft.week.length) return '至少选择一个生效日';
    const quota = Number(quotaText);
    if (draft.quotaEnabled && (!Number.isInteger(quota) || quota < 1 || quota > 1440)) {
      return '每日配额应为 1 到 1440 分钟';
    }
    return null;
  };

  const save = async () => {
    const error = validate();
    if (error) {
      Alert.alert('规则尚未完成', error);
      return;
    }
    setSaving(true);
    try {
      await repository!.saveTimeControlRule({
        ...draft,
        comment: draft.comment.trim(),
        mac: draft.mac.trim().toUpperCase(),
        quotaMinutes: Number(quotaText),
      });
      router.back();
    } catch (reason) {
      Alert.alert('保存失败', reason instanceof Error ? reason.message : '无法保存 TimeControl 规则');
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!draft.section) return;
    Alert.alert('删除这条规则？', '删除后需要重新添加才能恢复。', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await repository!.deleteTimeControlRule(draft.section!);
            router.back();
          } catch (reason) {
            Alert.alert('删除失败', reason instanceof Error ? reason.message : '无法删除规则');
          }
        },
      },
    ]);
  };

  return (
    <Screen>
      <TopBar
        title={section ? '编辑设备规则' : '添加设备规则'}
        right={
          draft.section ? (
            <Pressable onPress={remove}>
              <Trash2 size={19} color={colors.red} />
            </Pressable>
          ) : undefined
        }
      />

      <Card style={styles.statusCard}>
        <View style={styles.statusIdentity}>
          <Clock3 size={21} color={colors.blueDark} />
          <View>
            <AppText style={styles.fieldTitle}>启用这条设备规则</AppText>
            <Muted>服务是否运行由所有设备规则共同决定</Muted>
          </View>
        </View>
        <Switch
          value={draft.enabled}
          onValueChange={(value) => update('enabled', value)}
          trackColor={{ false: colors.line, true: colors.green }}
        />
      </Card>

      <SectionHeader title="设备" />
      <Card style={styles.formCard}>
        <Field
          label="名称 / 备注"
          value={draft.comment}
          placeholder="例如：儿童平板"
          onChangeText={(value) => update('comment', value)}
        />
        <Field
          label="MAC 地址"
          value={draft.mac}
          placeholder="AA:BB:CC:DD:EE:FF"
          autoCapitalize="characters"
          onChangeText={(value) => update('mac', value)}
          last
        />
      </Card>

      <SectionHeader title="阻止时段" />
      <Card style={styles.formCard}>
        <View style={styles.timeRow}>
          <TimeField label="开始阻止" value={draft.timeStart} onChange={(value) => update('timeStart', value)} />
          <View style={styles.timeLine} />
          <TimeField label="停止阻止" value={draft.timeEnd} onChange={(value) => update('timeEnd', value)} />
        </View>
        <AppText kind="caption" style={styles.explanation}>
          在所选日期的这个时间区间内阻止设备联网；跨午夜时段可直接填写，例如 21:30–07:00。
        </AppText>
      </Card>

      <View style={styles.weekHeader}>
        <SectionHeader title="生效日" />
        <View style={styles.shortcuts}>
          <Pressable onPress={() => update('week', [1, 2, 3, 4, 5])}>
            <AppText kind="caption" style={styles.link}>工作日</AppText>
          </Pressable>
          <Pressable onPress={() => update('week', [1, 2, 3, 4, 5, 6, 7])}>
            <AppText kind="caption" style={styles.link}>每天</AppText>
          </Pressable>
        </View>
      </View>
      <View style={styles.days}>
        {dayLabels.map((label, index) => (
          <Chip
            key={label}
            label={label}
            selected={draft.week.includes(index + 1)}
            onPress={() => toggleDay(index + 1)}
          />
        ))}
      </View>

      <SectionHeader title="每日联网配额" />
      <Card style={styles.quotaCard}>
        <View style={styles.quotaTop}>
          <View>
            <AppText style={styles.fieldTitle}>启用每日配额</AppText>
            <Muted>仅在线且未处于阻止时段时累计</Muted>
          </View>
          <Switch
            value={draft.quotaEnabled}
            onValueChange={(value) => update('quotaEnabled', value)}
            trackColor={{ false: colors.line, true: colors.green }}
          />
        </View>
        {draft.quotaEnabled ? (
          <View style={styles.quotaInputRow}>
            <TextInput
              value={quotaText}
              onChangeText={setQuotaTextOverride}
              keyboardType="number-pad"
              maxLength={4}
              style={styles.quotaInput}
            />
            <AppText>分钟 / 天</AppText>
          </View>
        ) : null}
      </Card>

      <PrimaryButton label="保存设备规则" onPress={save} loading={saving} />
    </Screen>
  );
}

function Field({
  label,
  value,
  placeholder,
  onChangeText,
  autoCapitalize = 'none',
  last,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  last?: boolean;
}) {
  return (
    <View style={[styles.field, last && styles.lastField]}>
      <AppText kind="caption" style={styles.fieldLabel}>{label}</AppText>
      <TextInput
        value={value}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        onChangeText={onChangeText}
        style={styles.textInput}
      />
    </View>
  );
}

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.timeField}>
      <Muted>{label}</Muted>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        style={styles.timeInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceBlue,
    borderWidth: 0,
  },
  statusIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  fieldTitle: { fontWeight: '700' },
  formCard: { paddingVertical: 0 },
  field: { minHeight: 70, justifyContent: 'center', gap: 5, borderBottomWidth: 1, borderBottomColor: colors.line },
  lastField: { borderBottomWidth: 0 },
  fieldLabel: { color: colors.muted },
  textInput: { padding: 0, color: colors.ink, fontSize: 15 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  timeField: { flex: 1, gap: 5 },
  timeInput: {
    height: 46,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    textAlign: 'center',
    color: colors.ink,
    fontSize: 19,
    fontFamily: 'monospace',
  },
  timeLine: { width: 12, height: 1, backgroundColor: colors.muted, marginTop: 18 },
  explanation: { color: colors.ink2, marginTop: 12 },
  weekHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  shortcuts: { flexDirection: 'row', gap: 12 },
  link: { color: colors.blueDark, fontWeight: '700' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quotaCard: { gap: 14 },
  quotaTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quotaInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  quotaInput: {
    width: 82,
    height: 42,
    borderRadius: 11,
    backgroundColor: colors.surfaceSoft,
    textAlign: 'center',
    color: colors.ink,
    fontSize: 17,
  },
});
