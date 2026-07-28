import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Eye, EyeOff, LockKeyhole, Radio } from 'lucide-react-native';

import { Chip, PrimaryButton } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { WifiNetworkDraft } from '@/types/router';

const securityOptions: [WifiNetworkDraft['encryption'], string][] = [
  ['sae-mixed', 'WPA2/WPA3'],
  ['psk2', 'WPA2'],
  ['sae', 'WPA3'],
  ['none', '不加密'],
];

export default function WifiEditScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { repository } = useRouterSession();
  const state = useAsyncData(async () => {
    const dashboard = await repository!.getDashboard();
    const network = dashboard.wifi.find((item) => item.id === id);
    if (!network) throw new Error('当前无线网络已不存在');
    const draft = await repository!.getWifiNetworkDraft(network);
    return { network, draft };
  }, `${repository?.mode}:${id}`);
  const [draft, setDraft] = useState<WifiNetworkDraft | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state.data?.draft) return;
    const task = setTimeout(() => setDraft(state.data?.draft ?? null), 0);
    return () => clearTimeout(task);
  }, [state.data]);

  if (state.loading && !state.data) {
    return <Screen><TopBar title="编辑 Wi-Fi" /><LoadingState /></Screen>;
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="编辑 Wi-Fi" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  if (!draft || !state.data) return null;
  const current = state.data;

  const save = async () => {
    setSaving(true);
    try {
      await repository!.updateWifiNetwork(current.network, draft);
      Alert.alert(
        'Wi-Fi 设置已保存',
        '无线网络正在重载。如果连接中断，请使用新名称或密码重新连接。',
        [{ text: '完成', onPress: () => router.back() }],
      );
    } catch (reason) {
      Alert.alert(
        '保存失败',
        reason instanceof Error ? reason.message : '无法保存无线网络设置',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <TopBar title="编辑 Wi-Fi" />

      <Card style={styles.summary}>
        <View style={styles.summaryIcon}>
          <Radio size={24} color={colors.blueDark} />
        </View>
        <View style={styles.summaryCopy}>
          <AppText kind="headline">{current.network.band}</AppText>
          <Muted>
            {current.network.radio}
            {current.network.channel
              ? ` · 信道 ${current.network.channel}`
              : ''}
          </Muted>
        </View>
      </Card>

      <View style={styles.field}>
        <AppText kind="caption" style={styles.label}>Wi-Fi 名称（SSID）</AppText>
        <TextInput
          value={draft.ssid}
          onChangeText={(ssid) => setDraft((value) => value && { ...value, ssid })}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <AppText kind="caption" style={styles.label}>加密方式</AppText>
        <View style={styles.chips}>
          {securityOptions.map(([value, label]) => (
            <Chip
              key={value}
              label={label}
              selected={draft.encryption === value}
              onPress={() =>
                setDraft((current) => current && { ...current, encryption: value })
              }
            />
          ))}
        </View>
      </View>

      {draft.encryption !== 'none' ? (
        <View style={styles.field}>
          <AppText kind="caption" style={styles.label}>Wi-Fi 密码</AppText>
          <View style={styles.passwordRow}>
            <LockKeyhole size={18} color={colors.muted} />
            <TextInput
              value={draft.password}
              onChangeText={(password) =>
                setDraft((value) => value && { ...value, password })
              }
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.passwordInput}
            />
            <Pressable
              accessibilityLabel={showPassword ? '隐藏密码' : '显示密码'}
              onPress={() => setShowPassword((value) => !value)}>
              {showPassword ? (
                <EyeOff size={19} color={colors.ink2} />
              ) : (
                <Eye size={19} color={colors.ink2} />
              )}
            </Pressable>
          </View>
        </View>
      ) : null}

      <Card style={styles.option}>
        <View style={styles.optionCopy}>
          <AppText style={styles.optionTitle}>隐藏网络名称</AppText>
          <Muted>启用后，新设备需要手动输入 SSID</Muted>
        </View>
        <Switch
          value={draft.hidden}
          onValueChange={(hidden) =>
            setDraft((value) => value && { ...value, hidden })
          }
          trackColor={{ false: colors.line, true: colors.green }}
        />
      </Card>

      <Card style={styles.warning}>
        <AppText kind="caption" style={styles.warningText}>
          保存会提交 wireless UCI 配置并重载无线网络。使用此 Wi-Fi
          连接的手机会暂时离线，这是路由器应用设置时的正常行为。
        </AppText>
      </Card>

      <PrimaryButton
        label="保存并重载 Wi-Fi"
        onPress={save}
        loading={saving}
        disabled={!draft.ssid.trim()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summaryIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCopy: { flex: 1, gap: 4 },
  field: { gap: 8 },
  label: { color: colors.ink2, fontWeight: '700' },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: 13,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  passwordRow: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  passwordInput: { flex: 1, color: colors.ink },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionCopy: { flex: 1, gap: 4 },
  optionTitle: { fontWeight: '700' },
  warning: { borderWidth: 0, backgroundColor: colors.amberSoft },
  warningText: { color: '#8C5C1C', lineHeight: 19 },
});
