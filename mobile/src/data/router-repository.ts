import {
  demoAppFilter,
  demoAppFilterCategories,
  demoAppFilterUsers,
  demoAppFilterWhitelists,
  demoDashboard,
  demoDdns,
  demoOpenClash,
  demoOpenClashConfigs,
  demoOpenClashConnections,
  demoOpenClashGroups,
  demoOpenClashLogs,
  demoOpenClashSettings,
  demoSystemLogs,
  demoSystemOverview,
  demoTimeControl,
  demoUpnp,
  demoWifiEnvironment,
} from '@/data/demo';
import {
  accessRulePayload,
  appFilterRulePayload,
  parseAppFilterCategories,
  parseAppFilterRule,
  parseAppFilterUser,
  validateAppFilterRule,
} from '@/lib/app-filter';
import {
  defaultDelayTestUrl,
  openClashLogLevels,
  parseConnections,
  parseOpenClashLog,
  parseProviders,
  parseProxyGroups,
  parseRunMode,
} from '@/lib/openclash';
import { RouterRpcError, UbusClient } from '@/lib/rpc/ubus-client';
import type {
  AppFilterAvailability,
  AppFilterCategory,
  AppFilterGroup,
  AppFilterRule,
  AppFilterRuleKind,
  AppFilterSnapshot,
  AppFilterUser,
  AppFilterWhitelist,
  ClashMode,
  ConnectionMode,
  DashboardSnapshot,
  DiagnosticsSnapshot,
  DdnsIntervalUnit,
  DdnsSnapshot,
  OpenClashConfigs,
  OpenClashConnection,
  OpenClashDashboard,
  OpenClashLogLevel,
  OpenClashLogs,
  OpenClashProvider,
  OpenClashProxyGroup,
  OpenClashRunMode,
  OpenClashSettingKey,
  OpenClashSettings,
  OpenClashSnapshot,
  OpenClashSubscriptionUsage,
  RouterDevice,
  ServiceSummary,
  ScheduledRebootRule,
  SystemLogEntry,
  SystemLogSeverity,
  SystemLogSnapshot,
  SystemOverview,
  TimeControlRule,
  TimeControlRuleDraft,
  TimeControlSnapshot,
  UpnpSettings,
  UpnpSnapshot,
  WifiEnvironmentSnapshot,
  WifiNetwork,
  WifiNetworkDraft,
  WifiScanNetwork,
} from '@/types/router';

type JsonRecord = Record<string, any>;

function settledValue<T>(result: PromiseSettledResult<T>, fallback: T): T {
  return result.status === 'fulfilled' ? result.value : fallback;
}

function uciValues(result: JsonRecord): JsonRecord {
  return result?.values ?? {};
}

function firstSection(values: JsonRecord, type: string): JsonRecord | undefined {
  return Object.values(values).find((value: any) => value?.['.type'] === type) as
    | JsonRecord
    | undefined;
}

function serviceRunning(value: JsonRecord): boolean {
  return Object.values(value ?? {}).some((instance: any) => instance?.running);
}

function uciBoolean(value: unknown, defaultValue = false): boolean {
  if (value == null || value === '') return defaultValue;
  return !['0', 'false', 'off', 'disabled'].includes(
    String(value).toLowerCase(),
  );
}

function ddnsIntervalUnit(
  value: unknown,
  fallback: DdnsIntervalUnit,
): DdnsIntervalUnit {
  const unit = String(value ?? '');
  return ['seconds', 'minutes', 'hours', 'days'].includes(unit)
    ? (unit as DdnsIntervalUnit)
    : fallback;
}

function plainDdnsValue(value: unknown): string | undefined {
  const normalized = String(value ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .trim();
  return normalized || undefined;
}

function normalizeWeek(value: unknown): number[] {
  if (String(value ?? '0') === '0') return [1, 2, 3, 4, 5, 6, 7];
  return String(value)
    .split(',')
    .map(Number)
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function firstFiniteNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const match = String(value ?? '').match(/-?\d+(?:\.\d+)?/);
    if (!match) continue;
    const number = Number(match[0]);
    if (Number.isFinite(number)) return number;
  }
  return undefined;
}

function controllerBytes(value: JsonRecord, key: 'downloadTotal' | 'uploadTotal') {
  const number = Number(value?.[key]);
  return Number.isFinite(number) ? number : undefined;
}

function openClashRateBytes(value: unknown): number | undefined {
  // 0.48 起 toolbar_show 直接返回每秒字节数，旧版本返回 “12.3 KB/S”。
  const raw = String(value ?? '').trim();
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const match = raw.match(/^([\d.]+)\s*([KMGTPE]?)B\/S$/i);
  if (!match) return undefined;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return undefined;
  const power = ['', 'K', 'M', 'G', 'T', 'P', 'E'].indexOf(
    match[2].toUpperCase(),
  );
  return power >= 0 ? number * 1024 ** power : undefined;
}

/** conn_status 与 LuCI 页面同源，优先于直接读取的 UCI 值。 */
function openClashControllerConfig(
  config: JsonRecord,
  connStatus: JsonRecord,
): JsonRecord {
  return {
    ...config,
    cn_port: connStatus.cn_port || config.cn_port,
    dashboard_password: connStatus.dase ?? config.dashboard_password,
    dashboard_forward_domain:
      connStatus.db_foward_domain || config.dashboard_forward_domain,
    dashboard_forward_port:
      connStatus.db_foward_port || config.dashboard_forward_port,
    dashboard_forward_ssl:
      connStatus.db_forward_ssl ?? config.dashboard_forward_ssl,
  };
}

function openClashSubscribed(values: JsonRecord, filename?: string): boolean {
  const name = filename?.replace(/\.ya?ml$/i, '');
  return Boolean(name) && Object.values(values).some(
    (item: any) =>
      item?.['.type'] === 'config_subscribe' &&
      item.name === name &&
      /http/i.test(String(item.address ?? '')),
  );
}

const appFilterApis = {
  app: {
    list: 'get_filter_rules',
    add: 'add_filter_rule',
    update: 'update_filter_rule',
    remove: 'delete_filter_rule',
    getEnabled: 'get_app_filter_adv',
    setEnabled: 'set_app_filter_adv',
    listWhitelist: 'get_appfilter_whitelist',
    addWhitelist: 'add_appfilter_whitelist',
    removeWhitelist: 'del_appfilter_whitelist',
  },
  access: {
    list: 'get_mac_filter_rules',
    add: 'add_mac_filter_rule',
    update: 'update_mac_filter_rule',
    remove: 'delete_mac_filter_rule',
    getEnabled: 'get_mac_filter_adv',
    setEnabled: 'set_mac_filter_adv',
    listWhitelist: 'get_mac_filter_whitelist',
    addWhitelist: 'add_mac_filter_whitelist',
    removeWhitelist: 'del_mac_filter_whitelist',
  },
} as const satisfies Record<AppFilterRuleKind, Record<string, string>>;

const maxAppFilterRules = 32;

const internetProbeHosts = ['223.5.5.5', '1.1.1.1'];

const openClashActionPath = '/cgi-bin/luci/admin/services/openclash/';

function selectWanInterface(result: JsonRecord): JsonRecord {
  const interfaces = Array.isArray(result?.interface) ? result.interface : [];
  const candidates = interfaces.filter((item: JsonRecord) => {
    if (!item?.up || item.interface === 'loopback') return false;
    return (item.route ?? []).some(
      (route: JsonRecord) =>
        (route.target === '0.0.0.0' && Number(route.mask) === 0) ||
        (route.target === '::' && Number(route.mask) === 0),
    );
  });
  const uplinks = candidates.filter((item: JsonRecord) => item.interface !== 'lan');
  return (
    uplinks.find((item: JsonRecord) => item.interface === 'wan') ??
    uplinks.find((item: JsonRecord) => (item['ipv4-address'] ?? []).length > 0) ??
    uplinks[0] ??
    // 旁路由或 AP 没有 WAN，默认路由位于 LAN 接口。
    candidates[0] ??
    {}
  );
}

const scheduledRebootMetaPrefix = '# wrtpilot:scheduled-reboot ';
const scheduledRebootJobMarker = '# wrtpilot:scheduled-reboot-job';

const logSeverityNames: SystemLogSeverity[] = [
  'emerg',
  'alert',
  'crit',
  'err',
  'warn',
  'notice',
  'info',
  'debug',
];

const logFacilityNames = [
  'kern',
  'user',
  'mail',
  'daemon',
  'auth',
  'syslog',
  'lpr',
  'news',
  'uucp',
  'cron',
  'authpriv',
  'ftp',
  'ntp',
  'security',
  'console',
  'cron',
  'local0',
  'local1',
  'local2',
  'local3',
  'local4',
  'local5',
  'local6',
  'local7',
];

function normalizeRebootRule(value: Partial<ScheduledRebootRule>): ScheduledRebootRule {
  const hour = Number(value.hour);
  const minute = Number(value.minute);
  const weekdays = Array.from(
    new Set(
      (Array.isArray(value.weekdays) ? value.weekdays : [])
        .map(Number)
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    ),
  ).sort((a, b) => a - b);
  return {
    enabled: Boolean(value.enabled),
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 4,
    minute: Number.isInteger(minute) && minute >= 0 && minute <= 59 ? minute : 30,
    weekdays: weekdays.length ? weekdays : [0, 1, 2, 3, 4, 5, 6],
  };
}

function parseScheduledReboot(crontab: string): ScheduledRebootRule {
  const meta = crontab
    .split('\n')
    .find((line) => line.trim().startsWith(scheduledRebootMetaPrefix));
  if (meta) {
    try {
      return normalizeRebootRule(
        JSON.parse(meta.trim().slice(scheduledRebootMetaPrefix.length)),
      );
    } catch {
      // Ignore malformed metadata and fall back to the managed cron line.
    }
  }
  const job = crontab
    .split('\n')
    .find((line) => line.includes(scheduledRebootJobMarker));
  if (job) {
    const match = job.trim().match(/^(\d+)\s+(\d+)\s+\*\s+\*\s+(\S+)/);
    if (match) {
      const days =
        match[3] === '*'
          ? [0, 1, 2, 3, 4, 5, 6]
          : match[3].split(',').map(Number);
      return normalizeRebootRule({
        enabled: !job.trim().startsWith('#'),
        minute: Number(match[1]),
        hour: Number(match[2]),
        weekdays: days,
      });
    }
  }
  return normalizeRebootRule({ enabled: false });
}

function wifiBand(channel: number, frequency?: number): WifiScanNetwork['band'] {
  if ((frequency ?? 0) >= 5925 || channel > 180) return '6 GHz';
  if ((frequency ?? 0) >= 4900 || channel > 14) return '5 GHz';
  return '2.4 GHz';
}

function wifiEncryption(value: unknown): string {
  if (!value || typeof value !== 'object') return '未加密';
  const encryption = value as JsonRecord;
  if (encryption.enabled === false) return '未加密';
  const versions = Array.isArray(encryption.wpa)
    ? encryption.wpa.map((item: unknown) => `WPA${item}`)
    : [];
  if (versions.length) return versions.join('/');
  if (encryption.enabled) return '已加密';
  return '未知';
}

export class RouterRepository {
  private openClashLanAddress?: string;
  private openClashLanAddressPromise?: Promise<string | undefined>;
  private openClashControllerBase?: { port: string; url: string };
  private openClashControllerBasePromise?: Promise<string>;
  private openClashControllerAuth?: { expiresAt: number; config: JsonRecord };
  private openClashVersions?: { plugin?: string; core?: string };

  constructor(
    readonly mode: ConnectionMode,
    readonly rpc?: UbusClient,
  ) {}

