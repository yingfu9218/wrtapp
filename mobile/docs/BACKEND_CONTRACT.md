# WrtPilot 后端接口契约

本文对应当前源码实现，路由器参考源码为 `/Users/yingfu/www/lede`。

## 会话

请求：

```text
POST {baseUrl}/ubus
session.login { username, password }
```

后续 ubus 调用使用返回的 `ubus_rpc_session`。访问 LuCI action 和内嵌 LuCI 时使用同一个 session 作为 `sysauth_http` / `sysauth_https` Cookie。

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
network.reload
```

保存前校验 SSID、密码长度和加密方式，保存后重新读取 UCI 确认最终值。关闭或修改当前连接的 SSID 可能让 App 失联，因此 UI 必须提示影响；关闭操作必须二次确认。

环境扫描：

- 附近网络：`iwinfo.scan`
- 射频可用信道：`iwinfo.freqlist`
- 应用推荐信道：写入 `wifi-device.channel`，提交、回读校验并执行 `network.reload`

如果目标固件缺少对应 ubus 对象或 ACL，页面显示真实错误，不返回模拟成功。

## OpenClash

只使用 `/feeds/openclash/luci-app-openclash` 已有 action：

- `status`
- `toolbar_show`
- `refresh_log`
- `action?action=start|stop|restart`
- `switch_rule_mode?rule_mode=rule|global|direct`
- `update_config?filename=...`
- `flush_dns_cache`

高级配置打开原始 LuCI 页面。App 不修改 OpenClash 源码，也不通过 shell 拼接用户输入。

## OpenAppFilter

源码来源：`/Users/yingfu/www/lede/package/OpenAppFilter`。

### 基础过滤

- `appfilter.get_app_filter_base`
- `appfilter.set_app_filter_base`
- `appfilter.get_oaf_status`
- `appfilter.class_list`
- `appfilter.get_app_filter`
- `appfilter.set_app_filter`

### 时间规则

- 读取：`appfilter.get_app_filter_time`
- 保存：`appfilter.set_app_filter_time`
- 模式 `0`：固定时段列表
- 模式 `1`：指定星期内的允许/禁止动态循环
- 模式 `2`：每天上午、下午独立限额

App 的字段、星期编号、时间格式和校验必须与 LuCI 源码一致。后端要求结束时间晚于开始时间，因此当前不把跨午夜时段伪装为可保存。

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
