# WrtPilot 后端接口契约

本文对应当前源码实现，路由器参考源码为 `/Users/yingfu/www/lede`。

## 会话

请求：

```text
POST {baseUrl}/ubus
session.login { username, password }
```

后续 ubus 调用使用返回的 `ubus_rpc_session`。访问 LuCI action 和内嵌 LuCI 时使用同一个 session 作为 `sysauth_http` / `sysauth_https` Cookie。

App 登录时请求与 LuCI 一致的 3600 秒会话时间，并在以下情况自动续登：

- 会话接近 `expires` / `timeout` 时，在下一次请求前刷新；
- ubus 返回错误码 `6` 时，使用当前连接在内存中保留的凭据重新登录并重试一次；已记住账号的凭据来源于本机安全存储；
- 多个轮询请求同时发现失效时，共用同一个续登任务，避免并发创建大量 session；
- LuCI action 返回 `401` / `403` 时，续登并重试一次。

自动续登只更新内存中的 session，不输出或记录用户名、密码和 session ID。若路由器密码已经变更，页面展示真实登录错误并要求用户重新连接。

## 核心状态

| App 数据 | OpenWrt 接口 |
| --- | --- |
| 型号、主机名、固件 | `system.board` |
| 运行时间、内存 | `system.info` |
| WAN 在线与地址 | `network.interface.wan.status` |
| 无线 AP | `network.wireless.status` |
| 设备提示 | `luci-rpc.getHostHints` |
| 服务状态 | `service.list` |
| 温度 | `file.read /sys/class/thermal/thermal_zone0/temp` |

设备类型只有在无线状态提供 station MAC 时才判定为无线；无法可靠判断的设备显示为未知，不会臆测为有线。

## Wi-Fi

读取：

- `luci-rpc.getWirelessDevices`
- `network.wireless.status`
- `iwinfo.assoclist`

编辑开关、SSID、密码、加密方式和隐藏广播：

```text
uci.set wireless.{section}.disabled = 0|1
uci.set wireless.{section}.ssid/encryption/key/hidden
uci.commit wireless
```

保存前校验 SSID、密码长度和加密方式，保存后重新读取 UCI 确认最终值。关闭或修改当前连接的 SSID 可能让 App 失联，因此 UI 必须提示影响；关闭操作必须二次确认。

环境扫描：

- 附近网络：`iwinfo.scan`
- 射频可用信道：`iwinfo.freqlist`
- 应用推荐信道：写入 `wifi-device.channel`，提交并回读校验，由提交事件自动重载

如果目标固件缺少对应 ubus 对象或 ACL，页面显示真实错误，不返回模拟成功。

## 权限（rpcd ACL）

`file.exec`、`file.read` 只能访问固件 ACL 列出的命令和路径，新增调用前应先核对 `rpcd/acl.d`。`UbusClient` 收到错误码 6 时会重新登录一次；仍被拒绝的调用会被记住，不再反复登录，并在错误中指明具体接口。

- LuCI action 只接受 LuCI 自己创建的会话（会话数据含 `token`），`session.login` 得到的 ubus 会话会返回 403。`UbusClient.loginLuci()` 提交 LuCI 登录表单，Cookie 由系统保存，原生请求与内嵌 WebView 共用；`luciGet` 遇到 403 时自动登录并重试一次。
- 执行 ping 使用命令名 `ping`，与 LuCI 诊断页一致，由 rpcd 查找实际路径。
- 存储空间读取 `system.info` 的 `root` 字段，缺失时使用 `luci.getMountPoints`；`/bin/df` 没有授权。
- `network.reload` 没有授权。`uci.commit` 会触发 `config.change`，由 procd 重载网络。
- 没有 WAN 的旁路由或 AP 使用 LAN 接口的默认路由判断上行网络。
- 互联网探测同时 ping `223.5.5.5` 和 `1.1.1.1`；均无响应但 DNS 正常时只显示“注意”，因为 ICMP 可能被屏蔽。

## OpenClash

