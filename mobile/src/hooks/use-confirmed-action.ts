import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

interface ConfirmedAction {
  /** 用于标记执行中的操作。 */
  key: string;
  /** 省略时直接执行，不弹出确认框。 */
  confirm?: { title: string; message: string; label: string; danger?: boolean };
  /** 返回字符串时作为结果提示。 */
  run: () => Promise<string | void>;
}

/** 统一处理二次确认、执行状态、结果提示和防重复点击。 */
export function useConfirmedAction(onSettled?: () => Promise<unknown>) {
  const [busy, setBusy] = useState<string | null>(null);

  const execute = useCallback(
    ({ key, confirm, run }: ConfirmedAction) => {
      if (busy) return;
      const perform = async () => {
        setBusy(key);
        try {
          const message = await run();
          if (message) Alert.alert('操作完成', message);
        } catch (reason) {
          Alert.alert(
            '操作失败',
            reason instanceof Error ? reason.message : '未知错误',
          );
        } finally {
          await onSettled?.().catch(() => undefined);
          setBusy(null);
        }
      };
      if (!confirm) {
        perform();
        return;
      }
      Alert.alert(confirm.title, confirm.message, [
        { text: '取消', style: 'cancel' },
        {
          text: confirm.label,
          style: confirm.danger ? 'destructive' : 'default',
          onPress: perform,
        },
      ]);
    },
    [busy, onSettled],
  );

  return { busy, execute };
}
