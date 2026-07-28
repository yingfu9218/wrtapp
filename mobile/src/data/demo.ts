import type {
  DashboardSnapshot,
  OpenClashSnapshot,
  SystemLogSnapshot,
  SystemOverview,
  TimeControlSnapshot,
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
  ],
};

export const demoOpenClash: OpenClashSnapshot = {
  installed: true,
  running: true,
  version: 'v0.47.133',
  mode: 'rule',
  activeConfig: 'Home.yaml',
  controllerReachable: true,
  uploadBytesPerSecond: 1_820_000,
  downloadBytesPerSecond: 10_800_000,
  connections: 42,
  latencyMs: 31,
  recentLog: '09:38:21  config reload completed in 1.8s',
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