OpenClash 的 rpcd ACL 只授予 UCI `openclash` 读写，没有放行 `/bin/pidof`、`/etc/init.d/openclash` 和 `openclash.sh`，通过 `file.exec` 调用会返回 ubus 错误码 6。因此运行控制统一走 LuCI 已有 action（前缀 `/cgi-bin/luci/admin/services/openclash/`）：

| 用途 | 接口 |
| --- | --- |
| 运行状态、内存、CPU | `toolbar_show`（`mem > 0` 表示核心进程存在） |
| 控制器地址 | `conn_status` |
| 插件与核心版本 | `update`（每次连接只读一次） |
| 启动、停止、重启 | `action?action=start\|stop\|restart` |
| 代理模式 | `switch_rule_mode` |
| 增强、TUN、混合 | `switch_run_mode`（核心运行时会重启） |
| 嗅探、遵循规则、绕过区域、流媒体 | `switch_oc_setting`（绕过区域会重启） |
| 配置列表、切换 | `config_file_list`、`switch_config`（会启用并重启） |
| 订阅更新、流量 | `update_config`、`sub_info_get`（仅限有 `config_subscribe` 的配置） |
| 日志 | `refresh_log` |
| 重载防火墙 | `reload_firewall` |
| MetaCubeXD 是否安装 | `dashboard_type` |

External Controller 用于 `/proxies`、`/group/{name}/delay`、`/connections`、`/providers/proxies`、`/providers/rules`、`/configs` 的日志级别，以及 DNS / Fake-IP 缓存清理。

- 切换类操作会读回 UCI 或控制器状态；同步重启导致请求超时时，以读回结果为准。
- `sub_info_get` 的 `url_result` 含订阅地址，App 只取用量字段。日志展示前会隐藏链接路径、账号和密钥。
- 对自动类型的策略组测速会清除其固定节点，这是核心行为，页面有说明。
- `update_config` 不区分“下载失败”和“内容未变”，App 比较文件修改时间后如实提示。

高级配置打开原始 LuCI 页面。App 不修改 OpenClash 源码，也不通过 shell 拼接用户输入。

OpenClash 的活动连接、流量和延迟来自 External Controller。控制器地址不能直接照搬登录域名：域名可能只反向代理 LuCI，例如 `router.example.com` 解析到 Web 代理 `192.168.1.2`，而控制器实际监听在路由器 `192.168.1.1:9090`。

App 首先调用 OpenClash 自带的 LuCI `conn_status` action，采用其通过 `fs.lanip()` 返回的 `daip`、`cn_port` 和 Dashboard 配置；该 action 与当前 OpenClash 页面使用同一套地址判断。仅当 action 不可用时，依次回退到 `network.interface.lan.status`、UCI `network.lan.ipaddr` 和 `network.interface.dump`。探测成功的控制器地址会在当前路由器会话中缓存。

0.48 起 `toolbar_show` 的 `up` / `down` 是每秒字节数，旧版本是 `12.3 KB/S` 形式的文本，App 同时兼容两种格式。更新订阅时传给 `openclash.sh` 的是去掉 `.yaml` 后缀的订阅名；带后缀的文件名会被脚本跳过且不报错。

### MetaCubeXD 管理面板

- 安装状态：`dashboard_type` action 的 `metacubexd` 字段
- 页面地址：`http://{控制器}:{cn_port}/ui/metacubexd/#/setup?hostname=…&port=…&secret=…`，与 LuCI 的打开方式一致
- 控制器地址沿用上面的探测结果，因此手机必须能直接访问控制器端口或已配置的转发域名
- 密钥只在内存中传给 WebView，不进入路由参数和日志。面板自身会把控制器地址和密钥保存在 WebView 的 `localStorage` 中，这是 MetaCubeXD 的固有行为
- WebView 只允许在控制器来源内导航，外部链接交给系统浏览器

活动连接和实时上下行另以 OpenClash 的 `toolbar_show` action 作为路由器端回退，因此即使手机不能直接连接控制器端口也不会全部显示为空；延迟仍使用 External Controller 的 `/proxies/GLOBAL/delay`，避免把普通 WAN ping 冒充为代理延迟。

