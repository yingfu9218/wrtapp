import type {
  AppFilterCategory,
  AppFilterRuleKind,
  AppFilterSnapshot,
  AppFilterUser,
  DashboardSnapshot,
  DdnsSnapshot,
  OpenClashConfigs,
  OpenClashConnection,
  OpenClashLogs,
  OpenClashProxyGroup,
  OpenClashSettings,
  OpenClashSnapshot,
  SystemLogSnapshot,
  SystemOverview,
  TimeControlSnapshot,
  UpnpSnapshot,
  WifiEnvironmentSnapshot,
} from '@/types/router';

export const demoDashboard: DashboardSnapshot = {
  routerName: '家里的 OpenWrt',
  model: 'Xiaomi RM1800',
  firmware: 'OpenWrt 23.05',
  uptimeSeconds: 12 * 86400 + 8 * 3600,
  wanConnected: true,
  wanAddress: '240e:3b7:…:92a1',
  latencyMs: 18,
  downloadMbps: 86.4,
  uploadMbps: 12.8,
  cpuPercent: 23,
  memoryPercent: 48,
  temperatureC: 53,
  capabilities: {
    openClash: true,
    appFilter: true,
    timeControl: true,
    timeControlQuota: true,
    turboAcc: true,
    ddns: true,
    ddnsGo: true,
    upnp: true,
  },
  devices: [
    { id: '1', name: 'Ying 的 iPhone', mac: '02:42:AC:11:00:02', ipv4: '192.168.1.102', connection: 'wireless', online: true },
    { id: '2', name: 'MacBook Pro', mac: '02:42:AC:11:00:03', ipv4: '192.168.1.108', connection: 'wireless', online: true },
    { id: '3', name: '客厅电视', mac: '02:42:AC:11:00:04', ipv4: '192.168.1.116', connection: 'wired', online: true },
    { id: '4', name: '门口摄像头', mac: '02:42:AC:11:00:05', ipv4: '192.168.1.121', connection: 'wireless', online: true },
    { id: '5', name: '儿童平板', mac: '02:42:AC:11:00:06', ipv4: '192.168.1.133', connection: 'wireless', online: true, managed: true },
  ],
  wifi: [
    { id: 'w0', radio: 'radio0', section: 'default_radio0', ssid: 'Home 2.4G', enabled: true, band: '2.4 GHz', encryption: 'WPA2/WPA3', channel: 6 },
    { id: 'w1', radio: 'radio1', section: 'default_radio1', ssid: 'Home 5G', enabled: true, band: '5 GHz', encryption: 'WPA2/WPA3', channel: 149 },
  ],
  services: [
    { id: 'openclash', title: 'OpenClash', description: '代理与分流', installed: true, running: true },
    { id: 'timecontrol', title: 'TimeControl', description: '上网时段与每日配额', installed: true, running: true },
    { id: 'appfilter', title: 'OpenAppFilter', description: '按应用识别与过滤', installed: true, running: true },
    { id: 'turboacc', title: 'TurboACC', description: '网络加速', installed: true, running: true },
    { id: 'ddns', title: '动态 DNS', description: '域名解析', installed: true, running: true },
    { id: 'upnp', title: 'UPnP', description: '端口映射与访问控制', installed: true, running: true },
  ],
};

export const demoOpenClash: OpenClashSnapshot = {
  installed: true,
  running: true,
  pluginVersion: 'v0.48.002',
  coreVersion: 'alpha-demo',
  mode: 'rule',
  activeConfig: 'Home.yaml',
  activeConfigSubscribed: true,
  controllerReachable: true,
  uploadBytesPerSecond: 1_820_000,
  downloadBytesPerSecond: 10_800_000,
  uploadTotalBytes: 820_000_000,
  downloadTotalBytes: 12_400_000_000,
  connections: 2,
  latencyMs: 31,
  memoryBytes: 78_000_000,
  cpuPercent: 4.2,
};

export const demoOpenClashGroups: OpenClashProxyGroup[] = [
  {
    name: '节点选择',
    type: 'Selector',
    now: '自动选择',
    selectable: true,
    nodes: [
      { name: '自动选择', type: 'URLTest', delayMs: 31 },
      { name: '香港 01', type: 'Trojan', delayMs: 31 },
      { name: '日本 01', type: 'VLESS', delayMs: 68 },
      { name: 'DIRECT', type: 'Direct' },
    ],
  },
  {
    name: '自动选择',
    type: 'URLTest',
    now: '香港 01',
    selectable: false,
    nodes: [
      { name: '香港 01', type: 'Trojan', delayMs: 31 },
      { name: '日本 01', type: 'VLESS', delayMs: 68 },
    ],
  },
];

