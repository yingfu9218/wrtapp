# WrtPilot

WrtPilot 是一款面向 OpenWrt/LEDE 的跨平台手机管理 App。项目使用 Expo SDK 57、React Native、TypeScript 和 Expo Router，设计来源为根目录的 `design.pen`。

项目的核心要求是：页面展示的状态和操作必须由路由器真实接口支撑。复杂或版本差异较大的管理能力可以交给原始 LuCI，不能用静态数据伪装成可用功能。

## 当前状态

当前 App 版本为 `1.2.0`，Android `versionCode` 为 `9`。

已实现：

- 多路由器账号保存、登录和快速切换。
- 网络概况、WAN 状态、在线设备、CPU、内存、温度、延迟和实时流量。
- 概况页与设备健康页的实时资源每 3 秒刷新。
- 设备列表、设备详情和 TimeControl 管控入口。
- Wi‑Fi 启停、SSID、加密方式、密码和隐藏广播编辑。
- Wi‑Fi 环境扫描、附近网络、信道占用分析和推荐信道应用。
- OpenClash 状态、流量、连接、延迟、运行控制和代理模式切换。
- OpenClash 策略组节点切换与测速、活动连接管理、配置切换与订阅更新、节点/规则提供者更新、TUN/混合模式与常用开关、插件与核心日志。
- MetaCubeXD 管理面板内嵌，自动登录控制器。
- OpenAppFilter 7.x 多规则应用过滤、访问控制（时段、时长、流量）和白名单。
- TimeControl 规则新增、编辑、启停、删除和配额管理。
- Dynamic DNS 服务状态、域名启停、立即检查和 DDNS-Go 管理入口。
- UPnP/PCP/NAT-PMP 服务设置、活动端口映射和映射删除。
- 设备健康、网络诊断、系统日志、定时重启和安全重启。
- 未原生化的高级设置通过当前会话打开 LuCI Web。
- 与真实连接隔离的演示模式。

暂不实现：

- 访客 Wi‑Fi。
- 通知中心。
- 自动优化。
- 固件升级、备份恢复和软件包管理的原生写操作。
- OpenClash YAML、节点、覆写等复杂配置编辑。

## 技术架构

```text
design.pen
    │
    ▼
Expo Router 页面
    │
    ▼
RouterRepository
    │
    ├── UbusClient ── ubus / rpcd / UCI
    ├── LuCI HTTP ─── 现有 LuCI action 与 WebView
    └── Controller ── OpenClash External Controller
```

主要目录：

```text
wrtapp/
├── AGENTS.md
├── README.md
├── PRODUCT_PLAN.md
├── design.pen
├── design-preview/
└── mobile/
    ├── app.json
    ├── package.json
    ├── android/
    ├── docs/
    │   ├── BACKEND_CONTRACT.md
    │   └── DESIGN_COVERAGE.md
    └── src/
        ├── app/                 Expo Router 页面
        ├── components/          通用 UI
        ├── data/                RouterRepository 与演示数据
        ├── lib/rpc/             ubus / LuCI 客户端
        ├── state/               登录会话和多路由器状态
        ├── theme/               设计令牌
        └── types/               路由器领域类型
```

## OpenWrt 接口

目标固件参考：

- 源码：`/Users/yingfu/www/lede`
- 编译配置：`/Users/yingfu/www/lede/.config`
- TimeControl：`/Users/yingfu/www/lede/package/luci-app-timecontrol`
- OpenAppFilter：`/Users/yingfu/www/lede/package/OpenAppFilter`

| 功能 | 主要接口 |
| --- | --- |
| 登录 | `session.login` |
| 系统信息 | `system.board`、`system.info` |
| WAN | `network.interface.dump` |
| 设备 | `luci-rpc.getHostHints`、`iwinfo.assoclist` |
| Wi‑Fi | `luci-rpc.getWirelessDevices`、UCI `wireless`（提交后由 procd 自动重载） |
| 环境扫描 | `iwinfo.scan`、`iwinfo.freqlist` |
| 服务状态 | `service.list` |
| 系统日志 | `log.read` |
| 定时重启 | `file.read/write /etc/crontabs/root`、`/etc/init.d/cron reload` |
| 路由器重启 | `system.reboot` |
| OpenClash | UCI、LuCI action、External Controller |
| OpenAppFilter 7.x | `fwx.common` ubus 接口 |
| TimeControl | UCI、进程状态文件、配额命令和日志 |
| Dynamic DNS | `luci.ddns`、UCI `ddns` / `ddns-go`、官方更新 helper |
| UPnP | `luci.upnp`、UCI `upnpd`、`miniupnpd` 服务 |
| 网络诊断 | 路由器侧 `ping`、`nslookup`、WAN 和服务状态 |

