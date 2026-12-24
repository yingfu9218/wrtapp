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
  ddnsGo: boolean;
  upnp: boolean;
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
  id:
    | 'openclash'
    | 'timecontrol'
    | 'appfilter'
    | 'turboacc'
    | 'ddns'
    | 'upnp';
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
  /** 没有独立 WAN、经 LAN 网关上网（旁路由或 AP 模式）。 */
  uplinkViaLan?: boolean;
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
  pluginVersion?: string;
  coreVersion?: string;
  mode: ClashMode;
  activeConfig?: string;
  /** 当前配置是否关联了 OpenClash 订阅，未关联时无法“更新订阅”。 */
  activeConfigSubscribed: boolean;
  controllerReachable: boolean;
  uploadBytesPerSecond?: number;
  downloadBytesPerSecond?: number;
  uploadTotalBytes?: number;
  downloadTotalBytes?: number;
  connections?: number;
  latencyMs?: number;
  memoryBytes?: number;
  cpuPercent?: number;
}

export interface OpenClashProxyNode {
  name: string;
  type: string;
  /** 0 表示最近一次测速超时，undefined 表示尚未测速。 */
  delayMs?: number;
}

export interface OpenClashProxyGroup {
  name: string;
  type: string;
  now?: string;
  /** 仅手动选择（Selector）类型的策略组可以切换节点。 */
  selectable: boolean;
  testUrl?: string;
  nodes: OpenClashProxyNode[];
}

export interface OpenClashConnection {
  id: string;
  target: string;
  source: string;
  network: string;
  rule: string;
  chain: string;
  uploadBytes: number;
  downloadBytes: number;
  startedAt?: number;
}

export interface OpenClashProvider {
  kind: 'proxy' | 'rule';
  name: string;
  count: number;
  /** 只有 HTTP 类型可以在线更新。 */
  remote: boolean;
  updatedAt?: number;
  usedBytes?: number;
  totalBytes?: number;
  expiresAt?: number;
}

export interface OpenClashConfigFile {
  name: string;
  sizeBytes?: number;
  modifiedAt?: number;
  active: boolean;
  subscribed: boolean;
}

export interface OpenClashConfigs {
  files: OpenClashConfigFile[];
  /** 核心未运行或控制器不可访问时为 null。 */
  providers: OpenClashProvider[] | null;
}

export interface OpenClashSubscriptionUsage {
  name?: string;
  used?: string;
  total?: string;
  expire?: string;
}

export type OpenClashRunMode = 'normal' | 'tun' | 'mix';
export type OpenClashLogLevel = 'debug' | 'info' | 'warning' | 'error' | 'silent';
export type OpenClashSettingKey =
  | 'meta_sniffer'
  | 'respect_rules'
  | 'oversea'
  | 'stream_unlock';

export interface OpenClashSettings {
  running: boolean;
  /** fake-ip 或 redir-host。 */
  operationMode: string;
  runMode: OpenClashRunMode;
  metaSniffer: boolean;
  respectRules: boolean;
  streamUnlock: boolean;
  /** 0 关闭、1 绕过中国大陆、2 绕过海外。 */
  chinaRoute: '0' | '1' | '2';
  /** 核心当前生效的日志级别，核心不可访问时为空。 */
  logLevel?: OpenClashLogLevel;
}

export interface OpenClashLogEntry {
  time: string;
  level: 'debug' | 'info' | 'warning' | 'error';
  message: string;
}

export interface OpenClashLogs {
  plugin: OpenClashLogEntry[];
  core: OpenClashLogEntry[];
}

export interface OpenClashDashboard {
  state: 'ready' | 'stopped' | 'missing';
  /** 控制器来源，用于限制 WebView 可导航的范围。 */
  origin?: string;
  /** 含控制器密钥，只能在内存中传给 WebView，不得写入日志或路由参数。 */
  url?: string;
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

/** app：应用过滤（appfilter）；access：访问控制（macfilter）。 */
export type AppFilterRuleKind = 'app' | 'access';

export type AppFilterAvailability = 'ready' | 'missing' | 'outdated';

export interface AppFilterPeriod {
  /** 0 = 周日，1–6 = 周一至周六，与 OpenAppFilter 一致。 */
  weekdays: number[];
  start: string;
  end: string;
}

export type AccessLimitMode = 'range' | 'duration' | 'flow';

export interface AppFilterRule {
  kind: AppFilterRuleKind;
  /** 新建规则没有 id，由路由器分配。 */
  id?: number;
  name: string;
  enabled: boolean;
  scope: 'all' | 'single';
  mac: string;
  userName: string;
  periods: AppFilterPeriod[];
  /** 仅 app 规则使用。 */
  filterQuic: boolean;
  appIds: number[];
  /** 仅 access 规则使用；每日限额下标 0 = 周日，0 表示当天不限。 */
  limitMode: AccessLimitMode;
  dailyLimits: number[];
}

export interface AppFilterUser {
  mac: string;
  name: string;
  ip?: string;
  online: boolean;
}

export interface AppFilterGroup {
  enabled: boolean;
  rules: AppFilterRule[];
}

export interface AppFilterSnapshot {
  availability: AppFilterAvailability;
  running: boolean;
  version?: string;
  featureVersion?: string;
  appCount?: number;
  deviceTime?: string;
  app: AppFilterGroup;
  access: AppFilterGroup;
}

export interface AppFilterWhitelist {
  entries: AppFilterUser[];
  users: AppFilterUser[];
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

export type DdnsIntervalUnit = 'seconds' | 'minutes' | 'hours' | 'days';

export interface DdnsService {
  section: string;
  domain: string;
  provider: string;
  enabled: boolean;
  running: boolean;
  ipv6: boolean;
  ipSource: string;
  network?: string;
  registeredIp?: string;
  lastUpdate?: string;
  nextCheck?: string;
  nextUpdate?: string;
  checkInterval: number;
  checkUnit: DdnsIntervalUnit;
  forceInterval: number;
  forceUnit: DdnsIntervalUnit;
  secure: boolean;
}

export interface DdnsGoSnapshot {
  installed: boolean;
  enabled: boolean;
  running: boolean;
  listen: string;
  updateIntervalSeconds: number;
  webEnabled: boolean;
  insecure: boolean;
}

export interface DdnsSnapshot {
  installed: boolean;
  daemonEnabled: boolean;
  version?: string;
  servicesListUpdated?: string;
  services: DdnsService[];
  ddnsGo: DdnsGoSnapshot;
}

export interface UpnpPortMapping {
  token: string;
  clientName?: string;
  clientAddress: string;
  clientPort: number;
  externalPort: number;
  protocol: string;
  expiresSeconds?: number;
  description?: string;
}

export interface UpnpSettings {
  enabled: boolean;
  enableUpnp: boolean;
  enableNatPmp: boolean;
  secureMode: boolean;
}

export interface UpnpSnapshot {
  installed: boolean;
  running: boolean;
  settings: UpnpSettings;
  mappings: UpnpPortMapping[];
  aclRuleCount: number;
}