  async getDashboard(): Promise<DashboardSnapshot> {
    if (this.mode === 'demo' || !this.rpc) return demoDashboard;

    const [boardR, infoR, wanR, wifiR, hintsR, servicesR, packagesR] =
      await Promise.allSettled([
        this.rpc.call<JsonRecord>('system', 'board'),
        this.rpc.call<JsonRecord>('system', 'info'),
        this.rpc.call<JsonRecord>('network.interface', 'dump'),
        this.rpc.call<JsonRecord>('luci-rpc', 'getWirelessDevices'),
        this.rpc.call<JsonRecord>('luci-rpc', 'getHostHints'),
        this.rpc.call<JsonRecord>('service', 'list'),
        this.detectPackages(),
      ]);

    const board = settledValue(boardR, {});
    const info = settledValue(infoR, {});
    const wan = selectWanInterface(settledValue(wanR, {}));
    const wireless = settledValue(wifiR, {});
    const hints = settledValue(hintsR, {});
    const serviceList = settledValue(servicesR, {});
    const packages = settledValue(packagesR, {
      openClash: false,
      appFilter: false,
      timeControl: false,
      timeControlQuota: false,
      turboAcc: false,
      ddns: false,
      ddnsGo: false,
      upnp: false,
    });

    const [stations, runtime] = await Promise.all([
      this.getWirelessStations(wireless),
      this.getDashboardRuntime(wan),
    ]);
    const devices = this.mapHostHints(hints, stations);
    const wifi = this.mapWifi(wireless);
    const memoryTotal = Number(info.memory?.total ?? 0);
    const memoryAvailable = Number(
      info.memory?.available ??
        info.memory?.free + info.memory?.buffered + info.memory?.cached,
    );
    const services: ServiceSummary[] = [
      {
        id: 'openclash',
        title: 'OpenClash',
        description: '代理与分流',
        installed: packages.openClash,
        running: serviceRunning(serviceList.openclash?.instances),
      },
      {
        id: 'timecontrol',
        title: 'TimeControl',
        description: '上网时段与每日配额',
        installed: packages.timeControl,
        running: serviceRunning(serviceList.timecontrol?.instances),
      },
      {
        id: 'appfilter',
        title: 'OpenAppFilter',
        description: '按应用识别与过滤',
        installed: packages.appFilter,
        running: serviceRunning(serviceList.appfilter?.instances),
      },
      {
        id: 'turboacc',
        title: 'TurboACC',
        description: '网络加速',
        installed: packages.turboAcc,
      },
      {
        id: 'ddns',
        title: '动态 DNS',
        description: '域名解析',
        installed: packages.ddns || packages.ddnsGo,
        running:
          serviceRunning(serviceList.ddns?.instances) ||
          serviceRunning(serviceList['ddns-go']?.instances),
      },
      {
        id: 'upnp',
        title: 'UPnP',
        description: '端口映射与访问控制',
        installed: packages.upnp,
        running: serviceRunning(serviceList.miniupnpd?.instances),
      },
    ];
    const release = board.release ?? {};
    const ipv4 = wan['ipv4-address']?.[0]?.address;
    const ipv6 = wan['ipv6-address']?.[0]?.address;

    return {
      routerName: board.hostname || 'OpenWrt',
      model: board.model || board.board_name || 'OpenWrt Router',
      firmware:
        release.description ||
        [release.distribution, release.version].filter(Boolean).join(' ') ||
        'OpenWrt',
      uptimeSeconds: Number(info.uptime ?? 0),
      wanConnected: Boolean(wan.up),
      wanAddress: ipv4 || ipv6,
      uplinkViaLan: wan.interface === 'lan',
      memoryPercent:
        memoryTotal > 0
          ? Math.round(((memoryTotal - memoryAvailable) / memoryTotal) * 100)
          : undefined,
      cpuPercent: runtime.cpuPercent,
      temperatureC: runtime.temperatureC,
      latencyMs: runtime.latencyMs,
      downloadMbps: runtime.downloadMbps,
      uploadMbps: runtime.uploadMbps,
      devices,
      wifi,
      services,
      capabilities: packages,
    };
  }

