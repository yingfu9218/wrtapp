# OpenWrt 手机管理 App 产品规划

## 1. 固件与管理能力基线

分析对象：

- OpenWrt 源码：`/Users/yingfu/www/lede`
- 固件配置：`/Users/yingfu/www/lede/.config`
- 目标设备：Xiaomi RM1800，Qualcomm IPQ60xx，AArch64 Cortex-A53
- 管理基础：LuCI、uHTTPd、ubus、rpcd、UCI、iwinfo
- 网络能力：双栈 DHCP/DNS、PPPoE、Wi‑Fi、iptables/nftables、QCA NSS ECM、USB 存储

### 已启用的 LuCI 管理模块

| 模块 | LuCI 管理界面 | 手机 App 中的规划 |
| --- | --- | --- |
| LuCI 核心 | 状态、网络、无线、系统、日志、备份升级 | 首版原生支持 |
| IP/MAC 绑定 | 绑定规则、接口、IP、MAC | 设备详情中的“固定地址” |
| 定时重启 | 月/日/星期/时/分计划 | 自动化场景 |
| Dynamic DNS | 服务状态、IPv4/IPv6、供应商、日志 | 服务中心原生支持 |
| DDNS-Go | 服务开关、监听地址、DNS、更新间隔、WebUI | 服务中心简化管理 |
| 防火墙 | 区域、端口转发、流量规则、NAT、IP 集合、自定义规则 | 常用规则原生；高级规则谨慎开放 |
| frp Client | 服务端、代理、TLS、Token、日志 | 服务中心原生支持 |
| 带宽监控 nlbwmon | 主机/协议流量、周期、备份恢复 | 首页与设备详情原生展示 |
| OpenAppFilter | 用户、应用过滤、时间、特征库、统计 | 家长控制核心能力 |
| OpenClash | 状态、模式、订阅、节点、配置、日志、更新、诊断 | 首版状态/开关/模式/订阅；复杂配置 Web 回退 |
| 软件包管理 | 更新列表、安装、升级、删除、上传包 | 高级工具，强制风险确认 |
| TimeControl | 设备时段、每日配额、黑白名单、日志 | 家长控制核心能力 |
| TurboACC | NSS ECM、软硬件转发、FullCone、IPv6、TCP CCA | 加速中心原生支持 |
| udpxy | 组播接口、HTTP 端口、缓存、客户端限制 | 服务中心高级项 |
| UPnP | 服务开关、活动映射、ACL、PCP/NAT-PMP | 安全中心原生支持 |
| Vlmcsd | 服务状态、开关、外网访问、配置文件 | 服务中心高级项 |
| vsftpd | 基础设置、用户、匿名访问、日志 | 存储与共享 |
| Wake on LAN | 目标设备、接口、MAC、广播、唤醒 | 设备详情快捷操作 |

说明：`.config` 中存在 PassWall 和 Rclone 的 `INCLUDE_*` 子选项，但没有对应主应用 `CONFIG_PACKAGE_luci-app-passwall=y` 或 `CONFIG_PACKAGE_luci-app-rclone=y`，因此不把它们视为当前固件已启用的管理界面。Argon、Bootstrap、Material、OpenWrt 等主题只影响 Web LuCI，不进入手机 App 功能清单。

## 2. 产品定位

产品暂定名：**WrtPilot**

面向家庭和小型网络管理员，将 LuCI 的高频操作重组为移动端任务流：

1. 先看网络是否健康。
2. 快速识别和处置联网设备。
3. 一键修改 Wi‑Fi 与访客网络。
4. 统一查看代理、DDNS、穿透、加速等服务状态。
5. 将复杂且高风险的管理能力保留在“高级工具”中。

产品原则：

- 局域网优先，不依赖云端账号。
- 通过 HTTPS JSON-RPC 调用 uHTTPd/ubus/rpcd；不解析 LuCI HTML。
- 首次连接展示证书指纹，支持用户确认自签名证书。
- 凭据只存系统安全区；日志默认脱敏，不记录密码、Token 或订阅链接。
- 所有重启、升级、恢复、删除规则、开放 WAN 访问等操作二次确认。
- 页面按运行时能力探测显示，不能只依赖预置固件清单。

## 3. 信息架构

底部五个主入口：

1. **概览**
   - WAN 状态、公网 IPv4/IPv6、在线时长
   - CPU、内存、温度、实时上下行
   - Wi‑Fi 状态、在线设备数
   - OpenClash、TurboACC、DDNS 等关键服务
   - 重启、测速、访客 Wi‑Fi、网络诊断快捷操作

2. **设备**
   - 在线/离线设备、搜索与分组
   - IP、MAC、接口、信号、速率、实时/累计流量
   - 改名、固定 IP、限时、配额、应用过滤、拉黑
   - Wake on LAN

3. **Wi‑Fi**
   - 2.4 GHz / 5 GHz SSID、密码、加密、信道、功率
   - 访客网络、定时开关、二维码分享
   - 修改后统一展示影响范围并确认重载无线

