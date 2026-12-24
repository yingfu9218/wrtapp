import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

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
import { useConfirmedAction } from '@/hooks/use-confirmed-action';
import { formatBytes, formatDateTime } from '@/lib/format';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { OpenClashConfigFile, OpenClashProvider } from '@/types/router';

const title = '配置与订阅';

function providerDetail(provider: OpenClashProvider): string {
  const lines = [
    `${provider.count} ${provider.kind === 'proxy' ? '个节点' : '条规则'} · ${
      provider.updatedAt ? `更新于 ${formatDateTime(provider.updatedAt)}` : '尚未更新'
    }`,
  ];
  if (provider.usedBytes != null) {
    lines.push(
      `已用 ${formatBytes(provider.usedBytes)}${
        provider.totalBytes ? ` / ${formatBytes(provider.totalBytes)}` : ''
      }${provider.expiresAt ? ` · 到期 ${formatDateTime(provider.expiresAt)}` : ''}`,
    );
  }
  return lines.join('\n');
}

export default function OpenClashConfigsScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getOpenClashConfigs(), repository);
  const { busy, execute } = useConfirmedAction(state.reload);
  const [usage, setUsage] = useState<Record<string, string>>({});

  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState label="正在读取配置…" /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }
  const { files, providers } = state.data;

  const switchTo = (file: OpenClashConfigFile) =>
    execute({
      key: `switch:${file.name}`,
      confirm: {
        title: `切换到 ${file.name}？`,
        message:
          'OpenClash 会被启用并在后台重启，代理连接会中断约一分钟；配置无效时核心可能无法启动。',
        label: '切换并重启',
        danger: true,
      },
      run: async () => {
        await repository!.switchOpenClashConfig(file.name);
        return '配置已切换，核心正在后台重启。请返回 OpenClash 页面确认运行状态。';
      },
    });

  const update = (file: OpenClashConfigFile) =>
    execute({
      key: `update:${file.name}`,
      confirm: {
        title: `更新 ${file.name}？`,
        message: file.active
          ? '路由器会重新下载订阅；内容有变化时 OpenClash 会重启，代理连接会短暂中断。'
          : '路由器会重新下载该订阅，当前生效的配置不受影响。',
        label: '更新',
      },
      run: async () =>
        (await repository!.updateOpenClashConfig(file.name))
          ? '订阅已更新，配置文件内容已变化。'
          : '更新已执行，但配置文件没有变化：可能已是最新，也可能下载失败，请查看插件日志。',
    });

  const queryUsage = (file: OpenClashConfigFile) =>
    execute({
      key: `usage:${file.name}`,
      run: async () => {
        const rows = await repository!.getOpenClashSubscriptionUsage(file.name);
        const text = rows
          .map((row) =>
            [
              row.name,
              `已用 ${row.used ?? '未知'} / ${row.total ?? '未知'}`,
              row.expire ? `到期 ${row.expire}` : undefined,
            ]
              .filter(Boolean)
              .join(' · '),
          )
          .join('\n');
        setUsage((current) => ({
          ...current,
          [file.name]: text || '机场没有返回流量信息',
        }));
      },
    });

  const updateProvider = (provider: OpenClashProvider) =>
    execute({
      key: `${provider.kind}:${provider.name}`,
      run: () => repository!.updateOpenClashProvider(provider),
    });

  const renderProviders = (kind: OpenClashProvider['kind'], empty: string) => {
    const items = (providers ?? []).filter((item) => item.kind === kind);
    if (!items.length) {
      return (
        <Card>
          <Muted>
            {providers ? empty : '核心未运行或控制器不可访问，暂时无法读取。'}
          </Muted>
        </Card>
      );
    }
    return (
      <Card style={styles.list}>
        {items.map((provider, index) => (
          <View key={provider.name} style={[styles.row, index > 0 && styles.border]}>
            <View style={styles.copy}>
              <AppText style={styles.name}>{provider.name}</AppText>
              <Muted>{providerDetail(provider)}</Muted>
            </View>
            {provider.remote ? (
              <TextAction
                label="更新"
                accessibilityLabel={`更新 ${provider.name}`}
                loading={busy === `${provider.kind}:${provider.name}`}
                disabled={busy != null}
                onPress={() => updateProvider(provider)}
              />
            ) : null}
          </View>
        ))}
      </Card>
    );
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title={title} />

      <SectionHeader title="配置文件" />
      {files.length ? (
        <Card style={styles.list}>
          {files.map((file, index) => (
            <View key={file.name} style={[styles.file, index > 0 && styles.border]}>
              <View style={styles.fileTop}>
                <AppText style={[styles.name, styles.copy]}>{file.name}</AppText>
                {file.active ? (
                  <View style={styles.badge}>
                    <AppText kind="caption" style={styles.badgeText}>当前配置</AppText>
                  </View>
                ) : null}
              </View>
              <Muted>
                {formatBytes(file.sizeBytes)} · 修改于 {formatDateTime(file.modifiedAt)}
                {file.subscribed ? '' : ' · 本地文件，无订阅'}
              </Muted>
              {usage[file.name] ? (
                <AppText kind="caption" style={styles.usage}>{usage[file.name]}</AppText>
              ) : null}
              {!file.active || file.subscribed ? (
                <View style={styles.actions}>
                  {!file.active ? (
                    <TextAction
                      label="切换"
                      accessibilityLabel={`切换到 ${file.name}`}
                      loading={busy === `switch:${file.name}`}
                      disabled={busy != null}
                      onPress={() => switchTo(file)}
                    />
                  ) : null}
                  {file.subscribed ? (
                    <>
                      <TextAction
                        label="更新订阅"
                        accessibilityLabel={`更新订阅 ${file.name}`}
                        loading={busy === `update:${file.name}`}
                        disabled={busy != null}
                        onPress={() => update(file)}
                      />
                      <TextAction
                        label="查询流量"
                        accessibilityLabel={`查询流量 ${file.name}`}
                        loading={busy === `usage:${file.name}`}
                        disabled={busy != null}
                        onPress={() => queryUsage(file)}
                      />
                    </>
                  ) : null}
                </View>
              ) : null}
            </View>
          ))}
        </Card>
      ) : (
        <Card><Muted>路由器上没有配置文件，请先在 LuCI Web 中添加订阅或上传配置。</Muted></Card>
      )}

      <SectionHeader title="节点提供者" />
      {renderProviders('proxy', '当前配置没有使用节点提供者（proxy-providers）。')}

      <SectionHeader title="规则提供者" />
      {renderProviders('rule', '当前配置没有使用规则提供者（rule-providers）。')}
    </Screen>
  );
}

function TextAction({
  label,
  accessibilityLabel,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, disabled && !loading && styles.disabled]}>
      {loading ? (
        <ActivityIndicator size="small" color={colors.blueDark} />
      ) : (
        <AppText kind="caption" style={styles.actionText}>{label}</AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 0 },
  file: { paddingVertical: 12, gap: 5 },
  fileTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 10 },
  border: { borderTopWidth: 1, borderTopColor: colors.line },
  copy: { flex: 1, gap: 2 },
  name: { fontWeight: '700' },
  usage: { color: colors.blueDark },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.greenSoft,
  },
  badgeText: { color: colors.green, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: {
    minWidth: 62,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { color: colors.blueDark, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