  async getDashboardLive(): Promise<Partial<DashboardSnapshot>> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        uptimeSeconds: demoDashboard.uptimeSeconds,
        wanConnected: demoDashboard.wanConnected,
        wanAddress: demoDashboard.wanAddress,
        memoryPercent: demoDashboard.memoryPercent,
        cpuPercent: demoDashboard.cpuPercent,
        temperatureC: demoDashboard.temperatureC,
        latencyMs: demoDashboard.latencyMs,
        downloadMbps: demoDashboard.downloadMbps,
        uploadMbps: demoDashboard.uploadMbps,
      };
    }
    const [infoR, wanR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('system', 'info'),
      this.rpc.call<JsonRecord>('network.interface', 'dump'),
    ]);
    if (infoR.status === 'rejected' && wanR.status === 'rejected') {
      throw new Error('无法刷新路由器实时状态');
    }
    const info = settledValue(infoR, {});
    const wan = selectWanInterface(settledValue(wanR, {}));
    const runtime = await this.getDashboardRuntime(wan);
    const memoryTotal = Number(info.memory?.total ?? 0);
    const memoryAvailable = Number(
      info.memory?.available ??
        info.memory?.free + info.memory?.buffered + info.memory?.cached,
    );
    const live: Partial<DashboardSnapshot> = {
      uptimeSeconds:
        infoR.status === 'fulfilled' ? Number(info.uptime ?? 0) : undefined,
      wanConnected:
        wanR.status === 'fulfilled' ? Boolean(wan.up) : undefined,
      wanAddress:
        wanR.status === 'fulfilled'
          ? wan['ipv4-address']?.[0]?.address ??
            wan['ipv6-address']?.[0]?.address
          : undefined,
      uplinkViaLan:
        wanR.status === 'fulfilled' ? wan.interface === 'lan' : undefined,
      memoryPercent:
        memoryTotal > 0
          ? Math.round(((memoryTotal - memoryAvailable) / memoryTotal) * 100)
          : undefined,
      ...runtime,
    };
    return Object.fromEntries(
      Object.entries(live).filter(([, value]) => value !== undefined),
    ) as Partial<DashboardSnapshot>;
  }

  /** 同时探测多个公共地址，避免单个地址被线路屏蔽时误报断网。 */
  private async pingInternet(timeoutSeconds: number) {
    const results = await Promise.all(
      internetProbeHosts.map(async (host) => ({
        // 与 LuCI 一致使用命令名，由 rpcd 查找当前固件的实际路径。
        ...(await this.rpc!.exec('ping', [
          '-c', '1', '-W', String(timeoutSeconds), host,
        ])),
        host,
      })),
    );
    return results.find((result) => result.code === 0) ?? results[0];
  }

  private async getDashboardRuntime(wan: JsonRecord) {
    if (!this.rpc) return {};
    const device = String(wan.l3_device || wan.device || '');
    const startedAt = Date.now();
    const [cpuR, tempR, pingR, firstTrafficR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('luci', 'getCPUUsage').catch(async () => {
        const result = await this.rpc!.exec('/sbin/usage');
        return { cpuusage: result.stdout };
      }),
      this.rpc.call<JsonRecord>('luci', 'getTempInfo').catch(() =>
        this.rpc!.call<JsonRecord>('file', 'read', {
          path: '/sys/class/thermal/thermal_zone0/temp',
        }),
      ),
      this.pingInternet(1),
      device
        ? this.rpc.call<JsonRecord>('network.device', 'status', { name: device })
        : Promise.resolve({}),
    ]);
    await delay(700);
    const secondTrafficR: JsonRecord = device
      ? await this.rpc
          .call<JsonRecord>('network.device', 'status', { name: device })
          .catch(() => ({}))
      : {};
    const elapsedSeconds = Math.max((Date.now() - startedAt) / 1000, 0.1);
    const cpu = settledValue(cpuR, {}) as JsonRecord;
    const temp = settledValue(tempR, {}) as JsonRecord;
    const ping = settledValue(pingR, { code: 1, stdout: '', stderr: '', host: '' });
    const firstTraffic = settledValue(firstTrafficR, {}) as JsonRecord;
    const firstStats = firstTraffic.statistics ?? firstTraffic.stats ?? {};
    const secondStats = secondTrafficR.statistics ?? secondTrafficR.stats ?? {};
    const rxDelta = Number(secondStats.rx_bytes) - Number(firstStats.rx_bytes);
    const txDelta = Number(secondStats.tx_bytes) - Number(firstStats.tx_bytes);
    let cpuPercent = firstFiniteNumber(
      cpu.cpuusage,
      cpu.usage,
      cpu.result,
    );
    if (cpuPercent == null) {
      const fallback = await this.rpc.exec('/sbin/usage').catch(() => null);
      cpuPercent = firstFiniteNumber(fallback?.stdout);
    }
    let temperatureC = firstFiniteNumber(
      temp.tempinfo,
      temp.temperature,
      temp.result,
      temp.data,
    );
    if (temperatureC == null) {
      const fallback = await this.rpc
        .call<JsonRecord>('file', 'read', {
          path: '/sys/class/thermal/thermal_zone0/temp',
        })
        .catch(() => null);
      temperatureC = firstFiniteNumber(fallback?.data);
    }
    const pingMatch = ping.stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);

    return {
      cpuPercent:
        cpuPercent != null ? Math.max(0, Math.min(100, Math.round(cpuPercent))) : undefined,
      temperatureC:
        temperatureC != null && temperatureC > 0
          ? Math.round(temperatureC > 1000 ? temperatureC / 1000 : temperatureC)
          : undefined,
      latencyMs: pingMatch ? Math.round(Number(pingMatch[1])) : undefined,
      downloadMbps:
        Number.isFinite(rxDelta) && rxDelta >= 0
          ? (rxDelta * 8) / elapsedSeconds / 1_000_000
          : undefined,
      uploadMbps:
        Number.isFinite(txDelta) && txDelta >= 0
          ? (txDelta * 8) / elapsedSeconds / 1_000_000
          : undefined,
    };
  }

  private async getWirelessStations(wireless: JsonRecord) {
    if (!this.rpc) return new Map<string, JsonRecord>();
    const interfaces = Object.values(wireless).flatMap((radio: any) =>
      (radio?.interfaces ?? [])
        .map((iface: any) => String(iface?.ifname ?? ''))
        .filter(Boolean),
    );
    const results = await Promise.allSettled(
      interfaces.map((device) =>
        this.rpc!.call<JsonRecord>('iwinfo', 'assoclist', { device }),
      ),
    );
    const stations = new Map<string, JsonRecord>();
    results.forEach((result, index) => {
      if (result.status !== 'fulfilled') return;
      const rows = result.value.results ?? result.value;
      if (!Array.isArray(rows)) return;
      rows.forEach((station: JsonRecord) => {
        const mac = String(station.mac ?? station.address ?? '').toUpperCase();
        if (mac) stations.set(mac, { ...station, interfaceName: interfaces[index] });
      });
    });
    return stations;
  }

  private async detectPackages() {
    if (!this.rpc) throw new Error('No router connection');
    const configs = [
      'openclash',
      'timecontrol',
      'appfilter',
      'turboacc',
      'ddns',
      'ddns-go',
      'upnpd',
    ];
    const results = await Promise.allSettled(
      configs.map((config) => this.rpc!.call('uci', 'get', { config })),
    );
    const installed = Object.fromEntries(
      configs.map((key, index) => [key, results[index].status === 'fulfilled']),
    );
    let quota = false;
    if (installed.timecontrol) {
      const stat = await this.rpc
        .call<JsonRecord>('file', 'stat', { path: '/usr/bin/timecontrol-quota' })
        .catch(() => null);
      quota = Boolean(stat);
    }
    return {
      openClash: installed.openclash,
      appFilter: installed.appfilter,
      timeControl: installed.timecontrol,
      timeControlQuota: quota,
      turboAcc: installed.turboacc,
      ddns: installed.ddns,
      ddnsGo: installed['ddns-go'],
      upnp: installed.upnpd,
    };
  }

  private mapHostHints(
    hints: JsonRecord,
    stations: Map<string, JsonRecord>,
  ): RouterDevice[] {
    const rawHosts = Array.isArray(hints)
      ? hints
      : Object.entries(hints).map(([mac, value]) => ({ mac, ...(value as object) }));
    return rawHosts
      .map((host: any, index): RouterDevice | null => {
        const mac = String(host.mac ?? host.address ?? '').toUpperCase();
        if (!mac) return null;
        const ipv4 = host.ipv4 ?? host.ipaddrs?.[0];
        const station = stations.get(mac);
        return {
          id: mac || String(index),
          name: host.name || host.hostname || ipv4 || mac,
          mac,
          ipv4,
          ipv6: host.ipv6 ?? host.ip6addrs?.[0],
          connection: station ? 'wireless' : 'wired',
          online: true,
          signalDbm:
            station && Number.isFinite(Number(station.signal))
              ? Number(station.signal)
              : undefined,
          interfaceName: station?.interfaceName,
        };
      })
      .filter(Boolean) as RouterDevice[];
  }

  private mapWifi(wireless: JsonRecord): WifiNetwork[] {
    const networks: WifiNetwork[] = [];
    Object.entries(wireless).forEach(([radioName, radio]: [string, any]) => {
      (radio?.interfaces ?? []).forEach((iface: any, index: number) => {
        if (iface?.config?.mode !== 'ap') return;
        const config = iface.config ?? {};
        networks.push({
          id: iface.section || `${radioName}-${index}`,
          radio: radioName,
          section: iface.section || '',
          ssid: config.ssid || iface.ifname || '未命名 Wi-Fi',
          enabled: Boolean(radio.up) && config.disabled !== true,
          band:
            radio?.config?.band === '2g'
              ? '2.4 GHz'
              : radio?.config?.band === '6g'
                ? '6 GHz'
                : '5 GHz',
          encryption: config.encryption || '未加密',
          channel: Number(radio?.config?.channel) || undefined,
          hidden: String(config.hidden ?? '0') === '1',
        });
      });
    });
    return networks;
  }

  async setWifiEnabled(network: WifiNetwork, enabled: boolean): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const target = demoDashboard.wifi.find((item) => item.id === network.id);
      if (target) target.enabled = enabled;
      return;
    }
    await this.rpc.call('uci', 'set', {
      config: 'wireless',
      section: network.section,
      values: { disabled: enabled ? '0' : '1' },
    });
    // rpcd 提交后会触发 config.change，由 procd 自动重载无线网络。
    await this.rpc.call('uci', 'commit', { config: 'wireless' });
  }

  async getWifiNetworkDraft(network: WifiNetwork): Promise<WifiNetworkDraft> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        ssid: network.ssid,
        encryption: 'sae-mixed',
        password: 'demo-password',
        hidden: Boolean(network.hidden),
      };
    }
    const result = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'wireless',
      section: network.section,
    });
    const values = uciValues(result);
    const config = values[network.section] ?? values;
    const encryption = String(config.encryption ?? 'none');
    return {
      ssid: String(config.ssid ?? network.ssid),
      encryption: (
        ['none', 'psk2', 'sae-mixed', 'sae'].includes(encryption)
          ? encryption
          : encryption.includes('sae')
            ? 'sae-mixed'
            : encryption.includes('psk')
              ? 'psk2'
              : 'none'
      ) as WifiNetworkDraft['encryption'],
      password: String(config.key ?? ''),
      hidden: String(config.hidden ?? '0') === '1',
    };
  }

  async updateWifiNetwork(
    network: WifiNetwork,
    draft: WifiNetworkDraft,
  ): Promise<void> {
    const ssid = draft.ssid.trim();
    if (!ssid) throw new Error('Wi-Fi 名称不能为空');
    if (draft.encryption !== 'none' && draft.password.length < 8) {
      throw new Error('Wi-Fi 密码至少需要 8 个字符');
    }
    if (this.mode === 'demo' || !this.rpc) {
      const target = demoDashboard.wifi.find((item) => item.id === network.id);
      if (target) {
        target.ssid = ssid;
        target.encryption = draft.encryption;
        target.hidden = draft.hidden;
      }
      return;
    }
    const values: JsonRecord = {
      ssid,
      encryption: draft.encryption,
      hidden: draft.hidden ? '1' : '0',
    };
    if (draft.encryption !== 'none') values.key = draft.password;
    await this.rpc.call('uci', 'set', {
      config: 'wireless',
      section: network.section,
      values,
    });
    if (draft.encryption === 'none') {
      await this.rpc.call('uci', 'delete', {
        config: 'wireless',
        section: network.section,
        options: ['key'],
      });
    }
    // rpcd 提交后会触发 config.change，由 procd 自动重载无线网络。
    await this.rpc.call('uci', 'commit', { config: 'wireless' });
  }

  async reboot(): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) return;
    await this.rpc.call('system', 'reboot');
  }

  async probeRouter(): Promise<boolean> {
    if (this.mode === 'demo' || !this.rpc) return true;
    return this.rpc.probeReachable(3500);
  }

  async getSystemOverview(): Promise<SystemOverview> {
    if (this.mode === 'demo' || !this.rpc) return demoSystemOverview;
    const [boardR, infoR, scheduleR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('system', 'board'),
      this.rpc.call<JsonRecord>('system', 'info'),
      this.getScheduledReboot(),
    ]);
    const board = settledValue(boardR, {});
    const info = settledValue(infoR, {});
    const release = board.release ?? {};
    // system info 的 root 字段以 KB 为单位，旧固件没有时改用 LuCI 挂载点接口。
    let storageTotalBytes = Number(info.root?.total) * 1024;
    let storageUsedBytes = Number(info.root?.used) * 1024;
    if (!(storageTotalBytes > 0)) {
      const mounts = await this.rpc
        .call<JsonRecord>('luci', 'getMountPoints')
        .catch(() => ({}) as JsonRecord);
      const rows: JsonRecord[] = Array.isArray(mounts.result) ? mounts.result : [];
      const root =
        rows.find((row) => row.mount === '/overlay') ??
        rows.find((row) => row.mount === '/');
      storageTotalBytes = Number(root?.size);
      storageUsedBytes = storageTotalBytes - Number(root?.free);
    }
    return {
      routerName: board.hostname || 'OpenWrt',
      model: board.model || board.board_name || 'OpenWrt Router',
      firmware:
        release.description ||
        [release.distribution, release.version].filter(Boolean).join(' ') ||
        'OpenWrt',
      uptimeSeconds: Number(info.uptime ?? 0),
      storageTotalBytes: storageTotalBytes > 0 ? storageTotalBytes : undefined,
      storageUsedBytes: storageUsedBytes >= 0 ? storageUsedBytes : undefined,
      scheduledReboot: settledValue(
        scheduleR,
        normalizeRebootRule({ enabled: false }),
      ),
    };
  }

  async getSystemLogs(lines = 500): Promise<SystemLogSnapshot> {
    if (this.mode === 'demo' || !this.rpc) {
      return { ...demoSystemLogs, fetchedAt: Date.now() };
    }
    const result = await this.rpc.call<JsonRecord>('log', 'read', {
      lines: Math.max(50, Math.min(1000, Math.round(lines))),
      stream: false,
      oneshot: true,
    });
    const rawEntries = Array.isArray(result.log) ? result.log : [];
    const entries: SystemLogEntry[] = rawEntries.map(
      (entry: JsonRecord, index: number) => {
        const priority = Number(entry.priority ?? 6);
        const severity =
          logSeverityNames[((priority % 8) + 8) % 8] ?? 'info';
        const facility =
          logFacilityNames[Math.max(0, Math.floor(priority / 8))] ?? 'unknown';
        const rawTime = entry.time;
        const parsedTime =
          typeof rawTime === 'number'
            ? rawTime > 10_000_000_000
              ? rawTime
              : rawTime * 1000
            : Date.parse(String(rawTime ?? ''));
        return {
          id: `${String(rawTime ?? 'log')}-${index}`,
          timestamp: Number.isFinite(parsedTime) ? parsedTime : undefined,
          facility,
          severity,
          message: String(entry.msg ?? entry.message ?? ''),
        };
      },
    );
    return { entries, fetchedAt: Date.now() };
  }

  async getScheduledReboot(): Promise<ScheduledRebootRule> {
    if (this.mode === 'demo' || !this.rpc) {
      return demoSystemOverview.scheduledReboot;
    }
    const result = await this.rpc
      .call<JsonRecord>('file', 'read', { path: '/etc/crontabs/root' })
      .catch(() => ({ data: '' }));
    return parseScheduledReboot(String(result.data ?? ''));
  }

  async saveScheduledReboot(rule: ScheduledRebootRule): Promise<void> {
    if (
      rule.enabled &&
      (!Array.isArray(rule.weekdays) || rule.weekdays.length === 0)
    ) {
      throw new Error('请至少选择一个重复日期');
    }
    const normalized = normalizeRebootRule(rule);
    if (this.mode === 'demo' || !this.rpc) {
      demoSystemOverview.scheduledReboot = normalized;
      return;
    }
    const result = await this.rpc
      .call<JsonRecord>('file', 'read', { path: '/etc/crontabs/root' })
      .catch(() => ({ data: '' }));
    const retained = String(result.data ?? '')
      .split('\n')
      .filter(
        (line) =>
          !line.trim().startsWith(scheduledRebootMetaPrefix) &&
          !line.includes(scheduledRebootJobMarker),
      );
    while (retained.length && !retained.at(-1)?.trim()) retained.pop();
    const meta = `${scheduledRebootMetaPrefix}${JSON.stringify(normalized)}`;
    const dayExpression =
      normalized.weekdays.length === 7 ? '*' : normalized.weekdays.join(',');
    const job = `${normalized.minute} ${normalized.hour} * * ${dayExpression} /sbin/reboot ${scheduledRebootJobMarker}`;
    const next = [
      ...retained,
      meta,
      ...(normalized.enabled ? [job] : []),
      '',
    ].join('\n');
    await this.rpc.call('file', 'write', {
      path: '/etc/crontabs/root',
      data: next,
    });
    const reload = await this.rpc.exec('/etc/init.d/cron', ['reload']);
    if (reload.code !== 0) {
      throw new Error(reload.stderr?.trim() || 'cron 服务重载失败');
    }
    const saved = await this.getScheduledReboot();
    if (
      saved.enabled !== normalized.enabled ||
      saved.hour !== normalized.hour ||
      saved.minute !== normalized.minute ||
      saved.weekdays.join(',') !== normalized.weekdays.join(',')
    ) {
      throw new Error('定时重启计划未能正确写入路由器');
    }
  }

  async scanWifiEnvironment(): Promise<WifiEnvironmentSnapshot> {
    if (this.mode === 'demo' || !this.rpc) {
      return { ...demoWifiEnvironment, scannedAt: Date.now() };
    }
    const wireless = await this.rpc.call<JsonRecord>(
      'luci-rpc',
      'getWirelessDevices',
    );
    const radios = Object.entries(wireless).map(
      ([radio, value]: [string, any]) => {
        const configuredChannel = Number(value?.config?.channel);
        const frequency = firstFiniteNumber(value?.frequency, value?.config?.frequency);
        return {
          radio,
          band:
            value?.config?.band === '2g'
              ? ('2.4 GHz' as const)
              : value?.config?.band === '6g'
                ? ('6 GHz' as const)
                : value?.config?.band === '5g'
                  ? ('5 GHz' as const)
                  : wifiBand(configuredChannel, frequency),
          currentChannel:
            Number.isFinite(configuredChannel) && configuredChannel > 0
              ? configuredChannel
              : firstFiniteNumber(value?.channel),
        };
      },
    );
    const [scans, frequencyLists] = await Promise.all([
      Promise.allSettled(
      radios.map((radio) =>
        this.rpc!.call<JsonRecord>(
          'iwinfo',
          'scan',
          { device: radio.radio },
          20000,
        ),
      ),
      ),
      Promise.allSettled(
        radios.map((radio) =>
          this.rpc!.call<JsonRecord>('iwinfo', 'freqlist', {
            device: radio.radio,
          }),
        ),
      ),
    ]);
    if (scans.every((scan) => scan.status === 'rejected')) {
      const reason = scans[0];
      throw reason.status === 'rejected'
        ? reason.reason
        : new Error('无线环境扫描失败');
    }
    const networks: WifiScanNetwork[] = [];
    scans.forEach((scan, radioIndex) => {
      if (scan.status !== 'fulfilled') return;
      const rows = Array.isArray(scan.value.results)
        ? scan.value.results
        : Array.isArray(scan.value)
          ? scan.value
          : [];
      rows.forEach((item: JsonRecord, index: number) => {
        const channel = Number(item.channel ?? 0);
        const signal = Number(item.signal);
        const quality = Number(item.quality);
        const qualityMax = Number(item.quality_max);
        networks.push({
          id: String(item.bssid ?? `${radios[radioIndex].radio}-${index}`),
          radio: radios[radioIndex].radio,
          band: wifiBand(channel, Number(item.frequency)),
          ssid: String(item.ssid || '隐藏网络'),
          bssid: item.bssid ? String(item.bssid).toUpperCase() : undefined,
          channel,
          signalDbm: Number.isFinite(signal) ? signal : undefined,
          qualityPercent:
            quality > 0 && qualityMax > 0
              ? Math.round((quality / qualityMax) * 100)
              : undefined,
          encryption: wifiEncryption(item.encryption),
        });
      });
    });
    networks.sort(
      (a, b) =>
        (b.qualityPercent ?? -1) - (a.qualityPercent ?? -1) ||
        (b.signalDbm ?? -100) - (a.signalDbm ?? -100),
    );
    const radiosWithChannels = radios.map((radio, index) => {
      const result = frequencyLists[index];
      const rows =
        result?.status === 'fulfilled' && Array.isArray(result.value.results)
          ? result.value.results
          : [];
      const availableChannels = Array.from(
        new Set(
          rows
            .filter((row: JsonRecord) => !row.restricted)
            .map((row: JsonRecord) => Number(row.channel))
            .filter((channel: number) => Number.isInteger(channel) && channel > 0),
        ),
      ).sort((a, b) => a - b);
      return {
        ...radio,
        availableChannels:
          availableChannels.length
            ? availableChannels
            : Array.from(
                new Set(
                  networks
                    .filter((network) => network.radio === radio.radio)
                    .map((network) => network.channel)
                    .filter(Boolean),
                ),
              ),
      };
    });
    return { scannedAt: Date.now(), networks, radios: radiosWithChannels };
  }

  async applyWifiChannel(radio: string, channel: number): Promise<void> {
    if (!radio || !Number.isInteger(channel) || channel <= 0) {
      throw new Error('推荐信道无效');
    }
    if (this.mode === 'demo' || !this.rpc) {
      const target = demoWifiEnvironment.radios.find(
        (item) => item.radio === radio,
      );
      if (target) target.currentChannel = channel;
      return;
    }
    await this.rpc.call('uci', 'set', {
      config: 'wireless',
      section: radio,
      values: { channel: String(channel) },
    });
    // rpcd 提交后会触发 config.change，由 procd 自动重载无线网络。
    await this.rpc.call('uci', 'commit', { config: 'wireless' });
    const saved = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'wireless',
      section: radio,
    });
    const values = uciValues(saved);
    const section = values[radio] ?? values;
    if (String(section.channel ?? '') !== String(channel)) {
      throw new Error('无线信道未能正确写入路由器');
    }
  }

  async getOpenClash(): Promise<OpenClashSnapshot> {
    if (this.mode === 'demo' || !this.rpc) return { ...demoOpenClash };
    const [configR, servicesR, connStatusR, toolbarR, versionsR] =
      await Promise.allSettled([
        this.getOpenClashConfig(),
        this.rpc.call<JsonRecord>('service', 'list', { name: 'openclash' }),
        this.getOpenClashConnectionStatus(),
        this.openClashLuci('toolbar_show'),
        this.getOpenClashVersions(),
      ]);
    const { values, config } = settledValue(configR, { values: {}, config: {} });
    const services = settledValue(servicesR, {});
    const connStatus = settledValue(connStatusR, {});
    const toolbar = settledValue(toolbarR, {});
    const versions = settledValue(versionsR, {});
    const lanAddress = String(connStatus.daip ?? '').trim();
    if (lanAddress) this.openClashLanAddress = lanAddress;
    // toolbar_show 只有找到核心进程时才返回内存占用。
    const memoryBytes = Number(toolbar.mem) > 0 ? Number(toolbar.mem) : undefined;
    const running =
      uciBoolean(config.enable) &&
      (memoryBytes != null || serviceRunning(services.openclash?.instances));
    const controller = running
      ? await this.readOpenClashController(
          openClashControllerConfig(config, connStatus),
        ).catch(() => null)
      : null;
    const mode = String(
      controller?.config.mode || config.proxy_mode || 'rule',
    ).toLowerCase();
    const activeConfig =
      String(config.config_path ?? '').split('/').pop() || undefined;
    return {
      installed: configR.status === 'fulfilled',
      running,
      pluginVersion: versions.plugin,
      coreVersion: controller?.version || versions.core,
      mode: (['rule', 'global', 'direct'].includes(mode) ? mode : 'rule') as ClashMode,
      activeConfig,
      activeConfigSubscribed: openClashSubscribed(values, activeConfig),
      controllerReachable: Boolean(controller),
      uploadBytesPerSecond:
        controller?.uploadBytesPerSecond ?? openClashRateBytes(toolbar.up),
      downloadBytesPerSecond:
        controller?.downloadBytesPerSecond ?? openClashRateBytes(toolbar.down),
      uploadTotalBytes: controller?.uploadTotalBytes,
      downloadTotalBytes: controller?.downloadTotalBytes,
      connections:
        controller?.connections ??
        (running ? firstFiniteNumber(toolbar.connections) : undefined),
      latencyMs: controller?.latencyMs,
      memoryBytes,
      cpuPercent: running ? firstFiniteNumber(toolbar.cpu) : undefined,
    };
  }

  /** 调用 LuCI OpenClash 控制器已有的 action，与 Web 后台行为一致。 */
  private async openClashLuci(
    action: string,
    query: Record<string, string> = {},
    timeoutMs?: number,
  ): Promise<JsonRecord> {
    if (!this.rpc) throw new Error('路由器连接已断开');
    const result = await this.rpc.luciGet<unknown>(
      `${openClashActionPath}${action}`,
      query,
      timeoutMs,
    );
    if (result && typeof result === 'object') return result as JsonRecord;
    // 会话失效时 LuCI 可能返回登录页，不能当作执行成功。
    if (/<html|<!doctype/i.test(String(result ?? ''))) {
      throw new RouterRpcError('LuCI 返回了登录页面，请重新连接路由器');
    }
    return {};
  }

  /** 核心版本需要执行二进制文件，成功后在本次连接内缓存。 */
  private async getOpenClashVersions(): Promise<{
    plugin?: string;
    core?: string;
  }> {
    if (!this.openClashVersions) {
      const result = await this.openClashLuci('update');
      const known = (value: unknown) =>
        value && String(value) !== '0' ? String(value) : undefined;
      this.openClashVersions = {
        plugin: known(result.opcv),
        core: known(result.coremetacv),
      };
    }
    return this.openClashVersions;
  }

  private openClashControllerUrl(baseUrl: string, path: string): string {
    const url = new URL(baseUrl);
    const [pathname, search = ''] = path.split('?', 2);
    url.pathname = pathname;
    url.search = search ? `?${search}` : '';
    url.hash = '';
    return url.toString();
  }

  private async openClashControllerRequest<T>(
    config: JsonRecord,
    path: string,
    method = 'GET',
    body?: JsonRecord,
    timeoutMs = 5000,
  ): Promise<T> {
    if (!this.rpc) throw new Error('路由器连接已断开');
    const request = async (baseUrl: string) =>
      this.rpc!.httpJson<T>(
        this.openClashControllerUrl(baseUrl, path),
        {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${String(config.dashboard_password ?? '')}`,
          },
          body: body ? JSON.stringify(body) : undefined,
        },
        timeoutMs,
      );
    const baseUrl = await this.resolveOpenClashControllerBase(config);
    try {
      return await request(baseUrl);
    } catch (reason) {
      // HTTP 状态码说明控制器本身可达，只是当前 API/参数失败；
      // 此时切换 Host 没有意义，也会让常见的延迟测试失败变得更慢。
      if (
        reason instanceof RouterRpcError &&
        reason.status != null
      ) {
        throw reason;
      }
      this.openClashControllerBase = undefined;
      const fallbackBase = await this.resolveOpenClashControllerBase(
        config,
        true,
        baseUrl,
      );
      return request(fallbackBase);
    }
  }

  private async getOpenClashLanAddress(): Promise<string | undefined> {
    if (!this.rpc) return undefined;
    if (this.openClashLanAddress) return this.openClashLanAddress;
    if (!this.openClashLanAddressPromise) {
      this.openClashLanAddressPromise = this.resolveOpenClashLanAddress()
        .finally(() => {
          this.openClashLanAddressPromise = undefined;
        });
    }
    return this.openClashLanAddressPromise;
  }

  private async getOpenClashConnectionStatus(): Promise<JsonRecord> {
    if (!this.rpc) return {};
    const result = await this.rpc.luciGet<JsonRecord>(
      '/cgi-bin/luci/admin/services/openclash/conn_status',
    );
    return result && typeof result === 'object' ? result : {};
  }

  private async resolveOpenClashLanAddress(): Promise<string | undefined> {
    if (!this.rpc) return undefined;

    const connStatus = await this.getOpenClashConnectionStatus().catch(
      () => ({} as JsonRecord),
    );
    const actionAddress = String(connStatus.daip ?? '').trim();
    if (actionAddress) {
      this.openClashLanAddress = actionAddress;
      return actionAddress;
    }

    const [lanR, networkR, dumpR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('network.interface.lan', 'status'),
      this.rpc.call<JsonRecord>('uci', 'get', {
        config: 'network',
        section: 'lan',
      }),
      this.rpc.call<JsonRecord>('network.interface', 'dump'),
    ]);
    const lan = settledValue(lanR, {});
    const networkValues = uciValues(settledValue(networkR, {}));
    const networkLan =
      (networkValues.lan as JsonRecord | undefined) ??
      (networkValues['.type'] ? networkValues : {});
    const dump = settledValue(dumpR, {});
    const dumpLan = (Array.isArray(dump.interface) ? dump.interface : []).find(
      (item: JsonRecord) => item.interface === 'lan',
    );
    const candidates = [
      lan['ipv4-address']?.[0]?.address,
      networkLan.ipaddr,
      dumpLan?.['ipv4-address']?.[0]?.address,
    ];
    for (const value of candidates) {
      const address = String(value ?? '').split('/')[0].trim();
      if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(address)) {
        this.openClashLanAddress = address;
        return address;
      }
    }
    return undefined;
  }

  private async getOpenClashControllerCandidates(
    config: JsonRecord,
  ): Promise<{ port: string; urls: string[] }> {
    if (!this.rpc) throw new Error('路由器连接已断开');
    const rawPort = Number(config.cn_port ?? 9090);
    const port =
      Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535
        ? String(rawPort)
        : '9090';
    const urls: string[] = [];
    const add = (url: URL) => {
      url.pathname = '/';
      url.search = '';
      url.hash = '';
      const value = url.toString().replace(/\/$/, '');
      if (!urls.includes(value)) urls.push(value);
    };

    if (this.openClashControllerBase?.port === port) {
      add(new URL(this.openClashControllerBase.url));
    }

    const lanAddress = await this.getOpenClashLanAddress();
    if (lanAddress) {
      const lanUrl = new URL('http://127.0.0.1');
      lanUrl.hostname = lanAddress;
      lanUrl.port = port;
      add(lanUrl);
    }

    const forwardDomain = String(
      config.dashboard_forward_domain ?? '',
    ).trim();
    const forwardPort = Number(config.dashboard_forward_port);
    if (
      forwardDomain &&
      Number.isInteger(forwardPort) &&
      forwardPort >= 1 &&
      forwardPort <= 65535
    ) {
      try {
        const forwardUrl = new URL(
          /^[a-z][a-z0-9+.-]*:\/\//i.test(forwardDomain)
            ? forwardDomain
            : `${
                String(config.dashboard_forward_ssl ?? '0') === '1'
                  ? 'https'
                  : 'http'
              }://${forwardDomain}`,
        );
        forwardUrl.port = String(forwardPort);
        add(forwardUrl);
      } catch {
        // OpenClash 转发域名配置无效时继续使用 LAN 和当前登录地址。
      }
    }

    const loginUrl = new URL(this.rpc.baseUrl);
    loginUrl.protocol = 'http:';
    loginUrl.port = port;
    add(loginUrl);
    return { port, urls };
  }

  private async resolveOpenClashControllerBase(
    config: JsonRecord,
    force = false,
    excludedUrl?: string,
  ): Promise<string> {
    const rawPort = Number(config.cn_port ?? 9090);
    const port =
      Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535
        ? String(rawPort)
        : '9090';
    if (
      !force &&
      this.openClashControllerBase?.port === port
    ) {
      return this.openClashControllerBase.url;
    }
    if (!force && this.openClashControllerBasePromise) {
      return this.openClashControllerBasePromise;
    }

    const probe = async () => {
      const candidates = await this.getOpenClashControllerCandidates(config);
      let lastError: unknown;
      for (const baseUrl of candidates.urls) {
        if (baseUrl === excludedUrl) continue;
        try {
          await this.rpc!.httpJson<JsonRecord>(
            this.openClashControllerUrl(baseUrl, '/version'),
            {
              headers: {
                Authorization: `Bearer ${String(
                  config.dashboard_password ?? '',
                )}`,
              },
            },
            3500,
          );
          this.openClashControllerBase = {
            port: candidates.port,
            url: baseUrl,
          };
          return baseUrl;
        } catch (reason) {
          lastError = reason;
        }
      }
      throw (
        lastError instanceof Error
          ? lastError
          : new Error('OpenClash 控制器不可访问')
      );
    };

    if (force) return probe();
    this.openClashControllerBasePromise = probe().finally(() => {
      this.openClashControllerBasePromise = undefined;
    });
    return this.openClashControllerBasePromise;
  }

  private async readOpenClashController(config: JsonRecord) {
    const firstAt = Date.now();
    const [controllerConfigR, firstConnectionsR, controllerVersionR, latencyR] =
      await Promise.allSettled([
      this.openClashControllerRequest<JsonRecord>(config, '/configs'),
      this.openClashControllerRequest<JsonRecord>(config, '/connections'),
      this.openClashControllerRequest<JsonRecord>(config, '/version'),
      this.openClashControllerRequest<JsonRecord>(
        config,
        '/proxies/GLOBAL/delay?url=http%3A%2F%2Fwww.gstatic.com%2Fgenerate_204&timeout=3000',
      ),
    ]);
    const controllerConfig = settledValue(controllerConfigR, {});
    const firstConnections = settledValue(firstConnectionsR, {});
    const controllerVersion = settledValue(controllerVersionR, {});
    const latency = settledValue(latencyR, {});
    if (
      controllerConfigR.status === 'rejected' &&
      firstConnectionsR.status === 'rejected' &&
      controllerVersionR.status === 'rejected'
    ) {
      throw new Error('OpenClash 控制器不可访问');
    }
    await delay(700);
    const secondConnections = await this.openClashControllerRequest<JsonRecord>(
      config,
      '/connections',
    );
    const elapsed = Math.max((Date.now() - firstAt) / 1000, 0.1);
    const firstDown = controllerBytes(firstConnections, 'downloadTotal');
    const secondDown = controllerBytes(secondConnections, 'downloadTotal');
    const firstUp = controllerBytes(firstConnections, 'uploadTotal');
    const secondUp = controllerBytes(secondConnections, 'uploadTotal');
    return {
      config: controllerConfig,
      version: controllerVersion.version
        ? String(controllerVersion.version)
        : undefined,
      downloadBytesPerSecond:
        firstDown != null && secondDown != null
          ? Math.max(0, (secondDown - firstDown) / elapsed)
          : undefined,
      uploadBytesPerSecond:
        firstUp != null && secondUp != null
          ? Math.max(0, (secondUp - firstUp) / elapsed)
          : undefined,
      uploadTotalBytes: secondUp,
      downloadTotalBytes: secondDown,
      connections: Array.isArray(secondConnections.connections)
        ? secondConnections.connections.length
        : undefined,
      latencyMs:
        Number.isFinite(Number(latency.delay)) && Number(latency.delay) > 0
          ? Math.round(Number(latency.delay))
          : undefined,
    };
  }

  private async getOpenClashConfig(): Promise<{
    values: JsonRecord;
    config: JsonRecord;
  }> {
    if (!this.rpc) throw new Error('路由器连接已断开');
    const result = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'openclash',
    });
    const values = uciValues(result);
    return {
      values,
      config: values.config ?? firstSection(values, 'openclash') ?? {},
    };
  }

  async openClashAction(action: 'start' | 'stop' | 'restart'): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoOpenClash.running = action !== 'stop';
      demoOpenClashSettings.running = demoOpenClash.running;
      return;
    }
    // LuCI 会同步执行 init 脚本，重启可能超过一分钟；超时后以读回状态为准。
    let commandError: unknown;
    try {
      await this.openClashLuci('action', { action }, 90000);
    } catch (reason) {
      commandError = reason;
    }
    const expectedRunning = action !== 'stop';
    if (await this.waitForOpenClash(expectedRunning)) return;
    if (commandError instanceof Error) throw commandError;
    throw new Error(
      expectedRunning
        ? '启动命令已执行，但核心尚未进入运行状态，请查看插件日志'
        : '停止命令已执行，但核心仍在运行',
    );
  }

  private async waitForOpenClash(expectedRunning: boolean): Promise<boolean> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await delay(attempt === 0 ? 300 : 1500);
      const snapshot = await this.getOpenClash().catch(() => null);
      if (snapshot?.running === expectedRunning) return true;
    }
    return false;
  }

  private async clash<T = JsonRecord>(
    path: string,
    method = 'GET',
    body?: JsonRecord,
    timeoutMs?: number,
  ): Promise<T> {
    if (
      !this.openClashControllerAuth ||
      this.openClashControllerAuth.expiresAt < Date.now()
    ) {
      const [{ config }, connStatus] = await Promise.all([
        this.getOpenClashConfig(),
        this.getOpenClashConnectionStatus().catch(() => ({}) as JsonRecord),
      ]);
      this.openClashControllerAuth = {
        expiresAt: Date.now() + 60000,
        config: openClashControllerConfig(config, connStatus),
      };
    }
    try {
      return await this.openClashControllerRequest<T>(
        this.openClashControllerAuth.config,
        path,
        method,
        body,
        timeoutMs,
      );
    } catch (reason) {
      this.openClashControllerAuth = undefined;
      if (reason instanceof RouterRpcError && reason.status != null) throw reason;
      throw new Error(
        'OpenClash 控制器不可访问，请确认核心正在运行，且手机可以直接访问控制器端口',
      );
    }
  }

  async setOpenClashMode(mode: ClashMode): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoOpenClash.mode = mode;
      return;
    }
    await this.openClashLuci('switch_rule_mode', { rule_mode: mode });
    const { config } = await this.getOpenClashConfig();
    if (config.proxy_mode !== mode) {
      throw new Error('代理模式未能正确写入路由器');
    }
  }

  async flushOpenClashDns(): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) return;
    await Promise.all([
      this.clash('/cache/fakeip/flush', 'POST'),
      this.clash('/cache/dns/flush', 'POST'),
    ]);
  }

  async reloadOpenClashFirewall(): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) return;
    await this.openClashLuci('reload_firewall');
  }

  async getOpenClashGroups(): Promise<OpenClashProxyGroup[]> {
    if (this.mode === 'demo' || !this.rpc) {
      return demoOpenClashGroups.map((group) => ({ ...group }));
    }
    const [proxies, providers] = await Promise.all([
      this.clash('/proxies', 'GET', undefined, 10000),
      this.clash('/providers/proxies', 'GET', undefined, 10000).catch(
        () => ({}) as JsonRecord,
      ),
    ]);
    return parseProxyGroups(proxies, providers);
  }

  async selectOpenClashNode(group: string, node: string): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const target = demoOpenClashGroups.find((item) => item.name === group);
      if (target) target.now = node;
      return;
    }
    const path = `/proxies/${encodeURIComponent(group)}`;
    await this.clash(path, 'PUT', { name: node });
    const saved = await this.clash(path);
    if (saved.now !== node) throw new Error('节点切换已提交，但读回结果不一致');
  }

  /** 返回节点延迟；未出现在结果中的节点表示超时。 */
  async testOpenClashGroup(
    group: OpenClashProxyGroup,
  ): Promise<Record<string, number>> {
    if (this.mode === 'demo' || !this.rpc) {
      return Object.fromEntries(
        group.nodes.map((node) => [node.name, node.delayMs ?? 12]),
      );
    }
    const url = encodeURIComponent(group.testUrl || defaultDelayTestUrl);
    return this.clash<Record<string, number>>(
      `/group/${encodeURIComponent(group.name)}/delay?url=${url}&timeout=5000`,
      'GET',
      undefined,
      20000,
    );
  }

  async getOpenClashConnections(): Promise<OpenClashConnection[]> {
    if (this.mode === 'demo' || !this.rpc) return [...demoOpenClashConnections];
    return parseConnections(await this.clash('/connections'));
  }

  /** 不传 id 时关闭全部连接。 */
  async closeOpenClashConnections(id?: string): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const index = demoOpenClashConnections.findIndex((item) => item.id === id);
      if (id == null) demoOpenClashConnections.length = 0;
      else if (index >= 0) demoOpenClashConnections.splice(index, 1);
      return;
    }
    await this.clash(
      id == null ? '/connections' : `/connections/${encodeURIComponent(id)}`,
      'DELETE',
    );
  }

  async getOpenClashConfigs(): Promise<OpenClashConfigs> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        files: demoOpenClashConfigs.files.map((file) => ({ ...file })),
        providers: demoOpenClashConfigs.providers,
      };
    }
    const [list, { values, config }, proxyR, ruleR] = await Promise.all([
      this.openClashLuci('config_file_list'),
      this.getOpenClashConfig(),
      this.clash('/providers/proxies', 'GET', undefined, 10000).catch(() => null),
      this.clash('/providers/rules', 'GET', undefined, 10000).catch(() => null),
    ]);
    if (!('config_files' in list)) {
      throw new Error('无法读取 OpenClash 配置文件列表');
    }
    const current = String(list.current_config || config.config_path || '');
    return {
      files: (Array.isArray(list.config_files) ? list.config_files : []).map(
        (file: JsonRecord) => ({
          name: String(file.name),
          sizeBytes: Number(file.size) || undefined,
          modifiedAt: Number(file.mtime) * 1000 || undefined,
          active: file.path === current,
          subscribed: openClashSubscribed(values, String(file.name)),
        }),
      ),
      providers:
        proxyR || ruleR
          ? [
              ...parseProviders(proxyR ?? {}, 'proxy'),
              ...parseProviders(ruleR ?? {}, 'rule'),
            ]
          : null,
    };
  }

  /** 切换配置会启用 OpenClash 并在后台重启核心。 */
  async switchOpenClashConfig(name: string): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoOpenClashConfigs.files.forEach((file) => {
        file.active = file.name === name;
      });
      demoOpenClash.activeConfig = name;
      return;
    }
    const result = await this.openClashLuci('switch_config', { config_name: name });
    if (result.status !== 'success') throw new Error('路由器拒绝切换配置文件');
    const { config } = await this.getOpenClashConfig();
    if (String(config.config_path ?? '').split('/').pop() !== name) {
      throw new Error('配置切换已提交，但读回结果不一致');
    }
  }

  /** 返回配置文件是否发生变化；脚本不会报告“下载失败”与“内容未变”的区别。 */
  async updateOpenClashConfig(filename: string): Promise<boolean> {
    if (this.mode === 'demo' || !this.rpc) return true;
    const modifiedAt = async () => {
      const list = await this.openClashLuci('config_file_list');
      const files: JsonRecord[] = Array.isArray(list.config_files)
        ? list.config_files
        : [];
      return files.find((file) => file.name === filename)?.mtime;
    };
    const before = await modifiedAt();
    // openclash.sh 按订阅名匹配，带后缀的文件名会被静默跳过。
    const result = await this.openClashLuci(
      'update_config',
      { filename: filename.replace(/\.ya?ml$/i, '') },
      120000,
    );
    if (result.status !== 'success') throw new Error('OpenClash 订阅更新失败');
    return (await modifiedAt()) !== before;
  }

  async getOpenClashSubscriptionUsage(
    filename: string,
  ): Promise<OpenClashSubscriptionUsage[]> {
    if (this.mode === 'demo' || !this.rpc) {
      return [{ used: '32.0 GB', total: '200.0 GB', expire: '2027-03-25 00:00:00' }];
    }
    // 返回值中的 url_result 含订阅地址，只取用量字段。
    const result = await this.openClashLuci(
      'sub_info_get',
      { filename: filename.replace(/\.ya?ml$/i, '') },
      40000,
    );
    const text = (value: unknown) =>
      value == null || value === 'null' ? undefined : String(value);
    return (Array.isArray(result.providers) ? result.providers : []).map(
      (item: JsonRecord) => ({
        name: text(item.provider_name),
        used: text(item.used),
        total: text(item.total),
        expire: text(item.expire),
      }),
    );
  }

  async updateOpenClashProvider(provider: OpenClashProvider): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      provider.updatedAt = Date.now();
      return;
    }
    const kind = provider.kind === 'proxy' ? 'proxies' : 'rules';
    await this.clash(
      `/providers/${kind}/${encodeURIComponent(provider.name)}`,
      'PUT',
      undefined,
      60000,
    );
  }

  async getOpenClashSettings(): Promise<OpenClashSettings> {
    if (this.mode === 'demo' || !this.rpc) return { ...demoOpenClashSettings };
    const [{ config }, core] = await Promise.all([
      this.getOpenClashConfig(),
      this.clash('/configs').catch(() => null),
    ]);
    const chinaRoute = String(config.china_ip_route ?? '0');
    const level = String(core?.['log-level'] ?? '') as OpenClashLogLevel;
    return {
      running: Boolean(core),
      operationMode: String(config.operation_mode || 'fake-ip'),
      runMode: parseRunMode(config.en_mode),
      metaSniffer: config.enable_meta_sniffer === '1',
      respectRules: config.enable_respect_rules === '1',
      streamUnlock: config.stream_auto_select === '1',
      chinaRoute: chinaRoute === '1' || chinaRoute === '2' ? chinaRoute : '0',
      logLevel: openClashLogLevels.includes(level) ? level : undefined,
    };
  }

  /** 核心运行时会同步重启 OpenClash。 */
  async setOpenClashRunMode(runMode: OpenClashRunMode): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoOpenClashSettings.runMode = runMode;
      return;
    }
    await this.confirmOpenClashSetting(
      this.openClashLuci(
        'switch_run_mode',
        { run_mode: runMode === 'normal' ? '' : `-${runMode}` },
        90000,
      ),
      (config) => parseRunMode(config.en_mode) === runMode,
    );
  }

  async setOpenClashSetting(
    setting: OpenClashSettingKey,
    value: '0' | '1' | '2',
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      if (setting === 'oversea') demoOpenClashSettings.chinaRoute = value;
      if (setting === 'meta_sniffer') demoOpenClashSettings.metaSniffer = value === '1';
      if (setting === 'respect_rules') demoOpenClashSettings.respectRules = value === '1';
      if (setting === 'stream_unlock') demoOpenClashSettings.streamUnlock = value === '1';
      return;
    }
    const field = {
      meta_sniffer: 'enable_meta_sniffer',
      respect_rules: 'enable_respect_rules',
      oversea: 'china_ip_route',
      stream_unlock: 'stream_auto_select',
    }[setting];
    await this.confirmOpenClashSetting(
      this.openClashLuci('switch_oc_setting', { setting, value }, 90000),
      (config) => String(config[field] ?? '0') === value,
    );
  }

  /** HTTP 错误直接上报；仅在请求超时等断线情况下以 UCI 读回结果为准。 */
  private async confirmOpenClashSetting(
    request: Promise<unknown>,
    matches: (config: JsonRecord) => boolean,
  ): Promise<void> {
    let requestError: unknown;
    try {
      await request;
    } catch (reason) {
      if (reason instanceof RouterRpcError && reason.status != null) throw reason;
      requestError = reason;
    }
    const { config } = await this.getOpenClashConfig();
    if (matches(config)) return;
    throw requestError instanceof Error
      ? requestError
      : new Error('设置未能正确写入路由器');
  }

  /** 只影响正在运行的核心，重启后恢复配置文件中的级别。 */
  async setOpenClashLogLevel(level: OpenClashLogLevel): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoOpenClashSettings.logLevel = level;
      return;
    }
    await this.clash('/configs', 'PATCH', { 'log-level': level });
    const saved = await this.clash('/configs');
    if (saved['log-level'] !== level) throw new Error('日志级别未能生效');
  }

  async getOpenClashLogs(): Promise<OpenClashLogs> {
    if (this.mode === 'demo' || !this.rpc) return demoOpenClashLogs;
    const result = await this.openClashLuci(
      'refresh_log',
      { log_len: '0', core_refresh: 'true' },
      30000,
    );
    if (!('oc_log' in result)) throw new Error('无法读取 OpenClash 日志');
    return {
      plugin: parseOpenClashLog(result.oc_log),
      core: parseOpenClashLog(result.core_log),
    };
  }

  async getOpenClashDashboard(): Promise<OpenClashDashboard> {
    if (this.mode === 'demo' || !this.rpc) return { state: 'stopped' };
    const [dashboards, { config }, connStatus] = await Promise.all([
      this.openClashLuci('dashboard_type'),
      this.getOpenClashConfig(),
      this.getOpenClashConnectionStatus().catch(() => ({}) as JsonRecord),
    ]);
    if (typeof dashboards.metacubexd !== 'boolean') {
      throw new Error('无法读取 OpenClash 的管理面板安装状态');
    }
    if (!dashboards.metacubexd) return { state: 'missing' };

    const controllerConfig = openClashControllerConfig(config, connStatus);
    const lanAddress = String(connStatus.daip ?? '').trim();
    if (lanAddress) this.openClashLanAddress = lanAddress;
    let base: string;
    try {
      // 强制重新探测，避免手机切换网络后仍使用已失效的地址。
      base = await this.resolveOpenClashControllerBase(controllerConfig, true);
    } catch (reason) {
      const toolbar = await this.openClashLuci('toolbar_show').catch(() => null);
      if (toolbar && !(Number(toolbar.mem) > 0)) return { state: 'stopped' };
      const detail = reason instanceof Error ? reason.message : '控制器不可访问';
      throw new Error(
        `${detail}。手机需要能直接访问路由器的 OpenClash 控制器端口。`,
      );
    }
    const target = new URL(base);
    const https = target.protocol === 'https:';
    const query = [
      ['hostname', target.hostname],
      ['port', target.port || (https ? '443' : '80')],
      ['secret', String(controllerConfig.dashboard_password ?? '')],
      [https ? 'https' : 'http', '1'],
    ]
      .filter(([, value]) => value)
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join('&');
    return {
      state: 'ready',
      origin: base,
      url: `${base}/ui/metacubexd/#/setup?${query}`,
    };
  }

  /** OpenAppFilter 7.x 的统一入口：ubus fwx.common { api, data }。 */
  private async callAppFilter(
    api: string,
    data: JsonRecord = {},
  ): Promise<JsonRecord> {
    if (!this.rpc) throw new Error('路由器连接已断开');
    const result = await this.rpc.call<JsonRecord>(
      'fwx',
      'common',
      {
        api,
        data,
        // class_list 会校验该字段，与 LuCI 源码保持一致。
        ...(api === 'class_list' ? { CopyRight: 'www.fanchmwrt.com' } : {}),
      },
      15000,
    );
    if (Number(result.code) !== 2000) {
      throw new Error(`OpenAppFilter 接口 ${api} 执行失败`);
    }
    return result.data ?? {};
  }

  private async getAppFilterAvailability(): Promise<AppFilterAvailability> {
    const [current, legacy] = await Promise.allSettled([
      this.rpc!.call('uci', 'get', { config: 'fwx' }),
      this.rpc!.call('uci', 'get', { config: 'appfilter' }),
    ]);
    if (current.status === 'fulfilled') return 'ready';
    return legacy.status === 'fulfilled' ? 'outdated' : 'missing';
  }

  private async getAppFilterRules(
    kind: AppFilterRuleKind,
  ): Promise<{ rules: AppFilterRule[]; deviceTime?: string }> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        rules: demoAppFilter[kind].rules,
        deviceTime: demoAppFilter.deviceTime,
      };
    }
    const data = await this.callAppFilter(appFilterApis[kind].list);
    return {
      rules: (Array.isArray(data.list) ? data.list : []).map(
        (rule: JsonRecord) => parseAppFilterRule(kind, rule),
      ),
      deviceTime: data.device_time ? String(data.device_time) : undefined,
    };
  }

  async getAppFilter(): Promise<AppFilterSnapshot> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        ...demoAppFilter,
        app: { ...demoAppFilter.app },
        access: { ...demoAppFilter.access },
      };
    }
    const loadGroup = async (kind: AppFilterRuleKind) => {
      const [status, list] = await Promise.all([
        this.callAppFilter(appFilterApis[kind].getEnabled),
        this.getAppFilterRules(kind),
      ]);
      const group: AppFilterGroup = {
        enabled: Number(status.enable) === 1,
        rules: list.rules,
      };
      return { group, deviceTime: list.deviceTime };
    };

    let app: Awaited<ReturnType<typeof loadGroup>>;
    let access: Awaited<ReturnType<typeof loadGroup>>;
    try {
      [app, access] = await Promise.all([loadGroup('app'), loadGroup('access')]);
    } catch (reason) {
      const availability = await this.getAppFilterAvailability();
      if (availability === 'ready') throw reason;
      const empty: AppFilterGroup = { enabled: false, rules: [] };
      return { availability, running: false, app: empty, access: empty };
    }

    const [featureR, serviceR, versionR] = await Promise.allSettled([
      this.callAppFilter('get_feature_info'),
      this.rpc.call<JsonRecord>('service', 'list', { name: 'appfilter' }),
      this.rpc.call<JsonRecord>('file', 'read', { path: '/etc/oaf_version' }),
    ]);
    const feature = settledValue(featureR, {});
    return {
      availability: 'ready',
      running: serviceRunning(settledValue(serviceR, {}).appfilter?.instances),
      version:
        String(settledValue(versionR, {}).data ?? '').trim() || undefined,
      featureVersion: feature.version ? String(feature.version) : undefined,
      appCount: Number(feature.app_count) || undefined,
      deviceTime: app.deviceTime ?? access.deviceTime,
      app: app.group,
      access: access.group,
    };
  }

  async getAppFilterCategories(): Promise<AppFilterCategory[]> {
    if (this.mode === 'demo' || !this.rpc) return demoAppFilterCategories;
    const data = await this.callAppFilter('class_list');
    return parseAppFilterCategories(data.class_list);
  }

  async getAppFilterUsers(): Promise<AppFilterUser[]> {
    if (this.mode === 'demo' || !this.rpc) return demoAppFilterUsers;
    const data = await this.callAppFilter('get_all_users', { flag: 2, page: 0 });
    return (Array.isArray(data.list) ? data.list : []).map(parseAppFilterUser);
  }

  async getAppFilterRule(
    kind: AppFilterRuleKind,
    id: number,
  ): Promise<AppFilterRule> {
    const { rules } = await this.getAppFilterRules(kind);
    const rule = rules.find((item) => item.id === id);
    if (!rule) throw new Error('规则不存在，可能已在路由器上被删除');
    return rule;
  }

  async setAppFilterEnabled(
    kind: AppFilterRuleKind,
    enabled: boolean,
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoAppFilter[kind] = { ...demoAppFilter[kind], enabled };
      return;
    }
    const api = appFilterApis[kind];
    await this.callAppFilter(api.setEnabled, { enable: enabled ? 1 : 0 });
    const status = await this.callAppFilter(api.getEnabled);
    if ((Number(status.enable) === 1) !== enabled) {
      throw new Error('开关已提交，但读回状态不一致');
    }
  }

  async saveAppFilterRule(input: AppFilterRule): Promise<void> {
    const rule = validateAppFilterRule(input);
    const demo = this.mode === 'demo' || !this.rpc;
    const { rules: before } = await this.getAppFilterRules(rule.kind);
    if (rule.id == null && before.length >= maxAppFilterRules) {
      throw new Error(`最多只能创建 ${maxAppFilterRules} 条规则`);
    }
    if (rule.id != null && !before.some((item) => item.id === rule.id)) {
      throw new Error('规则不存在，可能已在路由器上被删除');
    }
    if (demo) {
      demoAppFilter[rule.kind] = {
        ...demoAppFilter[rule.kind],
        rules:
          rule.id == null
            ? [...before, { ...rule, id: Date.now() }]
            : before.map((item) => (item.id === rule.id ? rule : item)),
      };
      return;
    }

    const api = appFilterApis[rule.kind];
    const payload =
      rule.kind === 'app' ? appFilterRulePayload(rule) : accessRulePayload(rule);
    await this.callAppFilter(rule.id == null ? api.add : api.update, payload);

    const { rules: after } = await this.getAppFilterRules(rule.kind);
    const saved =
      rule.id == null
        ? after.find((item) => !before.some((old) => old.id === item.id))
        : after.find((item) => item.id === rule.id);
    // 用同一序列化结果比较，忽略应用 ID 顺序和区间写法的差异。
    const comparable = (value: AppFilterRule) =>
      JSON.stringify(
        value.kind === 'app'
          ? appFilterRulePayload({ ...value, id: undefined })
          : accessRulePayload({ ...value, id: undefined }),
      );
    if (!saved || comparable(saved) !== comparable(rule)) {
      throw new Error('规则已提交，但读回内容不一致，请刷新后确认');
    }
  }

  async deleteAppFilterRule(
    kind: AppFilterRuleKind,
    id: number,
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoAppFilter[kind] = {
        ...demoAppFilter[kind],
        rules: demoAppFilter[kind].rules.filter((rule) => rule.id !== id),
      };
      return;
    }
    await this.callAppFilter(appFilterApis[kind].remove, { id });
    const { rules } = await this.getAppFilterRules(kind);
    if (rules.some((rule) => rule.id === id)) {
      throw new Error('删除命令已提交，但规则仍然存在');
    }
  }

  async getAppFilterWhitelist(
    kind: AppFilterRuleKind,
  ): Promise<AppFilterWhitelist> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        entries: demoAppFilterWhitelists[kind],
        users: demoAppFilterUsers,
      };
    }
    const [data, users] = await Promise.all([
      this.callAppFilter(appFilterApis[kind].listWhitelist),
      this.getAppFilterUsers(),
    ]);
    const known = new Map(users.map((user) => [user.mac.toUpperCase(), user]));
    return {
      entries: (Array.isArray(data.list) ? data.list : []).map(
        (item: JsonRecord) => {
          const entry = parseAppFilterUser(item);
          const user = known.get(entry.mac.toUpperCase());
          // 保留名单中的原始 MAC 写法：后端删除时区分大小写。
          return user ? { ...user, mac: entry.mac } : entry;
        },
      ),
      users,
    };
  }

  async setAppFilterWhitelisted(
    kind: AppFilterRuleKind,
    mac: string,
    whitelisted: boolean,
  ): Promise<void> {
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) {
      throw new Error('设备 MAC 地址无效');
    }
    const { entries, users } = await this.getAppFilterWhitelist(kind);
    const matches = entries.filter(
      (entry) => entry.mac.toUpperCase() === mac.toUpperCase(),
    );
    if (this.mode === 'demo' || !this.rpc) {
      demoAppFilterWhitelists[kind] = whitelisted
        ? [
            ...entries,
            ...users.filter((user) => user.mac === mac && !matches.length),
          ]
        : entries.filter((entry) => !matches.includes(entry));
      return;
    }
    const api = appFilterApis[kind];
    if (whitelisted) {
      if (!matches.length) {
        await this.callAppFilter(api.addWhitelist, { mac_list: [mac] });
      }
    } else {
      for (const entry of matches) {
        await this.callAppFilter(api.removeWhitelist, { mac: entry.mac });
      }
    }
    const next = await this.callAppFilter(api.listWhitelist);
    const present = (Array.isArray(next.list) ? next.list : []).some(
      (item: JsonRecord) =>
        String(item.mac ?? '').toUpperCase() === mac.toUpperCase(),
    );
    if (present !== whitelisted) {
      throw new Error('白名单已提交，但读回状态不一致');
    }
  }

  async runDiagnostics(): Promise<DiagnosticsSnapshot> {
    const checkedAt = Date.now();
    if (this.mode === 'demo' || !this.rpc) {
      return {
        checkedAt,
        latencyMs: 18,
        checks: [
          { id: 'rpc', title: '路由器 RPC', detail: '认证与调用正常', status: 'pass' },
          { id: 'wan', title: 'WAN 接口', detail: '接口已连接', status: 'pass' },
          { id: 'dns', title: 'DNS 解析', detail: 'openwrt.org 解析成功', status: 'pass' },
          { id: 'internet', title: '互联网访问', detail: '1.1.1.1 · 18 ms', status: 'pass', latencyMs: 18 },
          { id: 'proxy', title: 'OpenClash', detail: '核心与控制器正常', status: 'pass' },
        ],
      };
    }
    const [dashboardR, pingR, dnsR] = await Promise.allSettled([
      this.getDashboard(),
      this.pingInternet(2),
      this.rpc.exec('/usr/bin/nslookup', ['openwrt.org']),
    ]);
    const dashboard = dashboardR.status === 'fulfilled' ? dashboardR.value : null;
    const ping = settledValue(pingR, { code: 1, stdout: '', stderr: '', host: '' });
    const dns = settledValue(dnsR, { code: 1, stdout: '', stderr: '' });
    const pingMatch = ping.stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);
    const latencyMs = pingMatch ? Math.round(Number(pingMatch[1])) : undefined;
    const openClash = dashboard?.capabilities.openClash
      ? await this.getOpenClash().catch(() => null)
      : null;
    return {
      checkedAt,
      latencyMs,
      checks: [
        {
          id: 'rpc',
          title: '路由器 RPC',
          detail: dashboard ? '认证与系统信息读取正常' : '无法读取路由器系统信息',
          status: dashboard ? 'pass' : 'fail',
        },
        {
          id: 'wan',
          title: dashboard?.uplinkViaLan ? '上行网络' : 'WAN 接口',
          detail: dashboard?.wanConnected
            ? `${dashboard.wanAddress || '接口已连接'}${
                dashboard.uplinkViaLan ? ' · 经 LAN 网关上网' : ''
              }`
            : 'WAN 接口未连接',
          status: dashboard?.wanConnected ? 'pass' : 'fail',
        },
        {
          id: 'dns',
          title: 'DNS 解析',
          detail: dns.code === 0 ? 'openwrt.org 解析成功' : dns.stderr || '解析失败',
          status: dns.code === 0 ? 'pass' : 'fail',
        },
        {
          id: 'internet',
          title: '互联网访问',
          detail:
            ping.code === 0
              ? `${ping.host}${latencyMs == null ? '' : ` · ${latencyMs} ms`}`
              : pingR.status === 'rejected' && pingR.reason instanceof Error
                ? pingR.reason.message
                : ping.stderr || `${internetProbeHosts.join('、')} 未响应 ping${
                    dns.code === 0 ? '，但 DNS 正常，可能是 ICMP 被屏蔽' : ''
                  }`,
          // 部分线路会屏蔽 ICMP；DNS 正常时不能据此判定断网。
          status:
            ping.code === 0 ? 'pass' : dns.code === 0 ? 'warning' : 'fail',
          latencyMs,
        },
        {
          id: 'proxy',
          title: 'OpenClash',
          detail: !dashboard?.capabilities.openClash
            ? '当前固件未安装，不参与诊断'
            : openClash?.running && openClash.controllerReachable
              ? '核心运行且控制器可访问'
              : openClash?.running
                ? '核心运行，但控制器不可访问'
                : '服务当前已停止',
          status: !dashboard?.capabilities.openClash
            ? 'pass'
            : openClash?.running && openClash.controllerReachable
              ? 'pass'
              : 'warning',
        },
      ],
    };
  }

  async getTimeControl(): Promise<TimeControlSnapshot> {
    if (this.mode === 'demo' || !this.rpc) return demoTimeControl;
    const [configR, processR, blockedR, quotaR, logR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('uci', 'get', { config: 'timecontrol' }),
      this.rpc.exec('/bin/ps', ['w']),
      this.rpc.call<JsonRecord>('file', 'read', {
        path: '/var/timecontrol.idlist',
      }),
      this.rpc.exec('/usr/bin/timecontrol-quota', ['status-json']),
      this.rpc.call<JsonRecord>('file', 'read', {
        path: '/var/log/timecontrol.log',
        limit: 8192,
      }),
    ]);
    if (configR.status === 'rejected') {
      return {
        installed: false,
        running: false,
        chain: 'forward',
        quotaResetHour: 0,
        rules: [],
      };
    }
    const values = uciValues(configR.value);
    const global = firstSection(values, 'timecontrol') ?? {};
    const blockedIndexes = new Set(
      String(settledValue(blockedR, {}).data ?? '')
        .split(/\s+/)
        .map((value) => value.replace(/!/g, ''))
        .filter(Boolean),
    );
    const quotaRaw = settledValue(quotaR, { code: 1, stdout: '', stderr: '' });
    let quota: JsonRecord = {};
    try {
      if (quotaRaw.code === 0) quota = JSON.parse(quotaRaw.stdout);
    } catch {
      quota = {};
    }
    const rules = Object.entries(values)
      .filter(([, value]: [string, any]) => value?.['.type'] === 'device')
      .map(([section, value]: [string, any], index): TimeControlRule => {
        const uid = value.uid;
        const quotaState = uid ? quota.devices?.[uid] : undefined;
        return {
          section,
          uid,
          comment: value.comment || value.mac || `设备 ${index + 1}`,
          mac: String(value.mac || '').toUpperCase(),
          enabled: String(value.enable ?? '1') === '1',
          timeStart: value.timestart || '00:00',
          timeEnd: value.timeend || '23:59',
          week: normalizeWeek(value.week),
          quotaEnabled: String(value.quota_enabled ?? '0') === '1',
          quotaMinutes: Number(value.quota_minutes ?? 120),
          quotaUsedMinutes: quotaState?.used_minutes,
          blocked:
            blockedIndexes.has(String(index)) ||
            blockedIndexes.has(section) ||
            Boolean(quotaState?.exhausted),
          online: quotaState ? Boolean(quotaState.online) : undefined,
        };
      });
    const processText =
      processR.status === 'fulfilled' ? processR.value.stdout : '';
    const logText = String(settledValue(logR, {}).data ?? '');
    return {
      installed: true,
      running: processText.includes('timecontrolctrl'),
      chain: global.chain === 'input' ? 'input' : 'forward',
      quotaResetHour: Number(global.quota_reset_hour ?? 0),
      nextReset: quota.next_reset,
      rules,
      logTail: logText.split('\n').slice(-20).join('\n').trim(),
    };
  }

  async saveTimeControlRule(draft: TimeControlRuleDraft): Promise<string> {
    if (this.mode === 'demo' || !this.rpc) {
      const section = draft.section ?? `demo-${Date.now()}`;
      const index = demoTimeControl.rules.findIndex((rule) => rule.section === section);
      const value: TimeControlRule = {
        ...draft,
        section,
        uid: draft.uid ?? `device-${Date.now()}`,
        quotaUsedMinutes: 0,
        blocked: false,
      };
      if (index >= 0) demoTimeControl.rules[index] = value;
      else demoTimeControl.rules.push(value);
      demoTimeControl.running = demoTimeControl.rules.some((rule) => rule.enabled);
      return section;
    }
    let section = draft.section;
    if (!section) {
      const result = await this.rpc.call<{ section: string }>('uci', 'add', {
        config: 'timecontrol',
        type: 'device',
        name: `app_${Date.now()}`,
      });
      section = result.section;
    }
    if (!section) throw new Error('无法创建 TimeControl 规则');
    const week =
      draft.week.length === 7
        ? '0'
        : [...draft.week].sort((a, b) => a - b).join(',');
    await this.rpc.call('uci', 'set', {
      config: 'timecontrol',
      section,
      values: {
        comment: draft.comment,
        mac: draft.mac.toUpperCase(),
        enable: draft.enabled ? '1' : '0',
        timestart: draft.timeStart,
        timeend: draft.timeEnd,
        week,
        quota_enabled: draft.quotaEnabled ? '1' : '0',
        quota_minutes: String(draft.quotaMinutes),
        uid: draft.uid || `dev_${Math.random().toString(36).slice(2, 10)}`,
      },
    });
    await this.applyTimeControl();
    const saved = await this.getTimeControlValues();
    const savedRule = saved[section];
    if (
      !savedRule ||
      savedRule.mac !== draft.mac.toUpperCase() ||
      savedRule.enable !== (draft.enabled ? '1' : '0')
    ) {
      throw new Error('TimeControl 规则未能写入路由器');
    }
    return section;
  }

  async setTimeControlRuleEnabled(
    section: string,
    enabled: boolean,
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const rule = demoTimeControl.rules.find((item) => item.section === section);
      if (rule) rule.enabled = enabled;
      demoTimeControl.running = demoTimeControl.rules.some((item) => item.enabled);
      return;
    }
    await this.rpc.call('uci', 'set', {
      config: 'timecontrol',
      section,
      values: { enable: enabled ? '1' : '0' },
    });
    await this.applyTimeControl();
    const saved = await this.getTimeControlValues();
    if (saved[section]?.enable !== (enabled ? '1' : '0')) {
      throw new Error('TimeControl 规则状态未能写入路由器');
    }
  }

  async deleteTimeControlRule(section: string): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const index = demoTimeControl.rules.findIndex((rule) => rule.section === section);
      if (index >= 0) demoTimeControl.rules.splice(index, 1);
      return;
    }
    await this.rpc.call('uci', 'delete', {
      config: 'timecontrol',
      section,
    });
    await this.applyTimeControl();
    const saved = await this.getTimeControlValues();
    if (saved[section]) throw new Error('TimeControl 规则仍然存在，删除未生效');
  }

  async setTimeControlGlobals(
    chain: 'forward' | 'input',
    quotaResetHour: number,
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoTimeControl.chain = chain;
      demoTimeControl.quotaResetHour = quotaResetHour;
      return;
    }
    const config = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'timecontrol',
    });
    const values = uciValues(config);
    const sectionEntry = Object.entries(values).find(
      ([, value]: [string, any]) => value?.['.type'] === 'timecontrol',
    );
    if (!sectionEntry) throw new Error('找不到 TimeControl 全局配置段');
    await this.rpc.call('uci', 'set', {
      config: 'timecontrol',
      section: sectionEntry[0],
      values: {
        chain,
        quota_reset_hour: String(quotaResetHour),
      },
    });
    await this.applyTimeControl();
    const saved = await this.getTimeControlValues();
    const savedGlobal = saved[sectionEntry[0]];
    if (
      savedGlobal?.chain !== chain ||
      savedGlobal?.quota_reset_hour !== String(quotaResetHour)
    ) {
      throw new Error('TimeControl 全局设置未能写入路由器');
    }
  }

  private async getTimeControlValues(): Promise<JsonRecord> {
    if (!this.rpc) return {};
    const result = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'timecontrol',
    });
    return uciValues(result);
  }

  private async applyTimeControl(): Promise<void> {
    if (!this.rpc) return;
    await this.rpc.call('uci', 'apply', {
      timeout: 10,
      rollback: false,
    });
    await delay(300);
  }

  async getDdns(): Promise<DdnsSnapshot> {
    if (this.mode === 'demo' || !this.rpc) return demoDdns;

    const [configR, statusR, daemonR, ddnsGoR, serviceR] =
      await Promise.allSettled([
        this.rpc.call<JsonRecord>('uci', 'get', { config: 'ddns' }),
        this.rpc.call<JsonRecord>('luci.ddns', 'get_services_status'),
        this.rpc.call<JsonRecord>('luci.ddns', 'get_ddns_state'),
        this.rpc.call<JsonRecord>('uci', 'get', { config: 'ddns-go' }),
        this.rpc.call<JsonRecord>('service', 'list'),
      ]);
    const ddnsInstalled = configR.status === 'fulfilled';
    const ddnsGoInstalled = ddnsGoR.status === 'fulfilled';
    if (!ddnsInstalled && !ddnsGoInstalled) {
      return {
        installed: false,
        daemonEnabled: false,
        services: [],
        ddnsGo: {
          installed: false,
          enabled: false,
          running: false,
          listen: '[::]:9876',
          updateIntervalSeconds: 300,
          webEnabled: false,
          insecure: false,
        },
      };
    }

    const values =
      configR.status === 'fulfilled' ? uciValues(configR.value) : {};
    const status = settledValue(statusR, {});
    const daemon = settledValue(daemonR, {});
    const services = Object.entries(values)
      .filter(([, value]: [string, any]) => value?.['.type'] === 'service')
      .map(([section, value]: [string, any]) => {
        const runtime = status[section] ?? {};
        return {
          section,
          domain: String(value.lookup_host || value.domain || section),
          provider: String(
            value.service_name ||
              (value.update_script ? '自定义脚本' : '自定义服务'),
          ),
          enabled: uciBoolean(value.enabled, true),
          running: Number(runtime.pid ?? 0) > 0,
          ipv6: uciBoolean(value.use_ipv6),
          ipSource: String(value.ip_source || 'network'),
          network:
            value.ip_source === 'interface'
              ? String(value.ip_interface || '')
              : value.ip_source === 'web'
                ? undefined
                : String(
                    value.ip_network ||
                      value.interface ||
                      (uciBoolean(value.use_ipv6) ? 'wan6' : 'wan'),
                  ),
          registeredIp: plainDdnsValue(runtime.ip),
          lastUpdate: plainDdnsValue(runtime.last_update),
          nextCheck: plainDdnsValue(runtime.next_check),
          nextUpdate: plainDdnsValue(runtime.next_update),
          checkInterval: Number(value.check_interval ?? 10),
          checkUnit: ddnsIntervalUnit(value.check_unit, 'minutes'),
          forceInterval: Number(value.force_interval ?? 72),
          forceUnit: ddnsIntervalUnit(value.force_unit, 'hours'),
          secure: uciBoolean(value.use_https),
        };
      });
    const ddnsGoValues =
      ddnsGoR.status === 'fulfilled' ? uciValues(ddnsGoR.value) : {};
    const ddnsGoConfig =
      (ddnsGoValues.config as JsonRecord | undefined) ??
      firstSection(ddnsGoValues, 'ddns-go') ??
      {};
    const serviceList = settledValue(serviceR, {});

    return {
      installed: ddnsInstalled || ddnsGoInstalled,
      daemonEnabled: uciBoolean(daemon._enabled),
      version: plainDdnsValue(daemon._version),
      servicesListUpdated: plainDdnsValue(daemon._services_list),
      services,
      ddnsGo: {
        installed: ddnsGoInstalled,
        enabled: uciBoolean(ddnsGoConfig.enabled),
        running: serviceRunning(serviceList['ddns-go']?.instances),
        listen: String(ddnsGoConfig.listen || '[::]:9876'),
        updateIntervalSeconds: Number(ddnsGoConfig.ttl ?? 300),
        webEnabled: !uciBoolean(ddnsGoConfig.noweb),
        insecure: uciBoolean(ddnsGoConfig.insecure),
      },
    };
  }

  async setDdnsDaemonEnabled(enabled: boolean): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoDdns.daemonEnabled = enabled;
      demoDdns.services.forEach((service) => {
        service.running = enabled && service.enabled;
      });
      return;
    }
    await this.rpc.call('luci', 'setInitAction', {
      name: 'ddns',
      action: enabled ? 'enable' : 'disable',
    });
    await this.rpc.call('luci', 'setInitAction', {
      name: 'ddns',
      action: enabled ? 'start' : 'stop',
    });
    await delay(400);
    const saved = await this.getDdns();
    if (saved.daemonEnabled !== enabled) {
      throw new Error('DDNS 自启动状态未能正确写入路由器');
    }
  }

  async setDdnsServiceEnabled(
    section: string,
    enabled: boolean,
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const service = demoDdns.services.find((item) => item.section === section);
      if (service) {
        service.enabled = enabled;
        service.running = enabled && demoDdns.daemonEnabled;
      }
      return;
    }
    await this.rpc.call('uci', 'set', {
      config: 'ddns',
      section,
      values: { enabled: enabled ? '1' : '0' },
    });
    await this.rpc.call('uci', 'commit', { config: 'ddns' });
    const daemon = await this.rpc
      .call<JsonRecord>('luci.ddns', 'get_ddns_state')
      .catch(() => ({} as JsonRecord));
    if (uciBoolean(daemon._enabled)) {
      await this.rpc.call('luci', 'setInitAction', {
        name: 'ddns',
        action: 'restart',
      });
    }
    await delay(400);
    const saved = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'ddns',
      section,
    });
    const value = uciValues(saved);
    const sectionValue =
      (value[section] as JsonRecord | undefined) ??
      (value['.type'] ? value : undefined);
    if (uciBoolean(sectionValue?.enabled, true) !== enabled) {
      throw new Error('DDNS 服务状态未能正确写入路由器');
    }
  }

  async refreshDdnsService(section: string): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const service = demoDdns.services.find((item) => item.section === section);
      if (service) service.lastUpdate = new Date().toLocaleString();
      return;
    }
    const result = await this.rpc.exec(
      '/usr/lib/ddns/dynamic_dns_lucihelper.sh',
      ['-S', section, '--', 'start'],
    );
    if (result.code !== 0) {
      throw new Error(result.stderr?.trim() || 'DDNS 立即更新失败');
    }
  }

  async getDdnsServiceLog(section: string): Promise<string> {
    if (this.mode === 'demo' || !this.rpc) {
      return `${new Date().toLocaleString()} ${section}: update completed`;
    }
    const result = await this.rpc.call<JsonRecord>(
      'luci.ddns',
      'get_services_log',
      { service_name: section },
    );
    return String(result.result ?? '')
      .split('\n')
      .slice(-80)
      .join('\n')
      .trim();
  }

  async setDdnsGoEnabled(enabled: boolean): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoDdns.ddnsGo.enabled = enabled;
      demoDdns.ddnsGo.running = enabled;
      return;
    }
    await this.rpc.call('uci', 'set', {
      config: 'ddns-go',
      section: 'config',
      values: { enabled: enabled ? '1' : '0' },
    });
    await this.rpc.call('uci', 'commit', { config: 'ddns-go' });
    await this.rpc.call('uci', 'apply', {
      timeout: 10,
      rollback: false,
    });
    await delay(500);
    const saved = await this.rpc.call<JsonRecord>('uci', 'get', {
      config: 'ddns-go',
      section: 'config',
    });
    const value = uciValues(saved);
    const config =
      (value.config as JsonRecord | undefined) ??
      (value['.type'] ? value : undefined);
    if (uciBoolean(config?.enabled) !== enabled) {
      throw new Error('DDNS-Go 状态未能正确写入路由器');
    }
  }

  async getUpnp(): Promise<UpnpSnapshot> {
    if (this.mode === 'demo' || !this.rpc) return demoUpnp;
    const [configR, statusR, serviceR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('uci', 'get', { config: 'upnpd' }),
      this.rpc.call<JsonRecord>('luci.upnp', 'get_status'),
      this.rpc.call<JsonRecord>('service', 'list', { name: 'miniupnpd' }),
    ]);
    if (configR.status === 'rejected') {
      return {
        installed: false,
        running: false,
        settings: {
          enabled: false,
          enableUpnp: false,
          enableNatPmp: false,
          secureMode: true,
        },
        mappings: [],
        aclRuleCount: 0,
      };
    }
    const values = uciValues(configR.value);
    const config =
      (values.config as JsonRecord | undefined) ??
      firstSection(values, 'upnpd') ??
      {};
    const rawRules = settledValue(statusR, {}).rules;
    const mappings = (Array.isArray(rawRules) ? rawRules : []).map(
      (rule: JsonRecord, index: number) => ({
        token: String(rule.num ?? rule.token ?? index + 1),
        clientName: rule.host_hint ? String(rule.host_hint) : undefined,
        clientAddress: String(rule.intaddr ?? ''),
        clientPort: Number(rule.intport ?? 0),
        externalPort: Number(rule.extport ?? 0),
        protocol: String(rule.proto ?? '').toUpperCase(),
        expiresSeconds:
          Number.isFinite(Number(rule.expires)) && Number(rule.expires) > 0
            ? Number(rule.expires)
            : undefined,
        description: rule.descr ? String(rule.descr) : undefined,
      }),
    );
    const serviceList = settledValue(serviceR, {});
    return {
      installed: true,
      running: serviceRunning(serviceList.miniupnpd?.instances),
      settings: {
        enabled: uciBoolean(config.enabled),
        enableUpnp: uciBoolean(config.enable_upnp, true),
        enableNatPmp: uciBoolean(config.enable_natpmp, true),
        secureMode: uciBoolean(config.secure_mode, true),
      },
      mappings,
      aclRuleCount: Object.values(values).filter(
        (value: any) => value?.['.type'] === 'perm_rule',
      ).length,
    };
  }

  async saveUpnpSettings(settings: UpnpSettings): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoUpnp.settings = { ...settings };
      demoUpnp.running = settings.enabled;
      return;
    }
    await this.rpc.call('uci', 'set', {
      config: 'upnpd',
      section: 'config',
      values: {
        enabled: settings.enabled ? '1' : '0',
        enable_upnp: settings.enableUpnp ? '1' : '0',
        enable_natpmp: settings.enableNatPmp ? '1' : '0',
        secure_mode: settings.secureMode ? '1' : '0',
      },
    });
    await this.rpc.call('uci', 'commit', { config: 'upnpd' });
    await this.rpc.call('luci', 'setInitAction', {
      name: 'miniupnpd',
      action: settings.enabled ? 'restart' : 'stop',
    });
    await delay(500);
    const saved = await this.getUpnp();
    if (
      saved.settings.enabled !== settings.enabled ||
      saved.settings.enableUpnp !== settings.enableUpnp ||
      saved.settings.enableNatPmp !== settings.enableNatPmp ||
      saved.settings.secureMode !== settings.secureMode
    ) {
      throw new Error('UPnP 设置未能正确写入路由器');
    }
  }

  async deleteUpnpMapping(mapping: UpnpSnapshot['mappings'][number]): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      const index = demoUpnp.mappings.findIndex(
        (item) => item.token === mapping.token,
      );
      if (index >= 0) demoUpnp.mappings.splice(index, 1);
      return;
    }
    const result = await this.rpc.call<JsonRecord>('luci.upnp', 'delete_rule', {
      token: mapping.token,
    });
    if (result.result !== 'OK') {
      throw new Error(String(result.result || 'UPnP 映射删除失败'));
    }
    await delay(500);
    const saved = await this.getUpnp();
    if (
      saved.mappings.some(
        (item) =>
          item.protocol === mapping.protocol &&
          item.externalPort === mapping.externalPort &&
          item.clientAddress === mapping.clientAddress &&
          item.clientPort === mapping.clientPort,
      )
    ) {
      throw new Error('端口映射仍然存在，请稍后刷新后重试');
    }
  }
}