## OpenAppFilter 7.x

源码来源：`/Users/yingfu/www/lede/package/OpenAppFilter`（7.0.3）。

7.0 移除了 `appfilter` ubus 对象，统一改为 `fwx.common { api, data }`，成功时返回 `code: 2000`。App 只支持 7.0 及以上版本；路由器只有 `appfilter` 配置而没有 `fwx` 配置时，页面提示升级，不回退到旧接口。

| 能力 | 应用过滤 | 访问控制 |
| --- | --- | --- |
| 总开关 | `get/set_app_filter_adv` | `get/set_mac_filter_adv` |
| 规则列表 | `get_filter_rules` | `get_mac_filter_rules` |
| 新增、修改、删除 | `add/update/delete_filter_rule` | `add/update/delete_mac_filter_rule` |
| 白名单 | `get/add/del_appfilter_whitelist` | `get/add/del_mac_filter_whitelist` |

其他读取：`class_list`（必须携带 `CopyRight: www.fanchmwrt.com`，与 LuCI 一致）、`get_all_users`、`get_feature_info`、`/etc/oaf_version`、`service.list appfilter`。

规则字段：

- `mode`：`1` 全部设备，`2` 单台设备（`user_mac`、`user_name`）
- `time_rules`：`weekdays`（`0` 为周日）、`start_time`、`end_time`，最多 16 个
- `app_ids`：支持 `1001-1005` 区间写法，App 展开后编辑，保存时重新压缩
- `time_mode`（仅访问控制）：`1` 禁止时段，`2` 每日时长 `time_limit`（分钟，最大 1440），`3` 每日流量 `flow_limit`（MB，最大 1048576）；限额 `0` 表示当天不限

必须遵守的约束：

- `update_filter_rule` 会先清空时段和应用，因此即使只切换启用状态也要提交完整规则。
- 写接口会把请求 JSON 放进单引号后交给 `system()`。规则名和设备名中的单引号会造成命令注入，App 拒绝含单引号或控制字符的规则名，并从设备名中去除这些字符。
- 开始时间晚于结束时间时，按所选当天的“零点至结束”和“开始至午夜”两段生效，不会延续到未选中的次日。
- 白名单删除区分 MAC 大小写，且找不到时也返回成功，因此必须读回确认。
- 每类规则最多 32 条；保存、删除和切换开关后都会读回校验。

黑名单、上网记录、特征库升级和自定义特征仍在 LuCI Web 中管理。

## TimeControl 4.0.2

源码来源：`/Users/yingfu/www/lede/package/luci-app-timecontrol`。

### UCI

全局 `timecontrol` section：

- `chain`: `forward` 或 `input`
- `quota_reset_hour`: `0` 至 `23`

每条 `device` section：

- `comment`
- `mac`
- `enable`
- `timestart`
- `timeend`
- `week`，`0` 表示每天，否则为逗号分隔的 `1..7`
- `quota_enabled`
- `quota_minutes`
- `uid`

规则通过 `uci.add/set/delete/commit` 写入，随后调用 `uci.apply` 触发配置变更事件。init 脚本声明了 `procd_add_reload_trigger timecontrol`，因此由系统配置事件触发重载。

### 运行状态

- 进程：`file.exec /bin/ps w`，检查 `timecontrolctrl`
- 当前阻止规则：`file.read /var/timecontrol.idlist`
- 配额：`file.exec /usr/bin/timecontrol-quota status-json`
- 日志：`file.read /var/log/timecontrol.log`

`/var/timecontrol.idlist` 使用 `!index!` 格式，App 会去除感叹号后按 UCI 设备顺序映射。

TimeControl 没有独立的全局启停字段。启用至少一条设备规则时服务运行；没有启用规则时 init 脚本停止进程。因此 App 首页只显示进程状态，实际启停入口位于每条设备规则。

## Dynamic DNS

