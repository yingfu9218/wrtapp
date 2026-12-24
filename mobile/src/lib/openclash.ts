import type {
  OpenClashConnection,
  OpenClashLogEntry,
  OpenClashLogLevel,
  OpenClashProvider,
  OpenClashProxyGroup,
  OpenClashProxyNode,
  OpenClashRunMode,
} from '@/types/router';

type JsonRecord = Record<string, any>;

export const defaultDelayTestUrl = 'http://www.gstatic.com/generate_204';

export const openClashLogLevels: OpenClashLogLevel[] = [
  'debug',
  'info',
  'warning',
  'error',
  'silent',
];

const maxLogEntries = 300;

function finite(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function timestamp(value: unknown): number | undefined {
  const parsed = Date.parse(String(value ?? ''));
  // Go 的零值时间（0001-01-01）表示从未更新。
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function lastDelay(proxy: JsonRecord): number | undefined {
  const history = Array.isArray(proxy.history) ? proxy.history : [];
  return finite(history.at(-1)?.delay);
}

/** 合并 /proxies 与 /providers/proxies，按配置文件中的顺序返回策略组。 */
export function parseProxyGroups(
  proxiesResult: JsonRecord,
  providersResult: JsonRecord,
): OpenClashProxyGroup[] {
  const proxies: JsonRecord = proxiesResult?.proxies ?? {};
  const nodes: JsonRecord = {};
  Object.values(providersResult?.providers ?? {}).forEach((provider: any) => {
    (Array.isArray(provider?.proxies) ? provider.proxies : []).forEach(
      (node: JsonRecord) => {
        if (node?.name) nodes[node.name] = node;
      },
    );
  });
  Object.assign(nodes, proxies);

  const order = new Map<string, number>(
    (Array.isArray(proxies.GLOBAL?.all) ? proxies.GLOBAL.all : []).map(
      (name: string, index: number) => [name, index],
    ),
  );
  const rank = (name: string) =>
    name === 'GLOBAL' ? Number.MAX_SAFE_INTEGER : (order.get(name) ?? 1e6);

  return Object.entries(proxies)
    .filter(([, group]) => Array.isArray(group?.all) && !group.hidden)
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([name, group]) => ({
      name,
      type: String(group.type ?? ''),
      now: group.now ? String(group.now) : undefined,
      selectable: group.type === 'Selector',
      testUrl: group.testUrl ? String(group.testUrl) : undefined,
      nodes: group.all.map((member: string): OpenClashProxyNode => {
        const node = nodes[member] ?? {};
        return {
          name: member,
          type: String(node.type ?? ''),
          delayMs: lastDelay(node),
        };
      }),
    }));
}

export function parseConnections(result: JsonRecord): OpenClashConnection[] {
  const rows = Array.isArray(result?.connections) ? result.connections : [];
  return rows
    .map((row: JsonRecord): OpenClashConnection => {
      const meta = row.metadata ?? {};
      const target = meta.host || meta.sniffHost || meta.destinationIP || '未知目标';
      return {
        id: String(row.id ?? ''),
        target: meta.destinationPort ? `${target}:${meta.destinationPort}` : target,
        source: String(meta.sourceIP ?? ''),
        network: String(meta.network ?? '').toUpperCase(),
        rule: [row.rule, row.rulePayload].filter(Boolean).join(' · '),
        // 控制器按“节点 → 策略组”排列，展示时改为流量经过的顺序。
        chain: (Array.isArray(row.chains) ? [...row.chains] : [])
          .reverse()
          .join(' › '),
        uploadBytes: finite(row.upload) ?? 0,
        downloadBytes: finite(row.download) ?? 0,
        startedAt: timestamp(row.start),
      };
    })
    .filter((row: OpenClashConnection) => row.id)
    .sort(
      (a: OpenClashConnection, b: OpenClashConnection) =>
        (b.startedAt ?? 0) - (a.startedAt ?? 0),
    );
}

export function parseProviders(
  result: JsonRecord,
  kind: OpenClashProvider['kind'],
): OpenClashProvider[] {
  return Object.entries((result?.providers ?? {}) as JsonRecord)
    // Compatible 是核心为策略组自动生成的条目，不是真实的提供者。
    .filter(([, item]) => item?.vehicleType && item.vehicleType !== 'Compatible')
    .map(([name, item]) => {
      const info = item.subscriptionInfo;
      const total = finite(info?.Total);
      return {
        kind,
        name,
        count:
          kind === 'proxy'
            ? (Array.isArray(item.proxies) ? item.proxies.length : 0)
            : (finite(item.ruleCount) ?? 0),
        remote: item.vehicleType === 'HTTP',
        updatedAt: timestamp(item.updatedAt),
        usedBytes: info
          ? (finite(info.Upload) ?? 0) + (finite(info.Download) ?? 0)
          : undefined,
        totalBytes: total ? total : undefined,
        expiresAt: finite(info?.Expire) ? Number(info.Expire) * 1000 : undefined,
      };
    });
}

/** en_mode 由运行模式和可选的 -tun / -mix 后缀组成。 */
export function parseRunMode(value: unknown): OpenClashRunMode {
  const mode = String(value ?? '');
  if (mode.endsWith('-tun')) return 'tun';
  if (mode.endsWith('-mix')) return 'mix';
  return 'normal';
}

/** 日志会记录完整的订阅链接和密钥，展示前必须移除。 */
export function redactLog(text: string): string {
  return text
    .replace(
      /([a-z][a-z0-9+.-]*:\/\/)(?:[^\s/@"'】]*@)?([^\s/?#"'】]+)[^\s"'】]*/gi,
      '$1$2/…',
    )
    .replace(
      /((?:secret|password|passwd|token|authorization)["']?\s*[:=]\s*(?:bearer\s+)?)["']?[^\s"',;]+/gi,
      '$1***',
    );
}

function logLevel(value: string): OpenClashLogEntry['level'] {
  if (/fatal|err/i.test(value)) return 'error';
  if (/warn/i.test(value)) return 'warning';
  if (/debug/i.test(value)) return 'debug';
  return 'info';
}

/** 解析插件日志 “时间 [级别] 内容” 与核心日志 “time=… level=… msg=…”。 */
export function parseOpenClashLog(raw: unknown): OpenClashLogEntry[] {
  return String(raw ?? '')
    .split('\n')
    .filter((line) => line.trim() && line.trim() !== '...')
    .slice(-maxLogEntries)
    .reverse()
    .map((line) => {
      const core = line.match(/time="?([^"\s]+)"?\s+level=(\w+)\s+msg="?(.*?)"?$/);
      if (core) {
        return {
          time: core[1].replace('T', ' ').slice(0, 19),
          level: logLevel(core[2]),
          message: redactLog(core[3].replace(/\\"/g, '"')),
        };
      }
      const plugin = line.match(
        /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*(?:\[([^\]]+)\])?\s*(.*)$/,
      );
      return {
        time: plugin?.[1] ?? '',
        level: logLevel(plugin?.[2] ?? ''),
        message: redactLog(plugin?.[3] ?? line),
      };
    });
}