4. **服务**
   - 网络服务：OpenClash、DDNS、DDNS-Go、frp
   - 安全与性能：防火墙、UPnP、TurboACC
   - 家庭管理：TimeControl、OpenAppFilter
   - 局域网与存储：WOL、vsftpd、udpxy、Vlmcsd
   - 每项显示运行状态、最近错误、首要快捷开关

5. **系统**
   - 主机名、时间、时区、系统版本、内核、存储
   - 日志、备份与恢复、固件升级、定时重启
   - 软件包管理、LuCI Web 回退、连接与证书设置

## 4. 首版范围

### P0：可用闭环

- 路由器发现、手动地址、登录、证书确认、会话保持
- 首页健康概览与实时刷新
- 在线设备列表和设备详情
- Wi‑Fi 基础设置与访客网络
- WAN/LAN/DHCP 基础状态
- 重启、备份、系统日志
- 服务中心的运行状态与启停

### P1：固件特色

- nlbwmon 流量统计
- TimeControl 配额与时段
- OpenAppFilter 应用访问控制
- OpenClash 状态、模式、订阅更新和基础诊断
- TurboACC 状态与安全切换
- DDNS、frp、UPnP、WOL

### P2：高级管理

- 防火墙规则编辑器
- vsftpd、udpxy、Vlmcsd 完整配置
- 软件包安装、升级、删除
- 固件上传与刷写
- OpenClash 复杂 YAML、节点和规则编辑

## 5. 技术接入边界

推荐采用“能力适配器”：

- `SessionAdapter`：`ubus session.login`、会话续期、权限错误处理。
- `SystemAdapter`：`system`、`luci-rpc`、`file` 只读方法。
- `NetworkAdapter`：`network.interface.*`、`network.device`、UCI `network/dhcp/wireless`。
- `DeviceAdapter`：host hints、DHCP lease、ARP/neigh、iwinfo、nlbwmon。
- `ServiceAdapter`：`service list`、init action、各 LuCI 应用专用 ubus 对象。
- `UciTransaction`：读取、暂存、差异预览、commit、reload；失败时提供回滚提示。

OpenClash 等旧式 Lua 控制器有大量 LuCI HTTP action，首版只调用稳定的状态/动作入口或封装一个受限 rpcd 插件；不在客户端复刻任意 shell 调用。OpenAppFilter 和 TimeControl 已有较完整 ubus/RPC 入口，优先原生接入。

## 6. UI 方向

- 视觉：白色/冷灰底，深色文字，技术蓝为唯一主强调色；状态颜色仅用于成功、警告、故障。
- 字体：Geist 用于标题，Inter 用于正文，IBM Plex Mono 用于 IP、速率和系统数据。
- 组件：细线框、紧凑状态标签、少量圆角；避免把每条数据都包成卡片。
- 交互：关键开关和快捷操作置于拇指可达区域；危险操作使用红色文字与明确结果描述。
- 数据表达：实时上下行使用轻量柱状/面积表达；设备与服务优先用状态、名称和关键指标，隐藏低频配置。

## 7. 设计确认点

在进入程序开发前，需要确认：

1. 产品名和中文文案基调。
2. 五个底部主入口是否符合使用习惯。
3. 首版是否以 P0 + OpenClash/TimeControl 为范围。
4. 技术蓝、白灰、偏工程化的视觉方向。
5. iOS 与 Android 是统一跨平台视觉，还是分别贴近系统规范。

## 8. UI 入口闭环清单

当前 `design.pen` 共 38 个手机界面，主入口与管理页面的对应关系如下：

| 主入口 | 已补齐的目的页 |
| --- | --- |
| 连接路由器 | 手动添加、证书确认、路由器连接设置 |
| 网络概览 | 设备健康详情、网络诊断、通知中心、危险操作确认与执行状态 |
| 设备管控 | 上网时段与配额、应用过滤、固定 IP/MAC、添加设备 |
| Wi‑Fi 管理 | 频段设置、环境扫描、访客 Wi‑Fi/二维码、定时与高级设置 |
| 服务中心 | 全部 17 项 LuCI 服务目录；TimeControl、OpenAppFilter、TurboACC、Dynamic DNS、frp、UPnP 原生管理 |
| OpenClash | 状态与模式、配置与订阅、实时日志与诊断 |
| 系统管理 | 备份恢复、固件升级、系统日志、定时重启、软件包管理 |

未设计为原生页面的防火墙、DDNS-Go、Wake on LAN、vsftpd、udpxy、Vlmcsd、带宽监控等高级能力，会明确标记为 **LuCI Web**，并先经过统一的跳转确认页，不再使用容易误解的普通管理箭头。

重启、刷写固件、恢复备份、拉黑设备、清理日志及软件包变更等操作，统一复用“影响说明 → 二次确认 → 执行进度 → 成功/失败”的交互规范。
