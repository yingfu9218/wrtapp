import { StyleSheet, View } from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  CircleX,
  Network,
} from 'lucide-react-native';

import { PrimaryButton } from '@/components/buttons';
import { Card, ErrorState, LoadingState, Screen, SectionHeader, TopBar } from '@/components/layout';
import { AppText, Muted } from '@/components/text';
import { useAsyncData } from '@/hooks/use-async-data';
import { useRouterSession } from '@/state/router-session';
import { colors, radii } from '@/theme/tokens';
import type { DiagnosticStatus } from '@/types/router';

const statusPresentation = {
  pass: { Icon: CheckCircle2, color: colors.green, label: '正常' },
  warning: { Icon: AlertTriangle, color: colors.amber, label: '注意' },
  fail: { Icon: CircleX, color: colors.red, label: '失败' },
} satisfies Record<
  DiagnosticStatus,
  { Icon: typeof CheckCircle2; color: string; label: string }
>;

export default function DiagnosticsScreen() {
  const { repository } = useRouterSession();
  const state = useAsyncData(() => repository!.runDiagnostics(), repository);

  if (state.loading && !state.data) {
    return (
      <Screen>
        <TopBar title="网络诊断" />
        <LoadingState label="正在执行路由、DNS、互联网和代理检查…" />
      </Screen>
    );
  }
  if (state.error && !state.data) {
    return (
      <Screen>
        <TopBar title="网络诊断" />
        <ErrorState message={state.error} onRetry={state.reload} />
      </Screen>
    );
  }
  const data = state.data!;
  const failed = data.checks.filter((item) => item.status === 'fail').length;
  const warnings = data.checks.filter((item) => item.status === 'warning').length;

  return (
    <Screen>
      <TopBar title="网络诊断" />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Network size={30} color={colors.blueDark} />
        </View>
        <AppText kind="title" style={styles.heroTitle}>
          {failed ? '网络存在异常' : warnings ? '网络基本正常' : '网络状态正常'}
        </AppText>
        <Muted>
          完成 {data.checks.length} 项实时检查
          {data.latencyMs == null ? '' : ` · 外网延迟 ${data.latencyMs} ms`}
        </Muted>
      </View>

      <SectionHeader title="检查结果" />
      <Card style={styles.checkList}>
        {data.checks.map((check, index) => {
          const presentation = statusPresentation[check.status];
          const Icon = presentation.Icon;
          return (
            <View
              key={check.id}
              style={[
                styles.checkRow,
                index === data.checks.length - 1 && styles.lastRow,
              ]}>
              <Icon size={21} color={presentation.color} />
              <View style={styles.checkCopy}>
                <AppText style={styles.checkTitle}>{check.title}</AppText>
                <Muted>{check.detail}</Muted>
              </View>
              <AppText
                kind="caption"
                style={[styles.status, { color: presentation.color }]}>
                {presentation.label}
              </AppText>
            </View>
          );
        })}
      </Card>

      <Card style={styles.note}>
        <AppText kind="caption" style={styles.noteText}>
          诊断通过路由器自身执行 ping、DNS 查询，并读取 WAN 与 OpenClash
          实时状态；结果不是手机侧网络测速。
        </AppText>
      </Card>

      <PrimaryButton
        label="重新诊断"
        onPress={state.reload}
        loading={state.refreshing}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceBlue,
    padding: 20,
    alignItems: 'center',
    gap: 9,
  },
  heroIcon: {
    width: 66,
    height: 66,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 22 },
  checkList: { paddingVertical: 0 },
  checkRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lastRow: { borderBottomWidth: 0 },
  checkCopy: { flex: 1, gap: 3 },
  checkTitle: { fontWeight: '700' },
  status: { fontWeight: '700' },
  note: { borderWidth: 0, backgroundColor: colors.amberSoft },
  noteText: { color: '#8C5C1C', lineHeight: 19 },
});
