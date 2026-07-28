import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  Router,
  WifiOff,
} from 'lucide-react-native';

import { PrimaryButton } from '@/components/buttons';
import { Card, Screen, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';

type RebootPhase = 'idle' | 'sending' | 'waiting' | 'offline' | 'online' | 'timeout';

export default function RebootRouterScreen() {
  const { repository, mode, profile, connect } = useRouterSession();
  const [phase, setPhase] = useState<RebootPhase>('idle');
  const startedAt = useRef(0);

  useEffect(() => {
    if (!['waiting', 'offline'].includes(phase)) return;
    if (mode === 'demo') {
      const task = setTimeout(
        () => setPhase(phase === 'waiting' ? 'offline' : 'online'),
        1600,
      );
      return () => clearTimeout(task);
    }
    let cancelled = false;
    const task = setInterval(async () => {
      if (Date.now() - startedAt.current > 180_000) {
        setPhase('timeout');
        clearInterval(task);
        return;
      }
      const online = await repository!.probeRouter();
      if (cancelled) return;
      if (online && phase === 'offline') {
        if (mode === 'router' && profile) {
          try {
            await connect(profile);
          } catch {
            return;
          }
        }
        if (!cancelled) setPhase('online');
      } else if (!online) {
        setPhase('offline');
      }
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(task);
    };
  }, [connect, mode, phase, profile, repository]);

  const startReboot = async () => {
    setPhase('sending');
    try {
      await repository!.reboot();
      startedAt.current = Date.now();
      setPhase('waiting');
    } catch (reason) {
      setPhase('idle');
      Alert.alert(
        '命令发送失败',
        reason instanceof Error ? reason.message : '无法发送重启命令',
      );
    }
  };

  const presentation = {
    idle: {
      Icon: AlertTriangle,
      color: colors.red,
      background: colors.redSoft,
      title: '即将重启路由器',
      detail: '所有设备会短暂断网，未保存的路由器配置可能丢失。',
    },
    sending: {
      Icon: LoaderCircle,
      color: colors.blue,
      background: colors.surfaceBlue,
      title: '正在发送重启命令',
      detail: '请保持应用在前台。',
    },
    waiting: {
      Icon: LoaderCircle,
      color: colors.blue,
      background: colors.surfaceBlue,
      title: '命令已发送',
      detail: '正在等待路由器离线并重新启动。',
    },
    offline: {
      Icon: WifiOff,
      color: colors.amber,
      background: colors.amberSoft,
      title: '路由器正在重启',
      detail: '设备暂时不可访问，恢复通常需要 1–3 分钟。',
    },
    online: {
      Icon: CheckCircle2,
      color: colors.green,
      background: colors.greenSoft,
      title: '路由器已恢复在线',
      detail: '连接探测成功，可以继续管理路由器。',
    },
    timeout: {
      Icon: AlertTriangle,
      color: colors.amber,
      background: colors.amberSoft,
      title: '等待时间较长',
      detail: '暂未确认路由器恢复，请检查手机是否仍连接到路由器 Wi‑Fi。',
    },
  }[phase];
  const StatusIcon = presentation.Icon;

  return (
    <Screen>
      <TopBar title="重启路由器" />

      <View style={[styles.hero, { backgroundColor: presentation.background }]}>
        <View style={styles.heroIcon}>
          <StatusIcon size={32} color={presentation.color} />
        </View>
        <AppText kind="title" style={styles.heroTitle}>{presentation.title}</AppText>
        <Muted>{presentation.detail}</Muted>
      </View>

      {phase === 'idle' ? (
        <>
          <Card style={styles.impact}>
            <AppText kind="headline">操作影响</AppText>
            <View style={styles.impactRow}>
              <Router size={18} color={colors.blueDark} />
              <AppText style={styles.impactText}>路由器系统将执行安全软重启</AppText>
            </View>
            <View style={styles.impactRow}>
              <WifiOff size={18} color={colors.amber} />
              <AppText style={styles.impactText}>无线和有线设备会短暂断开连接</AppText>
            </View>
            <View style={styles.impactRow}>
              <CheckCircle2 size={18} color={colors.green} />
              <AppText style={styles.impactText}>已提交的 UCI 配置不会被清除</AppText>
            </View>
          </Card>
          <PrimaryButton
            label="确认重启"
            onPress={() =>
              Alert.alert(
                '确认重启路由器？',
                '命令发出后无法撤销，当前连接会暂时中断。',
                [
                  { text: '取消', style: 'cancel' },
                  { text: '确认重启', style: 'destructive', onPress: startReboot },
                ],
              )
            }
            danger
          />
        </>
      ) : null}

      {phase === 'timeout' ? (
        <PrimaryButton
          label="重新检查连接"
          onPress={() => {
            startedAt.current = Date.now();
            setPhase('offline');
          }}
        />
      ) : null}

      {phase === 'online' ? (
        <Card style={styles.successCard}>
          <CheckCircle2 size={20} color={colors.green} />
          <AppText style={styles.successText}>
            路由器管理地址已恢复响应，并已重新建立 ubus 登录会话。
          </AppText>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radii.xl,
    padding: 22,
    alignItems: 'center',
    gap: 11,
  },
  heroIcon: {
    width: 68,
    height: 68,
    borderRadius: 23,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 22, textAlign: 'center' },
  impact: { gap: 14 },
  impactRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  impactText: { flex: 1 },
  successCard: {
    borderWidth: 0,
    backgroundColor: colors.greenSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  successText: { flex: 1, color: '#167C4C' },
});
