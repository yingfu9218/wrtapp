import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import {
  Activity,
  ChevronRight,
  CloudCog,
  Gauge,
  ListFilter,
  Network,
  Shield,
} from 'lucide-react-native';

import { Card, ErrorState, LoadingState, Screen } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { ServiceSummary } from '@/types/router';

const serviceIcons = {
  openclash: Shield,
  timecontrol: Activity,
  appfilter: ListFilter,
  turboacc: Gauge,
  ddns: CloudCog,
  upnp: Network,
};

export default function ServicesScreen() {
  const router = useRouter();
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.getDashboard(), repository);

  if (state.loading && !state.data) return <Screen><LoadingState /></Screen>;
  if (state.error && !state.data) {
    return <Screen><ErrorState message={state.error} onRetry={state.reload} /></Screen>;
  }

  const openService = (service: ServiceSummary) => {
    if (!service.installed) return;
    if (service.id === 'openclash') router.push('/openclash');
    if (service.id === 'timecontrol') router.push('/timecontrol');
    if (service.id === 'appfilter') router.push('/appfilter' as Href);
    if (service.id === 'ddns') router.push('/ddns' as Href);
    if (service.id === 'upnp') router.push('/upnp' as Href);
  };

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.reload}>
      <View style={styles.heading}>
        <AppText kind="title">路由服务</AppText>
        <Muted>仅展示固件中实际检测到的服务；支持管理的服务可进入详情</Muted>
      </View>
      <Card style={styles.list}>
        {(state.data?.services ?? []).map((service, index) => {
          const Icon = serviceIcons[service.id];
          const supported = [
            'openclash',
            'timecontrol',
            'appfilter',
            'ddns',
            'upnp',
          ].includes(service.id);
          return (
            <Pressable
              key={service.id}
              disabled={!service.installed || !supported}
              onPress={() => openService(service)}
              style={({ pressed }) => [
                styles.serviceRow,
                index < (state.data?.services.length ?? 0) - 1 && styles.border,
                pressed && styles.pressed,
              ]}>
              <View style={styles.iconBox}>
                <Icon size={22} color={colors.blueDark} />
              </View>
              <View style={styles.serviceCopy}>
                <AppText style={styles.serviceTitle}>{service.title}</AppText>
                <AppText kind="caption" style={styles.serviceDescription}>
                  {service.description}
                </AppText>
              </View>
              <View style={styles.statusCopy}>
                <AppText
                  kind="caption"
                  style={[
                    styles.status,
                    !service.installed && styles.notInstalled,
                  ]}>
                  {!service.installed
                    ? '未安装'
                    : service.running === false
                      ? '已停止'
                      : service.running
                        ? '运行中'
                        : supported
                          ? '可管理'
                          : '已检测'}
                </AppText>
                {service.installed && supported ? (
                  <ChevronRight size={18} color={colors.muted} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 3 },
  list: { paddingVertical: 0 },
  serviceRow: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  border: { borderBottomWidth: 1, borderBottomColor: colors.line },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceCopy: { flex: 1, gap: 3 },
  serviceTitle: { fontWeight: '700' },
  serviceDescription: { color: colors.muted },
  statusCopy: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  status: { color: colors.green, fontWeight: '700' },
  notInstalled: { color: colors.muted },
  pressed: { opacity: 0.65 },
});