目标固件包含 `luci-app-ddns`、`ddns-scripts`、`luci-app-ddns-go` 和 `ddns-go`。

DDNS Scripts：

- 配置与服务清单：UCI `ddns` 的 `global` / `service` section
- 域名运行状态：`luci.ddns.get_services_status`
- 守护进程、自启动、版本与服务列表更新时间：`luci.ddns.get_ddns_state`
- 总服务启停：`luci.setInitAction ddns enable|disable|start|stop`
- 单域名启停：写入 `service.enabled`，提交后仅在 DDNS 自启动已开启时重启服务
- 立即检查：执行 LuCI 源码同一 helper，`dynamic_dns_lucihelper.sh -S {section} -- start`

服务商用户名、密码、Token、自定义 URL 和脚本不在 App 卡片中显示。新增服务及敏感字段编辑进入原始 LuCI，避免复制一套不完整的服务商表单。

DDNS-Go：

- 配置：UCI `ddns-go.config`
- 运行状态：`service.list ddns-go`
- App 可切换 `enabled` 并提交应用配置
- WebUI 是否可打开由真实 `noweb`、`listen` 和运行状态决定

当前本机编译出的 `ddns-go` IPK 只包含 `/usr/bin/ddns-go`，`luci-app-ddns-go` IPK 只包含 LuCI 资源与 ACL，没有默认 init 脚本和 `/etc/config/ddns-go`。因此 App 不会仅凭编译选项显示一个不可用的 DDNS-Go 标签；只有路由器实际存在 UCI 配置时才开放该标签，运行状态仍以 `service.list` 为准。

## UPnP / PCP / NAT-PMP

目标固件包含 `luci-app-upnp` 与 `miniupnpd-iptables`。

- 配置：UCI `upnpd.config`
- 活动端口映射：`luci.upnp.get_status`
- 删除动态映射：`luci.upnp.delete_rule { token }`
- 服务状态：`service.list miniupnpd`
- 保存后：提交 UCI，并通过 `luci.setInitAction miniupnpd restart|stop` 使配置立即生效

App 原生管理 `enabled`、`enable_upnp`、`enable_natpmp` 和 `secure_mode`。活动映射每 5 秒在页面聚焦时刷新；删除后按协议、外部端口、内部地址和内部端口重新读取校验，不能仅依赖会在重启后重新编号的 token。

设计稿包含“强制转发”和“详细日志”，但目标固件的 `miniupnpd-iptables` init 脚本没有读取 `force_forwarding`，并把读取到 `logging` 的值错误地以 `log_output` 变量判断。为了避免无效开关，App 对这两项只展示兼容性说明，不执行伪保存；未来固件脚本修正后再原生开放。

`perm_rule` 访问控制列表涉及顺序、IPv4 网段及内外端口范围，当前进入原始 LuCI 编辑，App 只显示实际规则数量，不提供简化后可能改变防火墙语义的假编辑器。

## 系统维护

### 系统日志

- 读取：`log.read`
- App 支持刷新、级别筛选和文本搜索
- ubus 没有可靠的清空系统日志接口，因此不提供伪清空操作

### 定时重启

- 读取、写入：`file.read/write /etc/crontabs/root`
- 重载：`file.exec /etc/init.d/cron reload`
- App 只维护带 `wrtpilot:scheduled-reboot` 标记的元数据和任务
- 保存后再次读取确认，不覆盖用户已有的其他 cron 任务

### 立即重启

- 调用：`system.reboot`
- 执行前二次确认
- 调用成功后的断连是预期行为，App 进入探测和重连状态

## 已知兼容边界

- Web 浏览器通常会被路由器 CORS 与 Cookie 限制，真实管理以原生构建为准。
- 自签名 HTTPS 证书尚无原生信任流程。
- `luci-rpc.getHostHints`、温度节点等可选接口失败时降级为空值，不阻塞首页。
- OpenClash action 依赖当前安装版本保留这些路由；能力探测失败时页面展示错误，不回退到修改 OpenClash 文件。