export const demoOpenClashConnections: OpenClashConnection[] = [
  {
    id: 'demo-1',
    target: 'www.example.com:443',
    source: '192.168.1.21',
    network: 'TCP',
    rule: 'RuleSet · proxy',
    chain: '节点选择 › 自动选择 › 香港 01',
    uploadBytes: 18_400,
    downloadBytes: 642_000,
    startedAt: Date.now() - 60_000,
  },
  {
    id: 'demo-2',
    target: 'cdn.example.cn:443',
    source: '192.168.1.35',
    network: 'UDP',
    rule: 'GeoIP · CN',
    chain: 'DIRECT',
    uploadBytes: 5_200,
    downloadBytes: 92_000,
    startedAt: Date.now() - 180_000,
  },
];

export const demoOpenClashConfigs: OpenClashConfigs = {
  files: [
    { name: 'Home.yaml', sizeBytes: 48_200, modifiedAt: Date.now() - 86_400_000, active: true, subscribed: true },
    { name: 'Travel.yaml', sizeBytes: 12_100, modifiedAt: Date.now() - 864_000_000, active: false, subscribed: false },
  ],
  providers: [
    { kind: 'proxy', name: 'home', count: 24, remote: true, updatedAt: Date.now() - 3_600_000, usedBytes: 32_000_000_000, totalBytes: 214_000_000_000, expiresAt: Date.now() + 7_776_000_000 },
    { kind: 'rule', name: 'cn-domain', count: 11_204, remote: true, updatedAt: Date.now() - 7_200_000 },
  ],
};

export const demoOpenClashSettings: OpenClashSettings = {
  running: true,
  operationMode: 'fake-ip',
  runMode: 'normal',
  metaSniffer: true,
  respectRules: false,
  streamUnlock: false,
  chinaRoute: '1',
  logLevel: 'info',
};

export const demoOpenClashLogs: OpenClashLogs = {
  plugin: [
    { time: '2026-12-25 09:38:21', level: 'info', message: 'OpenClash 启动成功，等待服务器上线' },
  ],
  core: [
    { time: '2026-12-25 09:38:20', level: 'info', message: 'Start initial configuration in progress' },
  ],
};

export const demoSystemOverview: SystemOverview = {
  routerName: demoDashboard.routerName,
  model: demoDashboard.model,
  firmware: demoDashboard.firmware,
  uptimeSeconds: demoDashboard.uptimeSeconds,
  storageUsedBytes: 118 * 1024 * 1024,
  storageTotalBytes: 512 * 1024 * 1024,
  scheduledReboot: {
    enabled: true,
    hour: 4,
    minute: 30,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
  },
};

export const demoSystemLogs: SystemLogSnapshot = {
  fetchedAt: Date.now(),
  entries: [
    {
      id: 'demo-log-1',
      timestamp: Date.now() - 32_000,
      facility: 'daemon',
      severity: 'info',
      message: 'netifd: Network device wan link is up',
    },
    {
      id: 'demo-log-2',
      timestamp: Date.now() - 25_000,
      facility: 'kern',
      severity: 'warn',
      message: 'br-lan: received packet on wlan0 with own address as source',
    },
    {
      id: 'demo-log-3',
      timestamp: Date.now() - 12_000,
      facility: 'daemon',
      severity: 'err',
      message: 'dnsmasq: failed to send packet: Network unreachable',
    },
    {
      id: 'demo-log-4',
      timestamp: Date.now() - 4_000,
      facility: 'user',
      severity: 'notice',
      message: 'OpenClash configuration reload completed',
    },
  ],
};

export const demoWifiEnvironment: WifiEnvironmentSnapshot = {
  scannedAt: Date.now(),
  radios: [
    {
      radio: 'radio0',
      band: '2.4 GHz',
      currentChannel: 1,
      availableChannels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    },
    {
      radio: 'radio1',
      band: '5 GHz',
      currentChannel: 149,
      availableChannels: [36, 40, 44, 48, 149, 153, 157, 161],
    },
  ],
  networks: [
    { id: 'demo-ap-1', radio: 'radio0', band: '2.4 GHz', ssid: 'WrtHome', bssid: '02:42:AC:00:00:01', channel: 6, signalDbm: -42, qualityPercent: 92, encryption: 'WPA3' },
    { id: 'demo-ap-2', radio: 'radio0', band: '2.4 GHz', ssid: 'ChinaNet-A921', bssid: '02:42:AC:00:00:02', channel: 1, signalDbm: -58, qualityPercent: 70, encryption: 'WPA2' },
    { id: 'demo-ap-3', radio: 'radio0', band: '2.4 GHz', ssid: 'TP-LINK_5E20', bssid: '02:42:AC:00:00:03', channel: 11, signalDbm: -63, qualityPercent: 61, encryption: 'WPA2' },
    { id: 'demo-ap-4', radio: 'radio1', band: '5 GHz', ssid: 'WrtHome-5G', bssid: '02:42:AC:00:00:04', channel: 149, signalDbm: -47, qualityPercent: 86, encryption: 'WPA2/WPA3' },
    { id: 'demo-ap-5', radio: 'radio1', band: '5 GHz', ssid: 'Neighbor-5G', bssid: '02:42:AC:00:00:05', channel: 36, signalDbm: -67, qualityPercent: 54, encryption: 'WPA2' },
  ],
};

