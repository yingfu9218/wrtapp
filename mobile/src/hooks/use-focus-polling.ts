import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

/** 仅在页面聚焦时轮询；上一次完成后才计时，失败时静默保留最后数据。 */
export function useFocusPolling(task: () => Promise<void>, intervalMs = 3000) {
  const taskRef = useRef(task);
  useEffect(() => {
    taskRef.current = task;
  }, [task]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const poll = async () => {
        await taskRef.current().catch(() => undefined);
        if (active) timer = setTimeout(poll, intervalMs);
      };
      timer = setTimeout(poll, intervalMs);
      return () => {
        active = false;
        if (timer) clearTimeout(timer);
      };
    }, [intervalMs]),
  );
}
