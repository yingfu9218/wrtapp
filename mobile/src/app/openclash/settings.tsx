import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Switch, View } from 'react-native';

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
import { useConfirmedAction } from '@/hooks/use-confirmed-action';
import { openClashLogLevels } from '@/lib/openclash';
import { useRouterSession } from '@/state/router-session';
import { colors } from '@/theme/tokens';
import type {
  OpenClashLogLevel,
  OpenClashRunMode,
  OpenClashSettingKey,
  OpenClashSettings,
} from '@/types/router';

const title = '运行设置';

const chinaRoutes: [OpenClashSettings['chinaRoute'], string][] = [
  ['1', '绕过中国大陆'],
  ['2', '绕过海外'],
  ['0', '关闭'],
];

const logLevels: Record<OpenClashLogLevel, string> = {
  debug: '调试',
  info: '信息',
  warning: '警告',
  error: '错误',
  silent: '静默',
};

export default function OpenClashSettingsScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getOpenClashSettings(), repository);
  const { busy, execute } = useConfirmedAction(state.reload);

  if (state.loading && !state.data) {
    return <Screen><TopBar title={title} /><LoadingState label="正在读取设置…" /></Screen>;
  }
  if (!state.data) {
    return (
      <Screen>
        <TopBar title={title} />
        <ErrorState message={state.error ?? '加载失败'} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data;
  // 名称与 LuCI 一致：Fake-IP 的普通模式称“增强”，Redir-Host 称“兼容”。
  const runModes: [OpenClashRunMode, string][] = [
    ['normal', data.operationMode === 'redir-host' ? '兼容' : '增强'],
    ['tun', 'TUN'],
    ['mix', '混合'],
  ];
  const restartNote = data.running
    ? 'OpenClash 会立即重启，代理连接会中断约一分钟。'
    : '设置会保存，并在下次启动 OpenClash 时生效。';
  const reloadNote = data.running
    ? '核心会重新载入配置，现有连接可能短暂中断。'
    : '设置会保存，并在下次启动 OpenClash 时生效。';

  const change = (
    setting: OpenClashSettingKey,
    value: '0' | '1' | '2',
    name: string,
    message: string,
  ) =>
    execute({
      key: setting,
      confirm: { title: name, message, label: '确认' },
      run: () => repository!.setOpenClashSetting(setting, value),
    });

  const toggle = (
    setting: OpenClashSettingKey,
    name: string,
    detail: string,
    value: boolean,
    message: string,
  ) => (
    <SettingRow title={name} detail={detail} loading={busy === setting}>
      <Switch
        accessibilityLabel={name}
        value={value}
        disabled={busy != null}
        onValueChange={(next) =>
          change(setting, next ? '1' : '0', `${next ? '开启' : '关闭'}${name}？`, message)
        }
        trackColor={{ true: colors.green, false: colors.line }}
        thumbColor={colors.surface}
      />
    </SettingRow>
  );

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar title={title} />

      <SectionHeader
        title="运行模式"
        action={busy === 'run-mode' ? <ActivityIndicator color={colors.blue} /> : null}
      />
      <Muted>当前为 {data.operationMode} 模式，这里选择流量接管方式。</Muted>
      <View style={styles.chips}>
        {runModes.map(([mode, label]) => (
          <Chip
            key={mode}
            label={label}
            selected={data.runMode === mode}
            onPress={() => {
              if (mode === data.runMode) return;
              execute({
                key: 'run-mode',
                confirm: {
                  title: `切换为${label}模式？`,
                  message: restartNote,
                  label: '切换',
                  danger: data.running,
                },
                run: () => repository!.setOpenClashRunMode(mode),
              });
            }}
          />
        ))}
      </View>

      <SectionHeader
        title="绕过指定区域 IP"
        action={busy === 'oversea' ? <ActivityIndicator color={colors.blue} /> : null}
      />
      <Muted>命中的 IP 不经过核心，直接由路由器转发。</Muted>
      <View style={styles.chips}>
        {chinaRoutes.map(([value, label]) => (
          <Chip
            key={value}
            label={label}
            selected={data.chinaRoute === value}
            onPress={() => {
              if (value !== data.chinaRoute) {
                change('oversea', value, `设为“${label}”？`, restartNote);
              }
            }}
          />
        ))}
      </View>

      <SectionHeader title="功能开关" />
      <Card style={styles.list}>
        {toggle(
          'meta_sniffer',
          '域名嗅探',
          '从 TLS、HTTP、QUIC 流量中识别域名',
          data.metaSniffer,
          reloadNote,
        )}
        <View style={styles.border} />
        {toggle(
          'respect_rules',
          'DNS 遵循规则',
          'DNS 查询按代理规则选择出口',
          data.respectRules,
          reloadNote,
        )}
        <View style={styles.border} />
        {toggle(
          'stream_unlock',
          '流媒体自动选择',
          '定时为 Netflix、Disney+、HBO Max 策略组选择可解锁节点',
          data.streamUnlock,
          '路由器会按设定间隔自动切换匹配策略组的节点。',
        )}
      </Card>

      <SectionHeader
        title="核心日志级别"
        action={busy === 'log-level' ? <ActivityIndicator color={colors.blue} /> : null}
      />
      {data.logLevel ? (
        <>
          <View style={styles.chips}>
            {openClashLogLevels.map((level) => (
              <Chip
                key={level}
                label={logLevels[level]}
                selected={data.logLevel === level}
                onPress={() => {
                  if (level === data.logLevel) return;
                  execute({
                    key: 'log-level',
                    run: () => repository!.setOpenClashLogLevel(level),
                  });
                }}
              />
            ))}
          </View>
          <Muted>立即生效，核心重启后恢复为配置中的级别。</Muted>
        </>
      ) : (
        <Card><Muted>核心未运行或控制器不可访问，无法读取日志级别。</Muted></Card>
      )}

      {data.running ? (
        <>
          <SectionHeader title="维护" />
          <Muted>代理规则失效但核心正常运行时，可重新写入 OpenClash 的防火墙规则。</Muted>
          <PrimaryButton
            label="重载防火墙规则"
            loading={busy === 'firewall'}
            disabled={busy != null}
            onPress={() =>
              execute({
                key: 'firewall',
                confirm: {
                  title: '重载防火墙规则？',
                  message: '代理流量会短暂中断，核心不会重启。',
                  label: '重载',
                },
                run: async () => {
                  await repository!.reloadOpenClashFirewall();
                  return '重载命令已提交，路由器会在后台执行，结果可在插件日志中查看。';
                },
              })
            }
          />
        </>
      ) : null}
    </Screen>
  );
}

function SettingRow({
  title: name,
  detail,
  loading,
  children,
}: {
  title: string;
  detail: string;
  loading: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <AppText style={styles.name}>{name}</AppText>
        <Muted>{detail}</Muted>
      </View>
      {loading ? <ActivityIndicator color={colors.blue} /> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { paddingVertical: 0 },
  row: {
    minHeight: 66,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  border: { height: 1, backgroundColor: colors.line },
  copy: { flex: 1, gap: 2 },
  name: { fontWeight: '700' },
});
