import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  ExternalLink,
  ShieldCheck,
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
import type { AppFilterSnapshot } from '@/types/router';

export default function AppFilterScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getAppFilter(), repository);
  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<AppFilterSnapshot['mode']>('selected');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state.data) return;
    const next = state.data;
    const task = setTimeout(() => {
      setEnabled(next.enabled);
      setMode(next.mode);
      setSelected(new Set(next.selectedAppIds));
    }, 0);
    return () => clearTimeout(task);
  }, [state.data]);

  const selectedCount = selected.size;
  const totalCount = useMemo(
    () => state.data?.categories.reduce((sum, item) => sum + item.apps.length, 0) ?? 0,
    [state.data],
  );

  if (state.loading && !state.data) {
    return <Screen><TopBar title="应用过滤" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="应用过滤" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  if (!data.installed) {
    return (
      <Screen>
        <TopBar title="应用过滤" />
        <Card>
          <AppText kind="headline">OpenAppFilter 不可用</AppText>
          <Muted>路由器未暴露 appfilter ubus 对象，请检查服务是否已安装并启动。</Muted>
        </Card>
      </Screen>
    );
  }

  const toggleApp = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await repository!.saveAppFilter(data, {
        enabled,
        mode,
        selectedAppIds: [...selected],
      });
      await state.reload();
      Alert.alert('已保存', '过滤设置已写入 OpenAppFilter 并重新加载规则。');
    } catch (reason) {
      Alert.alert(
        '保存失败',
        reason instanceof Error ? reason.message : '无法保存应用过滤规则',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title="应用过滤" />

      <Card style={styles.hero}>
        <View style={styles.heroIcon}>
          <ShieldCheck size={24} color={colors.blueDark} />
        </View>
        <View style={styles.heroCopy}>
          <AppText kind="headline">
            {data.engineRunning ? '识别引擎运行中' : enabled ? '等待引擎运行' : '过滤已关闭'}
          </AppText>
          <Muted>
            {data.version ? `OpenAppFilter ${data.version}` : 'OpenAppFilter'}
            {' · '}
            已选 {selectedCount} / {totalCount}
          </Muted>
        </View>
        <Switch
          value={enabled}
          onValueChange={setEnabled}
          trackColor={{ false: colors.line, true: colors.green }}
        />
      </Card>

      <SectionHeader title="过滤范围" />
      <View style={styles.modeRow}>
        <Chip
          label="指定应用"
          selected={mode === 'selected'}
          onPress={() => setMode('selected')}
        />
        <Chip
          label="全部已识别应用"
          selected={mode === 'all'}
          onPress={() => setMode('all')}
        />
      </View>
      <Muted>
        这里遵循路由器当前 OpenAppFilter 源码逻辑：选择“指定应用”时，下方勾选项会被过滤。
      </Muted>

      <Pressable
        onPress={() => router.push('/appfilter/time' as Href)}
        style={({ pressed }) => [
          styles.timeEntry,
          pressed && styles.pressed,
        ]}>
        <View style={styles.timeIcon}>
          <Clock3 size={21} color={colors.blueDark} />
        </View>
        <View style={styles.timeCopy}>
          <AppText style={styles.categoryTitle}>时间规则</AppText>
          <Muted>固定时段、动态循环与每日上网限额</Muted>
        </View>
        <ChevronRight size={19} color={colors.muted} />
      </Pressable>

      {mode === 'selected' ? (
        <>
          <SectionHeader title="应用分类" />
          <Card style={styles.categoryList}>
            {data.categories.map((category, index) => {
              const isExpanded = expanded === category.name;
              const categorySelected = category.apps.filter((app) =>
                selected.has(app.id),
              ).length;
              return (
                <View
                  key={`${category.name}-${index}`}
                  style={index > 0 ? styles.categoryBorder : undefined}>
                  <Pressable
                    onPress={() =>
                      setExpanded((value) =>
                        value === category.name ? null : category.name,
                      )
                    }
                    style={styles.categoryHeader}>
                    <View style={styles.categoryCopy}>
                      <AppText style={styles.categoryTitle}>{category.name}</AppText>
                      <Muted>
                        已选 {categorySelected} / {category.apps.length}
                      </Muted>
                    </View>
                    {isExpanded ? (
                      <ChevronDown size={19} color={colors.muted} />
                    ) : (
                      <ChevronRight size={19} color={colors.muted} />
                    )}
                  </Pressable>
                  {isExpanded
                    ? category.apps.map((app) => {
                        const checked = selected.has(app.id);
                        return (
                          <Pressable
                            key={app.id}
                            onPress={() => toggleApp(app.id)}
                            style={styles.appRow}>
                            <View
                              style={[
                                styles.checkbox,
                                checked && styles.checkboxChecked,
                              ]}>
                              {checked ? (
                                <Check size={14} color={colors.surface} />
                              ) : null}
                            </View>
                            <AppText style={styles.appName}>{app.name}</AppText>
                            <AppText kind="data" style={styles.appId}>
                              {app.id}
                            </AppText>
                          </Pressable>
                        );
                      })
                    : null}
                </View>
              );
            })}
          </Card>
        </>
      ) : null}

      <PrimaryButton
        label="保存过滤规则"
        onPress={save}
        loading={saving}
      />
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/luci',
            params: {
              title: 'OpenAppFilter 高级管理',
              path: '/cgi-bin/luci/admin/services/appfilter',
            },
          })
        }
        style={styles.luci}>
        <ExternalLink size={17} color={colors.blueDark} />
        <AppText kind="caption" style={styles.luciText}>
          打开 LuCI 中的用户、时段和特征库设置
        </AppText>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: { flex: 1, gap: 4 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryList: { paddingVertical: 0 },
  categoryBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  categoryHeader: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  categoryCopy: { flex: 1, gap: 3 },
  categoryTitle: { fontWeight: '700' },
  appRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 4,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSoft,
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
  checkboxChecked: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  appName: { flex: 1 },
  appId: { color: colors.muted, fontSize: 9 },
  luci: {
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  luciText: { color: colors.blueDark, fontWeight: '700' },
  timeEntry: {
    minHeight: 68,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.lg,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  timeIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeCopy: { flex: 1, gap: 3 },
  pressed: { opacity: 0.62 },
});
