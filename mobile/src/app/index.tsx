import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowRight,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  Router,
} from 'lucide-react-native';

import { PrimaryButton } from '@/components/buttons';
import { Screen } from '@/components/layout';
import { AppText } from '@/components/text';
import { normalizeRouterUrl } from '@/lib/url';
import { useRouterSession } from '@/state/router-session';
import { colors, radii, space, type } from '@/theme/tokens';

export default function ConnectionScreen() {
  const router = useRouter();
  const { add } = useLocalSearchParams<{ add?: string }>();
  const {
    connect,
    enterDemo,
    initializing,
    savedProfile,
    savedProfiles,
  } = useRouterSession();
  const [address, setAddress] = useState('192.168.1.1');
  const [username, setUsername] = useState('root');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [manual, setManual] = useState(add === '1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 连接成功会把当前路由器排到列表首位。若与页面跳转同时发生，Android 会因
  // 重复挂载视图而崩溃，因此连接期间固定显示点击前的列表。
  const [frozenProfiles, setFrozenProfiles] =
    useState<typeof savedProfiles | null>(null);
  const visibleProfiles = frozenProfiles ?? savedProfiles;

  useEffect(() => {
    if (!savedProfile || add === '1' || frozenProfiles) {
      return;
    }
    const task = setTimeout(() => {
      setAddress(savedProfile.baseUrl);
      setUsername(savedProfile.username);
      setPassword(savedProfile.password);
      setRemember(savedProfile.remember);
      setManual(true);
    }, 0);
    return () => clearTimeout(task);
  }, [add, frozenProfiles, savedProfile]);

  const handleConnect = async () => {
    setLoading(true);
    setFrozenProfiles(savedProfiles);
    setError(null);
    try {
      const baseUrl = normalizeRouterUrl(address);
      await connect({ baseUrl, username: username.trim(), password, remember });
      setLoading(false);
      router.replace('/(tabs)/overview');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '连接失败');
      setFrozenProfiles(null);
      setLoading(false);
    }
  };

  const handleDemo = () => {
    enterDemo();
    router.replace('/(tabs)/overview');
  };

  const connectSaved = async (profile: (typeof savedProfiles)[number]) => {
    if (frozenProfiles) return;
    setFrozenProfiles(savedProfiles);
    setError(null);
    try {
      await connect(profile);
      router.replace('/(tabs)/overview');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '连接失败');
      setFrozenProfiles(null);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen contentStyle={styles.content}>
        <View style={styles.brandRow}>
          <View style={styles.brand}>
            <View style={styles.brandMark}>
              <Router size={19} color={colors.surface} />
            </View>
            <AppText kind="headline">WrtPilot</AppText>
          </View>
          <View style={styles.help}>
            <HelpCircle size={18} color={colors.ink2} />
          </View>
        </View>

        <View style={styles.heading}>
          <AppText kind="eyebrow">LOCAL ROUTER / 01</AppText>
          <AppText kind="title" style={styles.title}>
            接管你的 OpenWrt
          </AppText>
          <AppText style={styles.description}>
            使用路由器账号直接连接。凭据只保存在本机安全存储中，管理请求发生在你的局域网内。
          </AppText>
        </View>

        {add !== '1' && visibleProfiles.length ? (
          <View style={styles.savedSection}>
            <AppText kind="caption" style={styles.savedTitle}>已保存的路由器</AppText>
            <View style={styles.savedList}>
              {visibleProfiles.map((profile) => (
                <Pressable
                  key={`${profile.baseUrl}:${profile.username}`}
                  disabled={loading}
                  onPress={() => connectSaved(profile)}
                  style={({ pressed }) => [
                    styles.savedRouter,
                    pressed && styles.savedPressed,
                  ]}>
                  <View style={styles.savedIcon}>
                    <Router size={19} color={colors.blueDark} />
                  </View>
                  <View style={styles.savedCopy}>
                    <AppText style={styles.savedName}>
                      {profile.name || profile.baseUrl.replace(/^https?:\/\//, '')}
                    </AppText>
                    <AppText kind="data" style={styles.savedMeta}>
                      {profile.username} · {profile.baseUrl}
                    </AppText>
                  </View>
                  <ChevronRight size={18} color={colors.muted} />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {!manual ? (
          <View style={styles.discovery}>
            <View style={styles.discoveryBadge}>
              <View style={styles.dot} />
              <AppText kind="caption" style={styles.discoveryBadgeText}>
                常用地址
              </AppText>
            </View>
            <Router size={54} color={colors.ink} />
            <AppText kind="headline">OpenWrt 路由器</AppText>
            <AppText kind="data" style={styles.muted}>
              192.168.1.1 · 本地连接
            </AppText>
          </View>
        ) : null}

        <View style={styles.form}>
          <View style={styles.field}>
            <AppText kind="caption" style={styles.label}>
              路由器地址
            </AppText>
            <TextInput
              value={address}
              onChangeText={setAddress}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="192.168.1.1"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <AppText kind="caption" style={styles.label}>
              用户名
            </AppText>
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="root"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <AppText kind="caption" style={styles.label}>
              密码
            </AppText>
            <View style={styles.passwordRow}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholder="路由器管理密码"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.passwordInput]}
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
          <View style={styles.rememberRow}>
            <View>
              <AppText kind="caption" style={styles.rememberTitle}>
                在此设备记住凭据
              </AppText>
              {Platform.OS === 'web' ? (
                <AppText kind="caption" style={styles.webNote}>
                  Web 端不会保存密码
                </AppText>
              ) : null}
            </View>
            <Switch
              value={remember}
              onValueChange={setRemember}
              trackColor={{ false: colors.line, true: colors.green }}
            />
          </View>
        </View>

        {error ? (
          <View style={styles.error}>
            <AppText kind="caption" style={styles.errorText}>
              {error}
            </AppText>
          </View>
        ) : null}

        <PrimaryButton
          label={initializing ? '读取本机配置…' : '安全连接'}
          onPress={handleConnect}
          loading={loading || initializing}
          disabled={!address.trim() || !username.trim()}
          icon={<ArrowRight size={20} color={colors.surface} />}
        />

        <View style={styles.bottomActions}>
          <Pressable onPress={() => setManual((value) => !value)}>
            <AppText kind="caption" style={styles.link}>
              {manual ? '使用默认地址' : '手动添加地址'}
            </AppText>
          </Pressable>
          <View style={styles.separator} />
          <Pressable onPress={handleDemo}>
            <AppText kind="caption" style={styles.link}>
              体验演示数据
            </AppText>
          </Pressable>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingTop: 6,
    paddingBottom: 28,
    gap: 24,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  help: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { gap: 8 },
  title: { fontSize: 30 },
  description: {
    color: colors.ink2,
    lineHeight: 22,
  },
  discovery: {
    minHeight: 176,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  savedSection: { gap: 8 },
  savedTitle: { color: colors.ink2, fontWeight: '700' },
  savedList: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  savedRouter: {
    minHeight: 64,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  savedPressed: { opacity: 0.62 },
  savedIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedCopy: { flex: 1, gap: 3 },
  savedName: { fontWeight: '700' },
  savedMeta: { color: colors.muted, fontSize: 9 },
  discoveryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.greenSoft,
  },
  discoveryBadgeText: { color: colors.green, fontWeight: '700' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.green },
  muted: { color: colors.ink2 },
  form: { gap: 14 },
  field: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    gap: 4,
  },
  label: { color: colors.muted },
  input: {
    minHeight: 30,
    padding: 0,
    color: colors.ink,
    fontFamily: type.body,
    fontSize: 15,
  },
  passwordRow: { flexDirection: 'row', alignItems: 'center' },
  passwordInput: { flex: 1 },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rememberTitle: { color: colors.ink2, fontWeight: '600' },
  webNote: { color: colors.amber, marginTop: 2 },
  error: {
    padding: space.md,
    borderRadius: radii.md,
    backgroundColor: colors.redSoft,
  },
  errorText: { color: colors.red },
  bottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  link: { color: colors.blueDark, fontWeight: '700' },
  separator: { width: 1, height: 12, backgroundColor: colors.line },
});
