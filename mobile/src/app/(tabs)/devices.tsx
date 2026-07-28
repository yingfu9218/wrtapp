import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Cable,
  CircleDot,
  Search,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react-native';

import { Chip } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii, space } from '@/theme/tokens';
import type { RouterDevice } from '@/types/router';

type Filter = 'all' | 'wireless' | 'wired' | 'managed';

export default function DevicesScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getDashboard(), repository);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return (state.data?.devices ?? []).filter((device) => {
      if (filter === 'managed' && !device.managed) return false;
      if (
        filter !== 'all' &&
        filter !== 'managed' &&
        device.connection !== filter
      ) {
        return false;
      }
      return (
        !keyword ||
        [device.name, device.mac, device.ipv4, device.ipv6]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(keyword))
      );
    });
  }, [filter, query, state.data]);

  if (state.loading && !state.data) return <Screen><LoadingState /></Screen>;
  if (state.error && !state.data) {
    return <Screen><ErrorState message={state.error} onRetry={state.reload} /></Screen>;
  }

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={styles.heading}>
        <AppText kind="title">连接设备</AppText>
        <Muted>{state.data?.devices.length ?? 0} 台设备由当前租约与主机提示识别</Muted>
      </View>

      <View style={styles.search}>
        <Search size={19} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索名称、IP 或 MAC"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          style={styles.searchInput}
        />
      </View>

      <View style={styles.filters}>
        {[
          ['all', '全部'],
          ['wireless', '无线'],
          ['wired', '有线'],
          ['managed', '受管控'],
        ].map(([value, label]) => (
          <Chip
            key={value}
            label={label}
            selected={filter === value}
            onPress={() => setFilter(value as Filter)}
          />
        ))}
      </View>

      <View>
        {filtered.map((device) => (
          <DeviceRow
            key={device.id}
            device={device}
            onPress={() =>
              router.push({
                pathname: '/device',
                params: { id: device.id },
              })
            }
          />
        ))}
        {!filtered.length ? (
          <Card style={styles.empty}>
            <CircleDot size={24} color={colors.muted} />
            <AppText kind="caption" style={styles.emptyText}>
              没有符合条件的设备
            </AppText>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

function DeviceRow({
  device,
  onPress,
}: {
  device: RouterDevice;
  onPress: () => void;
}) {
  const ConnectionIcon =
    device.connection === 'wired'
      ? Cable
      : device.connection === 'wireless'
        ? Wifi
        : CircleDot;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`查看设备 ${device.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.deviceRow, pressed && styles.pressed]}>
      <View style={styles.deviceIcon}>
        <Smartphone size={21} color={colors.blueDark} />
      </View>
      <View style={styles.deviceCopy}>
        <View style={styles.deviceTitleLine}>
          <AppText style={styles.deviceName}>{device.name}</AppText>
          {device.managed ? <ShieldCheck size={15} color={colors.green} /> : null}
        </View>
        <AppText kind="data" style={styles.deviceAddress}>
          {device.ipv4 || device.ipv6 || '无 IP'} · {device.mac}
        </AppText>
      </View>
      <View style={styles.connection}>
        {device.signalDbm != null ? (
          <AppText kind="data" style={styles.signal}>{device.signalDbm} dBm</AppText>
        ) : null}
        <ConnectionIcon size={18} color={colors.muted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 3 },
  search: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  searchInput: {
    flex: 1,
    color: colors.ink,
    fontSize: 13,
  },
  filters: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  deviceRow: {
    minHeight: 75,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  deviceIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceCopy: { flex: 1, gap: 5 },
  connection: { alignItems: 'flex-end', gap: 5 },
  signal: { color: colors.muted, fontSize: 9 },
  deviceTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  deviceName: { fontWeight: '700' },
  deviceAddress: { color: colors.muted, fontSize: 10 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: 28 },
  emptyText: { color: colors.muted },
  pressed: { opacity: 0.62 },
});