export const demoTimeControl: TimeControlSnapshot = {
  installed: true,
  running: true,
  chain: 'forward',
  quotaResetHour: 0,
  nextReset: '明天 00:00',
  rules: [
    {
      section: 'cfg01',
      uid: 'tablet',
      comment: '儿童平板',
      mac: '02:42:AC:11:00:06',
      enabled: true,
      timeStart: '21:30',
      timeEnd: '07:00',
      week: [1, 2, 3, 4, 5, 6, 7],
      quotaEnabled: true,
      quotaMinutes: 120,
      quotaUsedMinutes: 64,
      blocked: false,
      online: true,
    },
    {
      section: 'cfg02',
      uid: 'child-phone',
      comment: '孩子手机',
      mac: '02:42:AC:11:00:07',
      enabled: true,
      timeStart: '22:00',
      timeEnd: '07:00',
      week: [1, 2, 3, 4, 5],
      quotaEnabled: true,
      quotaMinutes: 90,
      quotaUsedMinutes: 90,
      blocked: true,
      online: true,
    },
    {
      section: 'cfg03',
      uid: 'living-room-tv',
      comment: '客厅电视',
      mac: '02:42:AC:11:00:04',
      enabled: false,
      timeStart: '23:30',
      timeEnd: '06:00',
      week: [1, 2, 3, 4, 5, 6, 7],
      quotaEnabled: false,
      quotaMinutes: 120,
      blocked: false,
      online: true,
    },
  ],
};

export const demoDdns: DdnsSnapshot = {
  installed: true,
  daemonEnabled: true,
  version: '2.8.2',
  servicesListUpdated: '2026-07-29 09:35',
  services: [
    {
      section: 'home_ipv4',
      domain: 'home.example.com',
      provider: 'dnspod.cn',
      enabled: true,
      running: true,
      ipv6: false,
      ipSource: 'network',
      network: 'wan',
      registeredIp: '203.0.113.26',
      lastUpdate: '2026-07-29 09:41',
      nextCheck: '2026-07-29 09:51',
      nextUpdate: '2026-08-01 09:41',
      checkInterval: 10,
      checkUnit: 'minutes',
      forceInterval: 72,
      forceUnit: 'hours',
      secure: true,
    },
  ],
  ddnsGo: {
    installed: true,
    enabled: true,
    running: true,
    listen: '[::]:9876',
    updateIntervalSeconds: 300,
    webEnabled: true,
    insecure: false,
  },
};

export const demoUpnp: UpnpSnapshot = {
  installed: true,
  running: true,
  settings: {
    enabled: true,
    enableUpnp: true,
    enableNatPmp: true,
    secureMode: true,
  },
  mappings: [
    {
      token: '1',
      clientName: 'PlayStation',
      clientAddress: '192.168.1.120',
      clientPort: 3074,
      externalPort: 3074,
      protocol: 'UDP',
      expiresSeconds: 3210,
      description: 'Game networking',
    },
  ],
  aclRuleCount: 2,
};

export const demoAppFilter: AppFilterSnapshot = {
  availability: 'ready',
  running: true,
  version: '7.0.3',
  featureVersion: 'demo',
  appCount: 4,
  deviceTime: '2026-12-24T21:45:00',
  app: {
    enabled: true,
    rules: [
      {
        kind: 'app',
        id: 1,
        name: '晚间禁用短视频',
        enabled: true,
        scope: 'single',
        mac: '02:42:AC:11:00:06',
        userName: '儿童平板',
        periods: [{ weekdays: [1, 2, 3, 4, 5], start: '20:00', end: '23:00' }],
        filterQuic: true,
        appIds: [1002, 2001],
        limitMode: 'range',
        dailyLimits: [0, 0, 0, 0, 0, 0, 0],
      },
    ],
  },
  access: {
    enabled: true,
    rules: [
      {
        kind: 'access',
        id: 2,
        name: '平板每日两小时',
        enabled: true,
        scope: 'single',
        mac: '02:42:AC:11:00:06',
        userName: '儿童平板',
        periods: [],
        filterQuic: false,
        appIds: [],
        limitMode: 'duration',
        dailyLimits: [180, 120, 120, 120, 120, 120, 180],
      },
    ],
  },
};

export const demoAppFilterCategories: AppFilterCategory[] = [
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
];

export const demoAppFilterUsers: AppFilterUser[] = demoDashboard.devices.map(
  (device) => ({
    mac: device.mac,
    name: device.name,
    ip: device.ipv4,
    online: device.online,
  }),
);

export const demoAppFilterWhitelists: Record<AppFilterRuleKind, AppFilterUser[]> = {
  app: [demoAppFilterUsers[1]],
  access: [],
};
