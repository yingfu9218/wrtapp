export type ConnectionMode = 'router' | 'demo';

export interface RouterProfile {
  name?: string;
  baseUrl: string;
  username: string;
  password: string;
  remember: boolean;
}

export interface CapabilitySet {
  openClash: boolean;
  appFilter: boolean;
  timeControl: boolean;
  timeControlQuota: boolean;
  turboAcc: boolean;
  ddns: boolean;
}

export interface RouterDevice {
  id: string;
  name: string;
  mac: string;
  ipv4?: string;
  ipv6?: string;
  connection: 'wireless' | 'wired' | 'unknown';
  online: boolean;
  managed?: boolean;
  signalDbm?: number;
  interfaceName?: string;
}

export interface WifiNetwork {
  id: string;
  radio: string;
  section: string;
  ssid: string;
  enabled: boolean;
  band: string;
  encryption: string;
  channel?: number;
  hidden?: boolean;
}

export interface ServiceSummary {
  id: 'openclash' | 'timecontrol' | 'appfilter' | 'turboacc' | 'ddns';
  title: string;
  description: string;
  installed: boolean;
  running?: boolean;
}

export interface DashboardSnapshot {
  routerName: string;
  model: string;
  firmware: string;
  uptimeSeconds: number;
  wanConnected: boolean;
  wanAddress?: string;
  latencyMs?: number;
  downloadMbps?: number;
  uploadMbps?: number;
  cpuPercent?: number;
  memoryPercent?: number;
  temperatureC?: number;
  devices: RouterDevice[];
  wifi: WifiNetwork[];
  services: ServiceSummary[];
  capabilities: CapabilitySet;
}

export interface SystemOverview {
  routerName: string;
  model: string;
  firmware: string;
  uptimeSeconds: number;
  storageUsedBytes?: number;
  storageTotalBytes?: number;
  scheduledReboot: ScheduledRebootRule;
}

export type SystemLogSeverity =
  | 'emerg'
  | 'alert'
  | 'crit'
  | 'err'
  | 'warn'
  | 'notice'
  | 'info'
  | 'debug';

export interface SystemLogEntry {
  id: string;
  timestamp?: number;
  facility: string;
  severity: SystemLogSeverity;
  message: string;
}

export interface SystemLogSnapshot {
  entries: SystemLogEntry[];
  fetchedAt: number;
}

export interface ScheduledRebootRule {
  enabled: boolean;
  hour: number;
  minute: number;
  weekdays: number[];
}

export interface WifiScanNetwork {
  id: string;
  radio: string;
  band: '2.4 GHz' | '5 GHz' | '6 GHz';
  ssid: string;
  bssid?: string;
  channel: number;
  signalDbm?: number;
  qualityPercent?: number;
  encryption: string;
}

export interface WifiEnvironmentSnapshot {
  scannedAt: number;
  networks: WifiScanNetwork[];
  radios: {
    radio: string;
    band: WifiScanNetwork['band'];
    currentChannel?: number;
    availableChannels: number[];
  }[];
}

export type ClashMode = 'rule' | 'global' | 'direct';

export interface OpenClashSnapshot {
  installed: boolean;
  running: boolean;
  version?: string;
  mode: ClashMode;
  activeConfig?: string;
  controllerReachable: boolean;
  uploadBytesPerSecond?: number;
  downloadBytesPerSecond?: number;
  connections?: number;
  latencyMs?: number;
  recentLog?: string;
}

export interface WifiNetworkDraft {
  ssid: string;
  encryption: 'none' | 'psk2' | 'sae-mixed' | 'sae';
  password: string;
  hidden: boolean;
}

export interface AppFilterApp {
  id: number;
  name: string;
}

export interface AppFilterCategory {
  name: string;
  apps: AppFilterApp[];
}

export interface AppFilterSnapshot {
  installed: boolean;
  enabled: boolean;
  engineRunning: boolean;
  version?: string;
  mode: 'selected' | 'all';
  selectedAppIds: number[];
  categories: AppFilterCategory[];
  base: {
    workMode: number;
    recordEnabled: boolean;
    disableQuic: number;
  };
}

export type AppFilterTimeMode = 0 | 1 | 2;

export interface AppFilterTimePeriod {
  start: string;
  end: string;
  weekdayList: number[];
}

export interface AppFilterDailyLimit {
  enabled: boolean;
  morningMinutes: number;
  afternoonMinutes: number;
}

export interface AppFilterTimeRule {
  mode: AppFilterTimeMode;
  currentTime?: string;
  weekdayList: number[];
  periods: AppFilterTimePeriod[];
  startTime: string;
  endTime: string;
  denyMinutes: number;
  allowMinutes: number;
  dailyLimits: AppFilterDailyLimit[];
}

export type DiagnosticStatus = 'pass' | 'warning' | 'fail';

export interface DiagnosticCheck {
  id: string;
  title: string;
  detail: string;
  status: DiagnosticStatus;
  latencyMs?: number;
}

export interface DiagnosticsSnapshot {
  checkedAt: number;
  latencyMs?: number;
  checks: DiagnosticCheck[];
}

export interface TimeControlRule {
  section: string;
  uid?: string;
  comment: string;
  mac: string;
  enabled: boolean;
  timeStart: string;
  timeEnd: string;
  week: number[];
  quotaEnabled: boolean;
  quotaMinutes: number;
  quotaUsedMinutes?: number;
  blocked: boolean;
  online?: boolean;
}

export interface TimeControlSnapshot {
  installed: boolean;
  running: boolean;
  chain: 'forward' | 'input';
  quotaResetHour: number;
  nextReset?: string;
  rules: TimeControlRule[];
  logTail?: string;
}

export interface TimeControlRuleDraft {
  section?: string;
  uid?: string;
  comment: string;
  mac: string;
  enabled: boolean;
  timeStart: string;
  timeEnd: string;
  week: number[];
  quotaEnabled: boolean;
  quotaMinutes: number;
}
