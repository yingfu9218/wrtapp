import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import {
  CheckCircle2,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react-native';

import { PrimaryButton } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { WifiScanNetwork } from '@/types/router';

type WifiBand = WifiScanNetwork['band'];

function recommendation(
  band: WifiBand,
  networks: WifiScanNetwork[],
  currentChannel?: number,
  availableChannels: number[] = [],
): { channel?: number; scores: Map<number, number> } {
  const preferred =
    band === '2.4 GHz'
      ? [1, 6, 11]
      : band === '5 GHz'
        ? [36, 40, 44, 48, 149, 153, 157, 161]
        : availableChannels;
  const available = new Set(availableChannels);
  const channels = (
    available.size
      ? preferred.filter((channel) => available.has(channel))
      : preferred
  ).length
    ? available.size
      ? preferred.filter((channel) => available.has(channel))
      : preferred
    : Array.from(
        new Set([
          ...(currentChannel ? [currentChannel] : []),
          ...availableChannels,
          ...networks.map((item) => item.channel).filter(Boolean),
        ]),
      );
  const scores = new Map<number, number>();
  channels.forEach((candidate) => {
    const score = networks.reduce((sum, network) => {
      const strength =
        network.qualityPercent ??
        Math.max(0, Math.min(100, 2 * ((network.signalDbm ?? -100) + 100)));
      if (band === '2.4 GHz') {
        const distance = Math.abs(network.channel - candidate);
        return sum + strength * Math.max(0, (5 - distance) / 5);
      }
      return sum + (network.channel === candidate ? strength : 0);
    }, 0);
    scores.set(candidate, Math.round(score));
  });
  const channel = [...scores.entries()].sort(
    ([channelA, scoreA], [channelB, scoreB]) =>
      scoreA - scoreB ||
      (channelA === currentChannel ? -1 : channelB === currentChannel ? 1 : 0),
  )[0]?.[0];
  return { channel, scores };
}

function bandSort(a: WifiBand, b: WifiBand): number {
  return ['2.4 GHz', '5 GHz', '6 GHz'].indexOf(a) -
    ['2.4 GHz', '5 GHz', '6 GHz'].indexOf(b);
}

export default function WifiScanScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.scanWifiEnvironment(), repository);
  const [selectedBand, setSelectedBand] = useState<WifiBand>('2.4 GHz');
  const [applying, setApplying] = useState(false);

  const availableBands = useMemo(
    () =>
      Array.from(
        new Set((state.data?.radios ?? []).map((radio) => radio.band)),
      ).sort(bandSort),
    [state.data?.radios],
  );
  const activeBand = availableBands.includes(selectedBand)
    ? selectedBand
    : availableBands[0] ?? selectedBand;
  const networks = useMemo(
    () =>
      (state.data?.networks ?? []).filter(
        (network) => network.band === activeBand,
      ),
    [activeBand, state.data?.networks],
  );
  const radio = state.data?.radios.find((item) => item.band === activeBand);
  const analysis = useMemo(
    () =>
      recommendation(
        activeBand,
        networks,
        radio?.currentChannel,
        radio?.availableChannels,
      ),
    [activeBand, networks, radio?.availableChannels, radio?.currentChannel],
  );
  const chartChannels = useMemo(() => {
    if (activeBand === '2.4 GHz') return Array.from({ length: 11 }, (_, i) => i + 1);
    return [...analysis.scores.keys()].sort((a, b) => a - b);
  }, [activeBand, analysis.scores]);
  const chartScores = useMemo(() => {
    if (activeBand !== '2.4 GHz') return analysis.scores;
    const scores = new Map<number, number>();
    chartChannels.forEach((channel) => {
      scores.set(
        channel,
        Math.round(
          networks.reduce((sum, network) => {
            const strength = network.qualityPercent ?? 40;
            const distance = Math.abs(network.channel - channel);
            return sum + strength * Math.max(0, (5 - distance) / 5);
          }, 0),
        ),
      );
    });
    return scores;
  }, [activeBand, analysis.scores, chartChannels, networks]);
  const maxScore = Math.max(1, ...chartScores.values());

  if (state.loading && !state.data) {
    return (
      <Screen>
        <TopBar title="环境扫描" />
        <LoadingState label="正在扫描周边无线网络，可能需要十几秒…" />
      </Screen>
    );
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="环境扫描" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }

  const applyRecommendation = async () => {
    if (!radio || !analysis.channel) return;
    const execute = async () => {
      setApplying(true);
      try {
        await repository!.applyWifiChannel(radio.radio, analysis.channel!);
        state.setData((current) =>
          current
            ? {
                ...current,
                radios: current.radios.map((item) =>
                  item.radio === radio.radio
                    ? { ...item, currentChannel: analysis.channel }
                    : item,
                ),
              }
            : current,
        );
        Alert.alert(
          '信道已应用',
          `${radio.radio} 已切换到信道 ${analysis.channel}，无线网络正在重载。`,
        );
      } catch (reason) {
        Alert.alert(
          '应用失败',
          reason instanceof Error ? reason.message : '无法修改无线信道',
        );
      } finally {
        setApplying(false);
      }
    };
    Alert.alert(
      `切换到信道 ${analysis.channel}？`,
      '无线网络会立即重载，已连接设备会短暂断线。',
      [
        { text: '取消', style: 'cancel' },
        { text: '确认应用', onPress: execute },
      ],
    );
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <TopBar
        title="环境扫描"
        right={
          <Pressable
            accessibilityLabel="重新扫描"
            disabled={state.refreshing}
            onPress={state.reload}>
            <RefreshCcw
              size={20}
              color={colors.ink}
              opacity={state.refreshing ? 0.4 : 1}
            />
          </Pressable>
        }
      />

      <View style={styles.heading}>
        <AppText kind="title">周边无线环境</AppText>
        <Muted>
          发现 {state.data?.networks.length ?? 0} 个相邻网络 · 数据来自 iwinfo.scan
        </Muted>
      </View>

      <View style={styles.bandTabs}>
        {availableBands.map((band) => {
          const selected = band === activeBand;
          const count = state.data?.networks.filter(
            (network) => network.band === band,
          ).length;
          return (
            <Pressable
              key={band}
              onPress={() => setSelectedBand(band)}
              style={[styles.bandTab, selected && styles.bandTabSelected]}>
              <AppText
                kind="data"
                style={[styles.bandName, selected && styles.bandNameSelected]}>
                {band}
              </AppText>
              <Muted>{count} 个网络</Muted>
            </Pressable>
          );
        })}
      </View>

      {analysis.channel && radio ? (
        <View style={styles.recommendation}>
          <View style={styles.recommendationIcon}>
            <Sparkles size={24} color={colors.green} />
          </View>
          <View style={styles.recommendationCopy}>
            <AppText kind="headline">推荐信道 {analysis.channel}</AppText>
            <AppText kind="caption" style={styles.recommendationMeta}>
              当前信道 {radio.currentChannel ?? '自动'} · 按周边信号强度和重叠计算
            </AppText>
          </View>
          {radio.currentChannel === analysis.channel ? (
            <CheckCircle2 size={24} color={colors.green} />
          ) : null}
        </View>
      ) : null}

      <View style={styles.chartHeader}>
        <AppText kind="headline">信道占用</AppText>
        <Muted>越低越好</Muted>
      </View>
      <View style={styles.chart}>
        {chartChannels.map((channel) => {
          const score = chartScores.get(channel) ?? 0;
          const recommended = channel === analysis.channel;
          return (
            <View key={channel} style={styles.chartColumn}>
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(8, Math.round((score / maxScore) * 112)),
                    backgroundColor: recommended ? colors.green : '#3694CF66',
                  },
                ]}
              />
              <AppText
                kind="data"
                style={[styles.channelLabel, recommended && styles.channelRecommended]}>
                {channel}
              </AppText>
            </View>
          );
        })}
      </View>

      {radio?.currentChannel !== analysis.channel && analysis.channel ? (
        <PrimaryButton
          label={`应用推荐信道 ${analysis.channel}`}
          onPress={applyRecommendation}
          loading={applying}
        />
      ) : null}

      <AppText kind="headline">附近网络</AppText>
      <Card style={styles.networkList}>
        {networks.map((network, index) => (
          <View
            key={`${network.radio}-${network.id}`}
            style={[
              styles.networkRow,
              index === networks.length - 1 && styles.lastRow,
            ]}>
            <Wifi
              size={20}
              color={
                (network.signalDbm ?? -100) >= -60
                  ? colors.blueDark
                  : colors.muted
              }
            />
            <View style={styles.networkCopy}>
              <AppText style={styles.networkName}>{network.ssid}</AppText>
              <View style={styles.security}>
                <ShieldCheck size={12} color={colors.muted} />
                <Muted>{network.encryption}</Muted>
              </View>
            </View>
            <AppText kind="data" style={styles.networkMeta}>
              CH {network.channel || '—'}
            </AppText>
            <AppText kind="data" style={styles.networkMeta}>
              {network.signalDbm == null ? '—' : `${network.signalDbm} dBm`}
            </AppText>
          </View>
        ))}
        {!networks.length ? (
          <View style={styles.empty}>
            <Muted>当前频段未发现相邻网络</Muted>
          </View>
        ) : null}
      </Card>

      <Muted>
        扫描会短暂占用无线射频。推荐算法仅依据扫描到的信号和信道重叠情况，不会自动修改路由器；点击应用后才提交 UCI 并重载无线网络。
      </Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  bandTabs: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    padding: 4,
    flexDirection: 'row',
    gap: 4,
  },
  bandTab: {
    flex: 1,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  bandTabSelected: { backgroundColor: colors.surface },
  bandName: { color: colors.ink2, fontWeight: '700' },
  bandNameSelected: { color: colors.blueDark },
  recommendation: {
    borderRadius: 15,
    backgroundColor: colors.greenSoft,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  recommendationIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendationCopy: { flex: 1, gap: 4 },
  recommendationMeta: { color: colors.green },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chart: {
    height: 190,
    borderRadius: 15,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 22,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
  },
  chartColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  bar: { width: '100%', maxWidth: 22, borderRadius: 3 },
  channelLabel: { color: colors.muted, fontSize: 9 },
  channelRecommended: { color: colors.green, fontWeight: '700' },
  networkList: { paddingVertical: 0 },
  networkRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lastRow: { borderBottomWidth: 0 },
  networkCopy: { flex: 1, gap: 3 },
  networkName: { fontWeight: '700' },
  security: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  networkMeta: { width: 58, color: colors.ink2, fontSize: 10, textAlign: 'right' },
  empty: { paddingVertical: 28, alignItems: 'center' },
});
