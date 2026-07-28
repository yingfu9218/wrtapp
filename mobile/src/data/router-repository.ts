import {
  demoDashboard,
  demoOpenClash,
  demoSystemLogs,
  demoSystemOverview,
  demoTimeControl,
  demoWifiEnvironment,
} from '@/data/demo';
import { UbusClient } from '@/lib/rpc/ubus-client';
import type {
  AppFilterTimeRule,
  AppFilterSnapshot,
  ClashMode,
  ConnectionMode,
  DashboardSnapshot,
  DiagnosticsSnapshot,
  OpenClashSnapshot,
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

function selectWanInterface(result: JsonRecord): JsonRecord {
  const interfaces = Array.isArray(result?.interface) ? result.interface : [];
  const candidates = interfaces.filter((item: JsonRecord) => {
    if (!item?.up || ['loopback', 'lan'].includes(String(item.interface))) return false;
    return (item.route ?? []).some(
      (route: JsonRecord) =>
        (route.target === '0.0.0.0' && Number(route.mask) === 0) ||
        (route.target === '::' && Number(route.mask) === 0),
    );
  });
  return (
    candidates.find((item: JsonRecord) => item.interface === 'wan') ??
    candidates.find((item: JsonRecord) => (item['ipv4-address'] ?? []).length > 0) ??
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
        installed: packages.ddns,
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
      this.rpc.exec('/bin/ping', ['-c', '1', '-W', '1', '1.1.1.1']),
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
    const ping = settledValue(pingR, { code: 1, stdout: '', stderr: '' });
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
    const configs = ['openclash', 'timecontrol', 'appfilter', 'turboacc', 'ddns'];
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
    await this.rpc.call('uci', 'commit', { config: 'wireless' });
    await this.rpc.call('network', 'reload');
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
    await this.rpc.call('uci', 'commit', { config: 'wireless' });
    await this.rpc.call('network', 'reload');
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
    const [boardR, infoR, storageR, scheduleR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('system', 'board'),
      this.rpc.call<JsonRecord>('system', 'info'),
      this.rpc.exec('/bin/df', ['-k', '/overlay']),
      this.getScheduledReboot(),
    ]);
    const board = settledValue(boardR, {});
    const info = settledValue(infoR, {});
    const release = board.release ?? {};
    const storageText =
      storageR.status === 'fulfilled' ? String(storageR.value.stdout ?? '') : '';
    const storageLine = storageText
      .trim()
      .split('\n')
      .find((line) => /\/overlay\s*$/.test(line))
      ?? storageText.trim().split('\n').at(-1)
      ?? '';
    const storageColumns = storageLine.trim().split(/\s+/);
    const totalKb = Number(storageColumns[1]);
    const usedKb = Number(storageColumns[2]);
    return {
      routerName: board.hostname || 'OpenWrt',
      model: board.model || board.board_name || 'OpenWrt Router',
      firmware:
        release.description ||
        [release.distribution, release.version].filter(Boolean).join(' ') ||
        'OpenWrt',
      uptimeSeconds: Number(info.uptime ?? 0),
      storageTotalBytes:
        Number.isFinite(totalKb) && totalKb > 0 ? totalKb * 1024 : undefined,
      storageUsedBytes:
        Number.isFinite(usedKb) && usedKb >= 0 ? usedKb * 1024 : undefined,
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
    await this.rpc.call('network', 'reload');
  }

  async getOpenClash(): Promise<OpenClashSnapshot> {
    if (this.mode === 'demo' || !this.rpc) return demoOpenClash;
    const [configR, servicesR, coreR, logR, versionR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('uci', 'get', { config: 'openclash' }),
      this.rpc.call<JsonRecord>('service', 'list', { name: 'openclash' }),
      this.rpc.exec('/bin/pidof', ['clash']),
      this.rpc.call<JsonRecord>('file', 'read', {
        path: '/tmp/openclash.log',
        limit: 16384,
      }),
      this.rpc.call<JsonRecord>('file', 'read', {
        path: '/usr/lib/opkg/status',
        limit: 1024 * 1024,
      }),
    ]);
    const configValues = uciValues(settledValue(configR, {}));
    const config = configValues.config ?? firstSection(configValues, 'openclash') ?? {};
    const services = settledValue(servicesR, {});
    const enabled = !['0', 'false', 'off'].includes(
      String(config.enable ?? '0').toLowerCase(),
    );
    const coreResult = settledValue(coreR, null);
    const coreRunning =
      coreResult == null
        ? serviceRunning(services.openclash?.instances)
        : coreResult.code === 0 && Boolean(coreResult.stdout.trim());
    const running = enabled && coreRunning;
    const controller = running
      ? await this.readOpenClashController(config).catch(() => null)
      : null;
    const mode = String(controller?.config.mode || config.proxy_mode || 'rule').toLowerCase();
    const packageStatus = String(settledValue(versionR, {}).data ?? '');
    const packageBlock = packageStatus.match(
      /(?:^|\n\n)Package:\s*luci-app-openclash\s*\n([\s\S]*?)(?:\n\n|$)/,
    )?.[1];
    const version = packageBlock?.match(/^Version:\s*(.+)$/m)?.[1];
    const logText = String(settledValue(logR, {}).data ?? '');
    return {
      installed: configR.status === 'fulfilled',
      running,
      version: version || controller?.version,
      mode: (['rule', 'global', 'direct'].includes(mode) ? mode : 'rule') as ClashMode,
      activeConfig: String(config.config_path ?? '').split('/').pop() || undefined,
      controllerReachable: Boolean(controller),
      uploadBytesPerSecond: controller?.uploadBytesPerSecond,
      downloadBytesPerSecond: controller?.downloadBytesPerSecond,
      connections: controller?.connections,
      latencyMs: controller?.latencyMs,
      recentLog: logText
        .trim()
        .split('\n')
        .filter(Boolean)
        .at(-1),
    };
  }

  private openClashControllerUrl(config: JsonRecord, path: string): string {
    if (!this.rpc) throw new Error('路由器连接已断开');
    const url = new URL(this.rpc.baseUrl);
    url.protocol = 'http:';
    url.port = String(config.cn_port || '9090');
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
  ): Promise<T> {
    if (!this.rpc) throw new Error('路由器连接已断开');
    return this.rpc.httpJson<T>(
      this.openClashControllerUrl(config, path),
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${String(config.dashboard_password ?? '')}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      5000,
    );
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
        ? `Core ${String(controllerVersion.version)}`
        : undefined,
      downloadBytesPerSecond:
        firstDown != null && secondDown != null
          ? Math.max(0, (secondDown - firstDown) / elapsed)
          : undefined,
      uploadBytesPerSecond:
        firstUp != null && secondUp != null
          ? Math.max(0, (secondUp - firstUp) / elapsed)
          : undefined,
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
      return;
    }
    const { values, config } = await this.getOpenClashConfig();
    const section =
      String(config['.name'] || '') ||
      Object.entries(values).find(([, value]: [string, any]) => value === config)?.[0];
    if (!section) throw new Error('找不到 OpenClash 主配置段');
    await this.rpc.call('uci', 'set', {
      config: 'openclash',
      section,
      values: { enable: action === 'stop' ? '0' : '1' },
    });
    await this.rpc.call('uci', 'commit', { config: 'openclash' });
    let commandError: unknown;
    try {
      const result = await this.rpc.exec('/etc/init.d/openclash', [action]);
      if (result.code !== 0) {
        commandError = new Error(
          result.stderr.trim() || `OpenClash ${action} 执行失败`,
        );
      }
    } catch (reason) {
      commandError = reason;
    }

    const expectedRunning = action !== 'stop';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await delay(attempt === 0 ? 250 : 900);
      const snapshot = await this.getOpenClash().catch(() => null);
      if (snapshot?.running === expectedRunning) return;
    }
    if (commandError instanceof Error) throw commandError;
    if (commandError) throw new Error('OpenClash 操作未能确认');
    throw new Error(
      expectedRunning
        ? '启动命令已发送，但核心尚未进入运行状态'
        : '停止命令已发送，但核心仍在运行',
    );
  }

  async setOpenClashMode(mode: ClashMode): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) {
      demoOpenClash.mode = mode;
      return;
    }
    const { values, config } = await this.getOpenClashConfig();
    const services = await this.rpc.call<JsonRecord>('service', 'list', {
      name: 'openclash',
    });
    if (serviceRunning(services.openclash?.instances)) {
      await this.openClashControllerRequest(config, '/configs', 'PATCH', { mode });
    }
    const mainSection =
      String(config['.name'] || '') ||
      Object.entries(values).find(([, value]: [string, any]) => value === config)?.[0];
    if (!mainSection) throw new Error('找不到 OpenClash 主配置段');
    await this.rpc.call('uci', 'set', {
      config: 'openclash',
      section: mainSection,
      values: { proxy_mode: mode },
    });
    const overwrite = Object.entries(values).find(
      ([, value]: [string, any]) => value?.['.type'] === 'overwrite',
    );
    if (overwrite) {
      await this.rpc.call('uci', 'set', {
        config: 'openclash',
        section: overwrite[0],
        values: { proxy_mode: mode },
      });
    }
    await this.rpc.call('uci', 'commit', { config: 'openclash' });
  }

  async updateOpenClashConfig(filename?: string): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) return;
    if (!filename) throw new Error('当前没有可更新的 OpenClash 配置文件');
    const result = await this.rpc.call<JsonRecord>(
      'file',
      'exec',
      {
        command: '/usr/share/openclash/openclash.sh',
        params: [filename],
      },
      60000,
    );
    if (Number(result.code) !== 0) {
      throw new Error(String(result.stderr || 'OpenClash 配置更新失败'));
    }
  }

  async flushOpenClashDns(): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) return;
    const { config } = await this.getOpenClashConfig();
    await Promise.all([
      this.openClashControllerRequest(config, '/cache/fakeip/flush', 'POST'),
      this.openClashControllerRequest(config, '/cache/dns/flush', 'POST'),
    ]);
  }

  async getAppFilter(): Promise<AppFilterSnapshot> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        installed: true,
        enabled: true,
        engineRunning: true,
        version: '4.0',
        mode: 'selected',
        selectedAppIds: [1001, 2001],
        categories: [
          {
            name: '社交与通讯',
            apps: [
              { id: 1001, name: '即时通讯' },
              { id: 1002, name: '短视频' },
            ],
          },
          {
            name: '游戏',
            apps: [
              { id: 2001, name: '网络游戏' },
              { id: 2002, name: '游戏平台' },
            ],
          },
        ],
        base: { workMode: 0, recordEnabled: true, disableQuic: 0 },
      };
    }

    const [baseR, statusR, classesR, selectedR] = await Promise.allSettled([
      this.rpc.call<JsonRecord>('appfilter', 'get_app_filter_base'),
      this.rpc.call<JsonRecord>('appfilter', 'get_oaf_status'),
      this.rpc.call<JsonRecord>('appfilter', 'class_list'),
      this.rpc.call<JsonRecord>('appfilter', 'get_app_filter'),
    ]);
    if (baseR.status === 'rejected' && classesR.status === 'rejected') {
      return {
        installed: false,
        enabled: false,
        engineRunning: false,
        mode: 'selected',
        selectedAppIds: [],
        categories: [],
        base: { workMode: 0, recordEnabled: false, disableQuic: 0 },
      };
    }
    const base = settledValue(baseR, {}).data ?? {};
    const status = settledValue(statusR, {}).data ?? {};
    const selected = settledValue(selectedR, {}).app_list ?? [];
    const rawCategories = settledValue(classesR, {}).class_list ?? [];
    const categories = (Array.isArray(rawCategories) ? rawCategories : []).map(
      (category: JsonRecord) => ({
        name: String(category.name ?? '未分类'),
        apps: (Array.isArray(category.app_list) ? category.app_list : [])
          .map((item: unknown) => {
            const [id, name] = String(item).split(',');
            const number = Number(id);
            return Number.isFinite(number)
              ? { id: number, name: name || `应用 ${number}` }
              : null;
          })
          .filter(Boolean) as { id: number; name: string }[],
      }),
    );
    return {
      installed: true,
      enabled: Number(base.enable ?? status.config_enable ?? 0) === 1,
      engineRunning:
        Number(status.engine_status ?? 0) === 1 &&
        Number(status.enable ?? status.config_enable ?? 0) === 1,
      version: status.version ? String(status.version) : undefined,
      mode: Number(base.app_filter_mode ?? 0) === 1 ? 'all' : 'selected',
      selectedAppIds: (Array.isArray(selected) ? selected : [])
        .map(Number)
        .filter(Number.isFinite),
      categories,
      base: {
        workMode: Number(base.work_mode ?? 0),
        recordEnabled: Number(base.record_enable ?? 0) === 1,
        disableQuic: Number(base.disable_quic ?? 0),
      },
    };
  }

  async saveAppFilter(
    snapshot: AppFilterSnapshot,
    values: {
      enabled: boolean;
      mode: AppFilterSnapshot['mode'];
      selectedAppIds: number[];
    },
  ): Promise<void> {
    if (this.mode === 'demo' || !this.rpc) return;
    await this.rpc.call('appfilter', 'set_app_filter_base', {
      enable: values.enabled ? 1 : 0,
      work_mode: snapshot.base.workMode,
      record_enable: snapshot.base.recordEnabled ? 1 : 0,
      disable_quic: snapshot.base.disableQuic,
      app_filter_mode: values.mode === 'all' ? 1 : 0,
    });
    if (values.mode === 'selected') {
      await this.rpc.call('appfilter', 'set_app_filter', {
        app_list: values.selectedAppIds,
      });
    }
  }

  async getAppFilterTimeRule(): Promise<AppFilterTimeRule> {
    if (this.mode === 'demo' || !this.rpc) {
      return {
        mode: 0,
        currentTime: '2026/7/28 21:45',
        weekdayList: [1, 2, 3, 4, 5, 6, 0],
        periods: [
          {
            start: '21:30',
            end: '23:00',
            weekdayList: [1, 2, 3, 4, 5],
          },
        ],
        startTime: '08:00',
        endTime: '22:00',
        denyMinutes: 60,
        allowMinutes: 20,
        dailyLimits: Array.from({ length: 7 }, () => ({
          enabled: false,
          morningMinutes: 0,
          afternoonMinutes: 0,
        })),
      };
    }
    const result = await this.rpc.call<JsonRecord>(
      'appfilter',
      'get_app_filter_time',
    );
    const data = result.data ?? {};
    const rawMode = Number(data.mode ?? 0);
    const mode = ([0, 1, 2].includes(rawMode) ? rawMode : 0) as
      | 0
      | 1
      | 2;
    const weekdays = (value: unknown) =>
      (Array.isArray(value) ? value : [])
        .map(Number)
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
    const rawPeriods = Array.isArray(data.time_list) ? data.time_list : [];
    const rawLimits = Array.isArray(data.daily_time_list)
      ? data.daily_time_list
      : [];
    return {
      mode,
      currentTime: data.current_time ? String(data.current_time) : undefined,
      weekdayList: weekdays(data.weekday_list),
      periods: rawPeriods.map((period: JsonRecord) => ({
        start: String(period.start ?? '00:00'),
        end: String(period.end ?? '23:59'),
        weekdayList: weekdays(period.weekday_list),
      })),
      startTime: String(data.start_time ?? '08:00'),
      endTime: String(data.end_time ?? '22:00'),
      denyMinutes: Math.max(1, Number(data.deny_time ?? 60)),
      allowMinutes: Math.max(1, Number(data.allow_time ?? 20)),
      dailyLimits: Array.from({ length: 7 }, (_, index) => {
        const limit = rawLimits[index] ?? {};
        return {
          enabled: Number(limit.enable ?? 0) === 1,
          morningMinutes: Math.max(0, Number(limit.am_time ?? 0)),
          afternoonMinutes: Math.max(0, Number(limit.pm_time ?? 0)),
        };
      }),
    };
  }

  async saveAppFilterTimeRule(rule: AppFilterTimeRule): Promise<void> {
    const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
    const validateRange = (start: string, end: string) => {
      if (!validTime.test(start) || !validTime.test(end)) {
        throw new Error('时间必须使用 HH:MM 格式');
      }
      if (start >= end) throw new Error('结束时间必须晚于开始时间');
    };
    if (rule.mode === 0) {
      if (!rule.periods.length) throw new Error('请至少添加一个固定时段');
      if (rule.periods.length > 64) throw new Error('固定时段不能超过 64 条');
      rule.periods.forEach((period) => {
        validateRange(period.start, period.end);
        if (!period.weekdayList.length) throw new Error('每个时段至少选择一天');
      });
    } else if (rule.mode === 1) {
      validateRange(rule.startTime, rule.endTime);
      if (!rule.weekdayList.length) throw new Error('请至少选择一天');
      if (rule.denyMinutes < 1 || rule.allowMinutes < 1) {
        throw new Error('学习与休息时长必须大于 0 分钟');
      }
    } else if (
      rule.dailyLimits.some(
        (limit) =>
          limit.morningMinutes < 0 ||
          limit.morningMinutes > 720 ||
          limit.afternoonMinutes < 0 ||
          limit.afternoonMinutes > 720,
      )
    ) {
      throw new Error('上午和下午限额必须在 0–720 分钟之间');
    }
    if (this.mode === 'demo' || !this.rpc) return;

    const payload: JsonRecord = { mode: rule.mode };
    if (rule.mode === 0) {
      payload.weekday_list = [];
      payload.time_list = rule.periods.map((period) => ({
        start: period.start,
        end: period.end,
        weekday_list: period.weekdayList,
      }));
    } else if (rule.mode === 1) {
      payload.weekday_list = rule.weekdayList;
      payload.start_time = rule.startTime;
      payload.end_time = rule.endTime;
      payload.deny_time = Math.round(rule.denyMinutes);
      payload.allow_time = Math.round(rule.allowMinutes);
    } else {
      payload.daily_time_list = rule.dailyLimits.map((limit) => ({
        enable: limit.enabled ? 1 : 0,
        am_time: Math.round(limit.morningMinutes),
        pm_time: Math.round(limit.afternoonMinutes),
      }));
    }
    await this.rpc.call('appfilter', 'set_app_filter_time', payload);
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
      this.rpc.exec('/bin/ping', ['-c', '1', '-W', '2', '1.1.1.1']),
      this.rpc.exec('/usr/bin/nslookup', ['openwrt.org']),
    ]);
    const dashboard = dashboardR.status === 'fulfilled' ? dashboardR.value : null;
    const ping = settledValue(pingR, { code: 1, stdout: '', stderr: '' });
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
          title: 'WAN 接口',
          detail: dashboard?.wanConnected
            ? dashboard.wanAddress || '接口已连接'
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
              ? `1.1.1.1${latencyMs == null ? '' : ` · ${latencyMs} ms`}`
              : ping.stderr || 'ICMP 探测失败',
          status: ping.code === 0 ? 'pass' : 'fail',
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
}
