import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Check, ChevronDown, ChevronRight, Gauge } from 'lucide-react-native';

import { Card, ErrorState, LoadingState, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { OpenClashProxyGroup } from '@/types/router';

const title = '策略组与节点';

const groupTypes: Record<string, string> = {
  Selector: '手动选择',
  URLTest: '自动测速',
  Fallback: '故障转移',
  LoadBalance: '负载均衡',
  Smart: '智能选择',
  Relay: '链式代理',
};

function delayText(delayMs?: number) {
  if (delayMs == null) return '';
  return delayMs > 0 ? `${delayMs} ms` : '超时';
}

function delayColor(delayMs?: number) {
  if (!delayMs) return delayMs === 0 ? colors.red : colors.muted;
  if (delayMs < 300) return colors.green;
  return delayMs < 800 ? colors.amber : colors.red;
}

export default function OpenClashProxiesScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getOpenClashGroups(), repository);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [delays, setDelays] = useState<Record<string, number>>({});

  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState label="正在读取策略组…" /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    try {
      await task();
    } catch (reason) {
      Alert.alert('操作失败', reason instanceof Error ? reason.message : '未知错误');
    } finally {
      setBusy(null);
    }
  };

  const select = (group: OpenClashProxyGroup, node: string) =>
    run(`${group.name}/${node}`, async () => {
      await repository!.selectOpenClashNode(group.name, node);
      state.setData((current) =>
        current!.map((item) =>
          item.name === group.name ? { ...item, now: node } : item,
        ),
      );
    });

  const test = (group: OpenClashProxyGroup) =>
    run(group.name, async () => {
      const result = await repository!.testOpenClashGroup(group);
      setDelays((current) => ({
        ...current,
        ...Object.fromEntries(
          group.nodes.map((node) => [node.name, result[node.name] ?? 0]),
        ),
      }));
    });

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title={title} />
      <Muted>
        手动选择类型的策略组可以切换节点，切换后新连接立即使用。对自动类型的策略组测速，核心会重新选择节点。
      </Muted>
      {state.data.length === 0 ? (
        <Card><Muted>当前配置没有策略组。</Muted></Card>
      ) : null}
      {state.data.map((group) => {
        const open = expanded === group.name;
        const current = group.nodes.find((node) => node.name === group.now);
        const currentDelay =
          group.now == null ? undefined : (delays[group.now] ?? current?.delayMs);
        return (
          <Card key={group.name} style={styles.group}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setExpanded(open ? null : group.name)}
              style={styles.header}>
              <View style={styles.copy}>
                <AppText style={styles.name}>{group.name}</AppText>
                <Muted>
                  {groupTypes[group.type] ?? group.type} · {group.nodes.length} 个选项
                </Muted>
                <AppText kind="caption" style={styles.now} numberOfLines={1}>
                  {group.now || '由核心动态分配'}
                </AppText>
              </View>
              <AppText kind="data" style={{ color: delayColor(currentDelay) }}>
                {delayText(currentDelay)}
              </AppText>
              {open ? (
                <ChevronDown size={19} color={colors.muted} />
              ) : (
                <ChevronRight size={19} color={colors.muted} />
              )}
            </Pressable>
            {open ? (
              <View>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy != null}
                  onPress={() => test(group)}
                  style={[styles.test, busy != null && styles.disabled]}>
                  {busy === group.name ? (
                    <ActivityIndicator size="small" color={colors.blueDark} />
                  ) : (
                    <Gauge size={16} color={colors.blueDark} />
                  )}
                  <AppText kind="caption" style={styles.testText}>
                    {busy === group.name ? '正在测速…' : '测速本组'}
                  </AppText>
                </Pressable>
                {group.nodes.map((node) => {
                  const active = node.name === group.now;
                  const delayMs = delays[node.name] ?? node.delayMs;
                  return (
                    <Pressable
                      key={node.name}
                      accessibilityRole="radio"
                      accessibilityLabel={`节点 ${node.name}`}
                      accessibilityState={{
                        checked: active,
                        disabled: !group.selectable,
                      }}
                      disabled={!group.selectable || active || busy != null}
                      onPress={() => select(group, node.name)}
                      style={styles.node}>
                      <View style={styles.check}>
                        {busy === `${group.name}/${node.name}` ? (
                          <ActivityIndicator size="small" color={colors.blue} />
                        ) : active ? (
                          <Check size={17} color={colors.blue} />
                        ) : null}
                      </View>
                      <View style={styles.copy}>
                        <AppText kind="caption" style={active && styles.active}>
                          {node.name}
                        </AppText>
                        {node.type ? <Muted>{groupTypes[node.type] ?? node.type}</Muted> : null}
                      </View>
                      <AppText kind="data" style={{ color: delayColor(delayMs) }}>
                        {delayText(delayMs)}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { paddingVertical: 4 },
  header: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { flex: 1, gap: 2 },
  name: { fontWeight: '700' },
  now: { color: colors.blueDark },
  test: {
    height: 40,
    marginBottom: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  testText: { color: colors.blueDark, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  node: {
    minHeight: 50,
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  check: { width: 22, alignItems: 'center' },
  active: { color: colors.blueDark, fontWeight: '700' },
});