本机 `.config` 已包含 `logd`、`iwinfo`、`rpcd-mod-iwinfo`、`luci-mod-network`、`luci-mod-status`、`luci-mod-system`、`luci-app-ddns`、`luci-app-ddns-go`、`luci-app-upnp` 和 `miniupnpd-iptables`，能够支撑当前系统、无线、DDNS 与 UPnP 管理功能。

## 开发环境

最近验证通过的本机环境：

- macOS
- Node.js `22.18.0`
- npm `11.5.2`
- OpenJDK `17.0.16`
- Android Debug Bridge `36.0.0`
- Android compile/target SDK 36
- Gradle Wrapper 9.3.1

首次安装依赖：

```bash
cd /Users/yingfu/test/wrtapp/mobile
npm ci
```

如果本机没有配置 Android 环境，至少需要设置：

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
```

## 本地开发

在 `mobile/` 目录执行：

```bash
npm run start
```

Android 开发构建：

```bash
npm run android
```

iOS：

```bash
npm run ios
```

Web 仅适合布局和演示模式预览。真实路由器连接可能受到浏览器 CORS、Cookie 和局域网安全策略限制：

```bash
npm run web
```

代码检查：

```bash
npm run typecheck
npm run lint
```

## Android APK 打包

日常打包不需要重复执行 prebuild。直接运行：

```bash
cd /Users/yingfu/test/wrtapp/mobile
npm ci
npm run typecheck
npm run lint
npm run android:apk
```

`android:apk` 实际执行：

```bash
cd android
NODE_ENV=production ./gradlew :app:assembleRelease \
  --no-daemon \
  -I ../gradle-mirror.init.gradle
```

APK 输出位置：

```text
/Users/yingfu/test/wrtapp/mobile/android/app/build/outputs/apk/release/app-release.apk
```

查看文件和 SHA-256：

```bash
ls -lh android/app/build/outputs/apk/release/app-release.apk
shasum -a 256 android/app/build/outputs/apk/release/app-release.apk
```

只有在 `app.json` 原生插件、包名、权限或其它原生配置发生变化时才考虑重新生成 Android 工程：

```bash
npm run android:prebuild
```

执行 prebuild 前应先检查 `mobile/android/` 中的手工配置，避免被生成流程覆盖。

## 安装与启动验证

确认设备：

```bash
adb devices -l
```

在 `mobile/` 目录安装或覆盖安装：

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

冷启动：

```bash
adb shell am force-stop com.yingfu.wrtpilot
adb logcat -c
adb shell monkey \
  -p com.yingfu.wrtpilot \
  -c android.intent.category.LAUNCHER \
  1
```

检查关键错误：

```bash
adb logcat -d -v brief \
  '*:S' \
  AndroidRuntime:E \
  ReactNativeJS:E \
  Expo:E
```

确认安装版本：

```bash
adb shell dumpsys package com.yingfu.wrtpilot \
  | grep -E 'versionCode|versionName|lastUpdateTime'
```

## 版本更新

交付新 Android 包时同时修改：

1. `mobile/app.json` 中的 `expo.version`。
2. `mobile/app.json` 中的 `expo.android.versionCode`。
3. `mobile/android/app/build.gradle` 中的 `versionName`。
4. `mobile/android/app/build.gradle` 中的 `versionCode`。

`versionCode` 必须递增，否则部分设备可能拒绝覆盖安装。

## 签名说明

当前 `release` 构建仍使用 `mobile/android/app/debug.keystore`，只适合内部测试安装。

正式发布前必须：

- 创建并妥善备份独立 release keystore。
- 使用环境变量或本机私有配置传入密钥信息。
- 不把 keystore 密码、路由器密码或服务 Token 提交到仓库。
- 用正式证书重新构建并验证升级安装。

## 交互与安全边界

- OpenClash 源码不做修改。
- 定时重启只修改带 WrtPilot 标记的 cron 行。
- 系统日志只读，不用非标准命令实现清空。
- 推荐信道只从 `iwinfo.freqlist` 返回的可用信道中选择。
- Wi‑Fi reload、停止代理和重启路由器造成的短暂失联是预期行为。
- 危险操作必须二次确认，并显示执行进度和结果。
- 自签名 HTTPS 证书当前仍需要系统信任，App 不提供“忽略证书错误”。
- 固件没有统一历史指标接口，因此 App 不绘制虚构的 24 小时历史数据。

## 相关文档

- [项目协作规则](AGENTS.md)
- [产品规划](PRODUCT_PLAN.md)
- [后端接口契约](mobile/docs/BACKEND_CONTRACT.md)
- [设计页面覆盖](mobile/docs/DESIGN_COVERAGE.md)
