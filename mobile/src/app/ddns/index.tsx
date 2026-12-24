import { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  CloudCog,
  ExternalLink,
  Globe2,
  Plus,
  RefreshCcw,
  ServerCog,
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
import type { DdnsIntervalUnit, DdnsService } from '@/types/router';

const unitLabels: Record<DdnsIntervalUnit, string> = {
  seconds: '秒',
  minutes: '分钟',
  hours: '小时',
  days: '天',
};

function intervalLabel(value: number, unit: DdnsIntervalUnit) {
  return `${Number.isFinite(value) ? value : '—'} ${unitLabels[unit]}`;
}

export default function DdnsScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getDdns(), repository);
  const [tab, setTab] = useState<'scripts' | 'go'>('scripts');
  const [busy, setBusy] = useState<string | null>(null);
  const [logService, setLogService] = useState<string | null>(null);
  const [logText, setLogText] = useState('');
  const setData = state.setData;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const poll = async () => {
        try {
          const next = await repository!.getDdns();
          if (active) setData(next);
        } catch {
          // 后台轮询保留最后一次有效状态，手动刷新会显示错误。
        } finally {
          if (active) timer = setTimeout(poll, 5000);
        }
      };
      timer = setTimeout(poll, 5000);
      return () => {
        active = false;
        if (timer) clearTimeout(timer);
      };
    }, [repository, setData]),
  );

  if (state.loading && !state.data) {
    return <Screen><TopBar title="Dynamic DNS" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="Dynamic DNS" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  if (!data.installed) {
    return (
      <Screen>
        <TopBar title="Dynamic DNS" />
        <Card><AppText>当前固件未安装 DDNS Scripts 或 DDNS-Go。</AppText></Card>
      </Screen>
    );
  }

  const run = async (
    key: string,
    operation: () => Promise<void>,
    success?: string,
  ) => {
    setBusy(key);
    try {
      await operation();
      await state.reload();
      if (success) Alert.alert('操作成功', success);
    } catch (reason) {
      Alert.alert(
        '操作失败',
        reason instanceof Error ? reason.message : '无法完成 DDNS 操作',
      );
    } finally {
      setBusy(null);
    }
  };

  const synced = data.services.filter(
    (service) => service.enabled && Boolean(service.registeredIp),
  ).length;

  const openLuci = (path: string, title: string) =>
    router.push({ pathname: '/luci', params: { path, title } });

  const openDdnsGoWeb = async () => {
    const rpc = repository?.rpc;
    if (!rpc || !data.ddnsGo.webEnabled) return;
    const port = data.ddnsGo.listen.match(/:(\d+)$/)?.[1] ?? '9876';
    const url = new URL(rpc.baseUrl);
    url.port = port;
    url.pathname = '/';
    try {
      await Linking.openURL(url.toString());
    } catch {
      Alert.alert('无法打开', '请确认 DDNS-Go WebUI 已监听局域网地址。');
    }
  };

  const showLog = async (service: DdnsService) => {
    setBusy(`log-${service.section}`);
    try {
      const log = await repository!.getDdnsServiceLog(service.section);
      setLogService(service.domain);
      setLogText(log || '当前服务日志为空');
    } catch (reason) {
      Alert.alert(
        '日志读取失败',
        reason instanceof Error ? reason.message : '无法读取 DDNS 服务日志',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar
        title="Dynamic DNS"
        right={
          <Pressable
            accessibilityLabel="添加 DDNS 服务"
            onPress={() =>
              openLuci('/cgi-bin/luci/admin/services/ddns', '添加 DDNS 服务')
            }>
            <Plus size={21} color={colors.blueDark} />
          </Pressable>
        }
      />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <CloudCog size={26} color={colors.green} />
        </View>
        <View style={styles.heroCopy}>
          <AppText kind="headline">
            {synced} 个域名已有解析结果
          </AppText>
          <AppText kind="caption" style={styles.heroNote}>
            {data.daemonEnabled ? 'DDNS 自启动已启用' : 'DDNS 自启动已停用'}
            {data.version ? ` · ${data.version.trim()}` : ''}
          </AppText>
        </View>
        <Pressable
          accessibilityLabel="刷新 DDNS"
          disabled={state.refreshing}
          onPress={state.reload}
          style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}>
          <RefreshCcw size={19} color={colors.green} />
        </Pressable>
      </View>

      <View style={styles.tabs}>
        <Chip
          label="DDNS Scripts"
          selected={tab === 'scripts'}
          onPress={() => setTab('scripts')}
        />
        {data.ddnsGo.installed ? (
          <Chip
            label="DDNS-Go"
            selected={tab === 'go'}
            onPress={() => setTab('go')}
          />
        ) : null}
      </View>

      {tab === 'scripts' ? (
        <>
          <Card style={styles.settingCard}>
            <SettingToggle
              title="DDNS Scripts 服务"
              detail={
                data.daemonEnabled
                  ? '开机启动，并响应网络接口变化'
                  : '不会在开机或网络变化时自动更新'
              }
              value={data.daemonEnabled}
              disabled={busy === 'daemon'}
              onValueChange={(enabled) =>
                run('daemon', () => repository!.setDdnsDaemonEnabled(enabled))
              }
            />
          </Card>

          <SectionHeader
            title="域名服务"
            action={<Muted>{data.services.length} 项</Muted>}
          />
          {data.services.length ? (
            <View style={styles.serviceList}>
              {data.services.map((service) => (
                <DdnsServiceCard
                  key={service.section}
                  service={service}
                  disabled={Boolean(busy)}
                  onToggle={(enabled) =>
                    run(
                      `toggle-${service.section}`,
                      () =>
                        repository!.setDdnsServiceEnabled(
                          service.section,
                          enabled,
                        ),
                    )
                  }
                  onRefresh={() =>
                    run(
                      `refresh-${service.section}`,
                      () => repository!.refreshDdnsService(service.section),
                      `${service.domain} 已触发立即检查。`,
                    )
                  }
                  onLog={() => showLog(service)}
                />
              ))}
            </View>
          ) : (
            <Card style={styles.empty}>
              <Globe2 size={23} color={colors.muted} />
              <View style={styles.emptyCopy}>
                <AppText style={styles.serviceTitle}>还没有 DDNS 服务</AppText>
                <Muted>通过右上角“+”进入 LuCI，安全填写服务商账号或令牌。</Muted>
              </View>
            </Card>
          )}

          {logService ? (
            <Card style={styles.logCard}>
              <View style={styles.logHeader}>
                <View style={styles.logTitle}>
                  <AppText style={styles.serviceTitle}>{logService}</AppText>
                  <Muted>最近 80 行服务日志</Muted>
                </View>
                <Pressable
                  onPress={() => {
                    setLogService(null);
                    setLogText('');
                  }}>
                  <AppText kind="caption" style={styles.refreshText}>关闭</AppText>
                </Pressable>
              </View>
              <AppText kind="data" style={styles.logText}>{logText}</AppText>
            </Card>
          ) : null}

          <SectionHeader title="服务信息" />
          <Card style={styles.infoCard}>
            <InfoRow
              label="服务列表更新"
              value={data.servicesListUpdated || '暂无记录'}
            />
            <InfoRow label="状态刷新" value="前台每 5 秒自动刷新" />
            <InfoRow label="配置范围" value="检查/强制更新间隔按域名独立设置" />
          </Card>

          <PrimaryButton
            label="在 LuCI 中管理服务与密钥"
            onPress={() =>
              openLuci('/cgi-bin/luci/admin/services/ddns', 'Dynamic DNS')
            }
            icon={<ExternalLink size={18} color={colors.surface} />}
          />
        </>
      ) : (
        <>
          <Card style={styles.goCard}>
            <View style={styles.goHeader}>
              <View style={styles.goIcon}>
                <ServerCog size={23} color={colors.blueDark} />
              </View>
              <View style={styles.goCopy}>
                <AppText kind="headline">DDNS-Go</AppText>
                <Muted>
                  {data.ddnsGo.running ? '服务运行中' : '服务未运行'}
                </Muted>
              </View>
              <Switch
                value={data.ddnsGo.enabled}
                disabled={busy === 'ddns-go'}
                onValueChange={(enabled) =>
                  run('ddns-go', () => repository!.setDdnsGoEnabled(enabled))
                }
                trackColor={{ false: colors.line, true: colors.green }}
              />
            </View>
            <View style={styles.divider} />
            <InfoRow label="监听地址" value={data.ddnsGo.listen} />
            <InfoRow
              label="更新间隔"
              value={`${data.ddnsGo.updateIntervalSeconds} 秒`}
            />
            <InfoRow
              label="证书校验"
              value={data.ddnsGo.insecure ? '已跳过（不安全）' : '已启用'}
            />
          </Card>

          {data.ddnsGo.webEnabled ? (
            <PrimaryButton
              label="打开 DDNS-Go Web 管理"
              disabled={!data.ddnsGo.running}
              onPress={openDdnsGoWeb}
              icon={<ExternalLink size={18} color={colors.surface} />}
            />
          ) : (
            <Card style={styles.notice}>
              <Muted>DDNS-Go WebUI 已在路由器配置中禁用。</Muted>
            </Card>
          )}

          <Pressable
            onPress={() =>
              openLuci('/cgi-bin/luci/admin/services/ddns-go', 'DDNS-Go 设置')
            }
            style={({ pressed }) => [styles.luciLink, pressed && styles.pressed]}>
            <AppText kind="caption" style={styles.luciText}>
              在 LuCI 中设置监听地址、更新间隔与 WebUI
            </AppText>
            <ExternalLink size={16} color={colors.blueDark} />
          </Pressable>
        </>
      )}
    </Screen>
  );
}

function DdnsServiceCard({
  service,
  disabled,
  onToggle,
  onRefresh,
  onLog,
}: {
  service: DdnsService;
  disabled: boolean;
  onToggle: (enabled: boolean) => void;
  onRefresh: () => void;
  onLog: () => void;
}) {
  return (
    <Card style={styles.serviceCard}>
      <View style={styles.serviceHeader}>
        <View style={styles.domainIcon}>
          <Globe2 size={20} color={colors.blueDark} />
        </View>
        <View style={styles.serviceCopy}>
          <AppText style={styles.serviceTitle}>{service.domain}</AppText>
          <Muted>
            {service.provider} · {service.ipv6 ? 'IPv6' : 'IPv4'}
          </Muted>
        </View>
        <Switch
          value={service.enabled}
          disabled={disabled}
          onValueChange={onToggle}
          trackColor={{ false: colors.line, true: colors.green }}
        />
      </View>
      <View style={styles.serviceStatus}>
        <View
          style={[
            styles.statusDot,
            service.running ? styles.statusOn : styles.statusOff,
          ]}
        />
        <AppText
          kind="caption"
          style={service.running ? styles.statusTextOn : styles.statusTextOff}>
          {!service.enabled
            ? '已停用'
            : service.running
              ? '更新进程运行中'
              : '等待服务进程'}
        </AppText>
        <View style={styles.statusSpacer} />
        <Pressable disabled={disabled} onPress={onLog}>
          <AppText kind="caption" style={styles.logLink}>日志</AppText>
        </Pressable>
        <Pressable disabled={disabled || !service.enabled} onPress={onRefresh}>
          <AppText kind="caption" style={styles.refreshText}>立即检查</AppText>
        </Pressable>
      </View>
      <View style={styles.divider} />
      <InfoRow label="当前解析 IP" value={service.registeredIp || '暂无数据'} mono />
      <InfoRow label="上次更新" value={service.lastUpdate || '从未更新'} />
      <InfoRow label="下次检查" value={service.nextCheck || '未知'} />
      <InfoRow label="下次强制更新" value={service.nextUpdate || '未知'} />
      <InfoRow
        label="检查间隔"
        value={intervalLabel(service.checkInterval, service.checkUnit)}
      />
      <InfoRow
        label="强制更新"
        value={intervalLabel(service.forceInterval, service.forceUnit)}
      />
      <InfoRow
        label="IP 来源"
        value={`${service.ipSource}${service.network ? ` · ${service.network}` : ''}`}
      />
      <InfoRow label="安全连接" value={service.secure ? 'HTTPS' : '未启用'} />
    </Card>
  );
}

function SettingToggle({
  title,
  detail,
  value,
  disabled,
  onValueChange,
}: {
  title: string;
  detail: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingCopy}>
        <AppText style={styles.serviceTitle}>{title}</AppText>
        <Muted>{detail}</Muted>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.line, true: colors.green }}
      />
    </View>
  );
}

function InfoRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <Muted>{label}</Muted>
      <AppText
        kind={mono ? 'data' : 'caption'}
        style={styles.infoValue}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 15,
    borderRadius: radii.lg,
    backgroundColor: colors.greenSoft,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: { flex: 1, gap: 3 },
  heroNote: { color: colors.ink2 },
  refresh: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  tabs: { flexDirection: 'row', gap: 7 },
  settingCard: { paddingVertical: 12 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingCopy: { flex: 1, gap: 3 },
  serviceList: { gap: 11 },
  serviceCard: { gap: 10 },
  serviceHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  domainIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceCopy: { flex: 1, gap: 2 },
  serviceTitle: { fontWeight: '700' },
  serviceStatus: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusOn: { backgroundColor: colors.green },
  statusOff: { backgroundColor: colors.muted },
  statusTextOn: { color: colors.green, fontWeight: '700' },
  statusTextOff: { color: colors.muted, fontWeight: '700' },
  statusSpacer: { flex: 1 },
  refreshText: { color: colors.blueDark, fontWeight: '700' },
  logLink: { color: colors.ink2, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.line },
  infoCard: { gap: 10 },
  infoRow: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 14,
  },
  infoValue: { flex: 1, textAlign: 'right', color: colors.ink2 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  emptyCopy: { flex: 1, gap: 3 },
  goCard: { gap: 11 },
  goHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  goIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goCopy: { flex: 1, gap: 3 },
  notice: { backgroundColor: colors.surfaceSoft },
  logCard: { gap: 10, backgroundColor: colors.surfaceSoft },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  logTitle: { flex: 1, gap: 2 },
  logText: { color: colors.ink2, fontSize: 9 },
  luciLink: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  luciText: { flex: 1, color: colors.blueDark, fontWeight: '700' },
  pressed: { opacity: 0.65 },
});
