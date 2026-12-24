import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ExternalLink,
  Network,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from 'lucide-react-native';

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
  UpnpPortMapping,
  UpnpSettings,
} from '@/types/router';

function expiryLabel(seconds?: number) {
  if (!seconds || seconds <= 0) return '无到期信息';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = Math.floor(seconds % 60);
  if (hours) return `${hours} 小时 ${minutes} 分`;
  if (minutes) return `${minutes} 分 ${remaining} 秒`;
  return `${remaining} 秒`;
}

export default function UpnpScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getUpnp(), repository);
  const [draft, setDraft] = useState<Partial<UpnpSettings>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const setData = state.setData;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const poll = async () => {
        try {
          const next = await repository!.getUpnp();
          if (active) setData(next);
        } catch {
          // 映射轮询失败时保留最后一次有效数据。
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
    return <Screen><TopBar title="UPnP" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="UPnP" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  if (!data.installed) {
    return (
      <Screen>
        <TopBar title="UPnP" />
        <Card><AppText>当前固件未安装 luci-app-upnp/miniupnpd。</AppText></Card>
      </Screen>
    );
  }

  const settings = { ...data.settings, ...draft };
  const dirty = Object.keys(draft).some(
    (key) =>
      draft[key as keyof UpnpSettings] !==
      data.settings[key as keyof UpnpSettings],
  );

  const update = <K extends keyof UpnpSettings>(
    key: K,
    value: UpnpSettings[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));

  const save = async () => {
    const execute = async () => {
      setSaving(true);
      try {
        await repository!.saveUpnpSettings(settings);
        await state.reload();
        setDraft({});
        Alert.alert(
          '已保存',
          settings.enabled
            ? 'UPnP 服务已按新设置重新加载。'
            : 'UPnP 服务已停止，现有映射将失效。',
        );
      } catch (reason) {
        Alert.alert(
          '保存失败',
          reason instanceof Error ? reason.message : '无法保存 UPnP 设置',
        );
      } finally {
        setSaving(false);
      }
    };

    await execute();
  };

  const removeMapping = (mapping: UpnpPortMapping) => {
    Alert.alert(
      '删除端口映射？',
      `${mapping.clientName || mapping.clientAddress} 的 ${mapping.protocol} ${mapping.externalPort} 映射会立即中断；客户端可能稍后重新申请。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            setDeleting(mapping.token);
            try {
              await repository!.deleteUpnpMapping(mapping);
              await state.reload();
            } catch (reason) {
              Alert.alert(
                '删除失败',
                reason instanceof Error ? reason.message : '无法删除端口映射',
              );
            } finally {
              setDeleting(null);
            }
          },
        },
      ],
    );
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar
        title="UPnP"
        right={
          <Pressable
            accessibilityLabel="保存 UPnP 设置"
            disabled={!dirty || saving}
            onPress={save}>
            <AppText
              kind="caption"
              style={[
                styles.saveText,
                (!dirty || saving) && styles.saveDisabled,
              ]}>
              {saving ? '保存中' : '保存'}
            </AppText>
          </Pressable>
        }
      />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Network size={25} color={colors.amber} />
        </View>
        <View style={styles.heroCopy}>
          <AppText kind="headline">
            {data.running ? '服务运行中' : settings.enabled ? '等待服务启动' : '服务已停止'}
          </AppText>
          <AppText kind="caption" style={styles.heroNote}>
            当前 {data.mappings.length} 条活动端口映射
          </AppText>
        </View>
        <Switch
          value={settings.enabled}
          onValueChange={(value) => update('enabled', value)}
          trackColor={{ false: colors.line, true: colors.amber }}
        />
      </View>

      <SectionHeader
        title="活动端口映射"
        action={<Muted>每 5 秒刷新</Muted>}
      />
      {data.mappings.length ? (
        <View style={styles.mappingList}>
          {data.mappings.map((mapping) => (
            <MappingCard
              key={`${mapping.token}-${mapping.protocol}-${mapping.externalPort}`}
              mapping={mapping}
              deleting={deleting === mapping.token}
              onDelete={() => removeMapping(mapping)}
            />
          ))}
        </View>
      ) : (
        <Card style={styles.empty}>
          <Network size={22} color={colors.muted} />
          <View style={styles.emptyCopy}>
            <AppText style={styles.settingTitle}>暂无活动映射</AppText>
            <Muted>客户端成功申请端口后会自动出现在这里。</Muted>
          </View>
        </Card>
      )}

      <SectionHeader title="协议与安全设置" />
      <Card style={styles.settingsCard}>
        <ToggleRow
          title="UPnP IGD"
          detail="允许局域网客户端使用 UPnP 创建端口映射"
          value={settings.enableUpnp}
          onValueChange={(value) => update('enableUpnp', value)}
        />
        <View style={styles.divider} />
        <ToggleRow
          title="PCP / NAT-PMP"
          detail="允许兼容客户端使用 PCP 或 NAT-PMP"
          value={settings.enableNatPmp}
          onValueChange={(value) => update('enableNatPmp', value)}
        />
        <View style={styles.divider} />
        <ToggleRow
          icon={<ShieldCheck size={20} color={colors.green} />}
          title="安全模式"
          detail="只允许请求方为自己的 IP 地址创建映射"
          value={settings.secureMode}
          onValueChange={(value) => update('secureMode', value)}
        />
        <View style={styles.divider} />
      </Card>

      {!settings.secureMode ? (
        <Card style={styles.warningCard}>
          <TriangleAlert size={20} color={colors.amber} />
          <AppText kind="caption" style={styles.warningText}>
            安全模式关闭后，客户端可能为其他内网地址创建映射，建议仅在明确需要时关闭。
          </AppText>
        </Card>
      ) : null}

      <Card style={styles.compatCard}>
        <Muted>
          当前固件的 miniupnpd-iptables 启动脚本未读取“强制转发”字段，且“详细日志”字段存在变量不一致，因此 App 不提供无效开关。
        </Muted>
      </Card>

      <Pressable
        onPress={() =>
          router.push({
            pathname: '/luci',
            params: {
              title: 'UPnP 访问控制',
              path: '/cgi-bin/luci/admin/services/upnp',
            },
          })
        }
        style={({ pressed }) => [styles.aclLink, pressed && styles.pressed]}>
        <View style={styles.aclCopy}>
          <AppText style={styles.settingTitle}>服务访问控制列表</AppText>
          <Muted>{data.aclRuleCount} 条规则 · 在 LuCI 中安全编辑</Muted>
        </View>
        <ExternalLink size={18} color={colors.blueDark} />
      </Pressable>
    </Screen>
  );
}

function MappingCard({
  mapping,
  deleting,
  onDelete,
}: {
  mapping: UpnpPortMapping;
  deleting: boolean;
  onDelete: () => void;
}) {
  return (
    <Card style={styles.mappingCard}>
      <View style={styles.mappingHeader}>
        <View style={styles.protocolBadge}>
          <AppText kind="caption" style={styles.protocolText}>
            {mapping.protocol || '—'}
          </AppText>
        </View>
        <View style={styles.mappingCopy}>
          <AppText style={styles.settingTitle}>
            {mapping.clientName || mapping.clientAddress}
          </AppText>
          <Muted>{mapping.description || '客户端动态映射'}</Muted>
        </View>
        <Pressable
          accessibilityLabel="删除端口映射"
          disabled={deleting}
          onPress={onDelete}
          style={({ pressed }) => [
            styles.deleteButton,
            pressed && styles.pressed,
            deleting && styles.saveDisabled,
          ]}>
          <Trash2 size={18} color={colors.red} />
        </Pressable>
      </View>
      <View style={styles.portLine}>
        <View style={styles.portBlock}>
          <Muted>外部端口</Muted>
          <AppText kind="data" style={styles.portValue}>
            {mapping.externalPort || '—'}
          </AppText>
        </View>
        <AppText style={styles.arrow}>→</AppText>
        <View style={[styles.portBlock, styles.internalBlock]}>
          <Muted>内部地址 / 端口</Muted>
          <AppText kind="data" style={styles.portValue}>
            {mapping.clientAddress}:{mapping.clientPort}
          </AppText>
        </View>
      </View>
      <AppText kind="caption" style={styles.expiry}>
        到期：{expiryLabel(mapping.expiresSeconds)}
      </AppText>
    </Card>
  );
}

function ToggleRow({
  icon,
  title,
  detail,
  value,
  onValueChange,
}: {
  icon?: React.ReactNode;
  title: string;
  detail: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      {icon ? <View style={styles.toggleIcon}>{icon}</View> : null}
      <View style={styles.toggleCopy}>
        <AppText style={styles.settingTitle}>{title}</AppText>
        <Muted>{detail}</Muted>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.line, true: colors.green }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  saveText: { color: colors.blueDark, fontWeight: '700' },
  saveDisabled: { opacity: 0.4 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radii.lg,
    padding: 15,
    backgroundColor: colors.amberSoft,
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
  mappingList: { gap: 10 },
  mappingCard: { gap: 11 },
  mappingHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  protocolBadge: {
    minWidth: 42,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
  },
  protocolText: { color: colors.blueDark, fontWeight: '700' },
  mappingCopy: { flex: 1, gap: 2 },
  settingTitle: { fontWeight: '700' },
  deleteButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  portBlock: {
    minWidth: 85,
    gap: 3,
    padding: 10,
    borderRadius: 11,
    backgroundColor: colors.surfaceSoft,
  },
  internalBlock: { flex: 1 },
  portValue: { color: colors.ink, fontWeight: '700' },
  arrow: { color: colors.muted },
  expiry: { color: colors.muted },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  emptyCopy: { flex: 1, gap: 3 },
  settingsCard: { gap: 12 },
  divider: { height: 1, backgroundColor: colors.line },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggleIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSoft,
  },
  toggleCopy: { flex: 1, gap: 2 },
  warningCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.amberSoft,
    borderColor: colors.amberSoft,
  },
  warningText: { flex: 1, color: colors.ink2 },
  compatCard: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.surfaceSoft,
  },
  aclLink: {
    minHeight: 66,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  aclCopy: { flex: 1, gap: 3 },
  pressed: { opacity: 0.65 },
});
