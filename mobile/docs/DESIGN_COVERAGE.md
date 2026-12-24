# design.pen 页面覆盖核对

核对时间：2026-07-28。设计稿共 38 个顶层手机页面/状态页。

## 已有原生实现

- 01 连接路由器（含多个已保存账号）
- 02 网络概览
- 03 在线设备
- 04 设备管控（设备详情 + TimeControl 入口）
- 05 Wi-Fi 管理
- 06 服务中心
- 07 OpenClash
- 08 系统管理
- 09 手动添加路由器（整合在连接页）
- 11 设备健康详情
- 12 网络诊断
- 13 上网时段与配额
- 14 应用过滤（含固定时段、动态循环和每日限额）
- 17 Wi-Fi 频段设置中的 SSID、加密、密码、隐藏广播编辑
- 18 Wi-Fi 环境扫描、信道占用和推荐信道应用
- 22 TimeControl 服务
- 23 OpenAppFilter 服务
- 25 Dynamic DNS 管理
- 27 UPnP 安全管理
- 30 LuCI Web 跳转
- 31 路由器与连接设置中的账号保存、添加与切换
- 34 系统日志
- 35 定时重启
- 37 常用危险操作确认（重启、停用服务、关闭 Wi-Fi）

## 部分原生实现，复杂设置交给 LuCI

- 21 全部服务：当前服务中心只列固件实际检测到的服务
- 28 OpenClash 配置与订阅：配置切换、订阅更新与流量、节点/规则提供者原生；YAML/覆写交给 LuCI
- 29 OpenClash 日志与诊断：插件日志、核心日志和日志级别原生

## 暂未实现，当前 App 不展示伪入口

- 10 证书确认
- 15 固定 IP 与 MAC 绑定
- 16 添加设备
- 20 Wi-Fi 定时与高级设置
- 24 TurboACC 设置
- 26 frp Client 管理
- 32 备份与恢复
- 33 固件升级
- 36 软件包管理

## 已明确延期

- 19 访客 Wi-Fi 与二维码
- 38 通知中心
- 自动优化

## 数据能力说明

- OpenClash：UCI + LuCI action + Clash External Controller API。策略组、活动连接和运行设置页按 LuCI 与控制器能力补充，设计稿没有对应节点。
- Wi-Fi：`network.wireless` + UCI `wireless`，提交后自动重载。
- OpenAppFilter：7.x 的 `fwx.common` 接口。旧设计稿中的“指定应用/全部应用”和全局时间规则已被多规则模型取代；规则编辑、访问控制和白名单页面依据 LuCI 源码实现，设计稿尚未补充对应节点。
- MetaCubeXD：OpenClash 控制器自带的面板，内嵌 WebView，设计稿没有对应节点。
- 设备健康：system/network/service 实时数据。固件没有统一的 24 小时历史指标接口，因此当前不画模拟历史图。
- 网络诊断：由路由器执行 ping、DNS 查询，并读取 WAN 与 OpenClash 状态。
- Dynamic DNS：`luci.ddns` + UCI `ddns` / `ddns-go`；敏感服务商字段交给 LuCI。
- UPnP：`luci.upnp` + UCI `upnpd` + `miniupnpd`；ACL 规则编辑交给 LuCI。
