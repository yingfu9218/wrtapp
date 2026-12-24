# WrtPilot 项目协作约定

本文件适用于仓库根目录及其全部子目录。项目目标是开发一款能够真实管理 OpenWrt 的跨平台手机 App，而不是只展示静态数据的 UI 外壳。

## 关键目录

- `design.pen`：产品设计源文件，是页面结构、文案和视觉样式的主要依据。
- `mobile/`：Expo SDK 57 + React Native + TypeScript 应用。
- `mobile/src/app/`：Expo Router 页面和路由。
- `mobile/src/data/router-repository.ts`：真实路由器能力的统一数据仓库。
- `mobile/src/lib/rpc/ubus-client.ts`：ubus、LuCI HTTP 和文件执行客户端。
- `mobile/src/data/demo.ts`：与真实模式隔离的演示数据。
- `mobile/src/types/router.ts`：路由器领域模型。
- `mobile/docs/`：接口契约和设计覆盖明细。
- `/Users/yingfu/www/lede`：本机 OpenWrt/LEDE 参考源码。
- `/Users/yingfu/www/lede/.config`：目标固件编译配置。

## 设计文件规则

- `.pen` 文件不能使用普通文件读取、搜索或 JSON 工具解析，只能通过 Pencil MCP 工具访问。
- 实现页面前应读取对应设计节点，核对标题、文案、图标、间距和交互状态。
- 已有页面和组件优先修改或复用，不重复创建同类实现。
- 设计稿展示的字段必须确认路由器有真实接口支撑；没有接口时，应删除、降级或明确说明，不能展示模拟状态。

## 产品和接口原则

- 所有真实模式数据都必须来自 ubus、UCI、rpcd、LuCI 现有 action、服务接口或明确受控的系统文件。
- 页面不能直接拼装 RPC 请求。路由器访问统一放在 `RouterRepository`，底层传输统一放在 `UbusClient`。
- 可选接口失败时尽量局部降级，不应让单个温度、存储或服务接口阻塞整个概况页。
- 写操作完成后尽可能读回校验；UCI 修改应按功能需要执行 `commit`、`apply` 或对应 reload。
- 未安装或未探测到的服务不能显示为可操作状态。
- 高级或版本差异大的功能可以跳转原始 LuCI，但必须明确标注为 LuCI Web。
- 不记录或输出密码、ubus session、OpenClash secret、订阅地址等敏感数据。

## 已确定的功能边界

- OpenClash：不得修改 OpenClash 源码。只使用现有 UCI、LuCI action 和 Clash External Controller API；rpcd ACL 未放行其 init 脚本与 `pidof`，不要改用 `file.exec`。
- TimeControl：以 `/Users/yingfu/www/lede/package/luci-app-timecontrol` 为准。它没有独立全局启停字段，运行状态和规则启用状态不能混为一谈。
- OpenAppFilter：仅支持 7.x，以固件 `fwx` ubus 对象的 `common` 方法和 LuCI 源码为准。应用过滤按时段生效；访问控制支持禁止时段、每日时长和每日流量。
- 定时重启：只维护 `/etc/crontabs/root` 中带 `wrtpilot:scheduled-reboot` 标记的内容，不能覆盖用户其它 cron 任务。
- 系统日志：使用官方 `log.read`。没有标准清空接口时不使用伪造或高风险命令提供“清空日志”。
- 环境扫描：使用 `iwinfo.scan`；推荐信道前先读取 `iwinfo.freqlist`，只推荐当前射频可用信道。
- 访客 Wi‑Fi、通知中心和自动优化当前明确延期，不添加空入口。

## React Native 开发约定

- 保持 Expo Router 文件路由结构，新增页面后同步登记 `mobile/src/app/_layout.tsx`。
- 使用现有 `AppText`、`Screen`、`TopBar`、`Card`、`PrimaryButton`、`Chip` 和主题令牌。
- 真实类型定义放在 `mobile/src/types/router.ts`，不要在多个页面重复定义同一领域模型。
- 新能力同时提供演示数据或演示分支，但演示模式不得污染真实仓库状态。
- 页面加载使用现有异步数据模式，并完整处理加载、错误、空数据、刷新和操作中状态。
- 轮询只在页面聚焦时运行，离开页面必须停止；避免并发请求堆积。
- 概况、设备健康和 OpenClash 的实时指标当前按 3 秒刷新，新增轮询应沿用前台可见、静默失败、保留最后有效数据的原则。
- 危险操作必须包含影响说明、二次确认、执行状态和明确结果。
- Wi‑Fi reload、服务停止、重启等可能使 App 失联的操作，应把短暂断线视为预期状态。

## 开发流程

1. 先检查 `design.pen`、现有页面和相关 LuCI/ubus 源码。
2. 确认目标固件 `.config` 已包含所需软件包和 rpcd ACL。
3. 在 `RouterRepository` 实现并验证数据能力。
4. 接入类型、演示数据、页面、导航和错误处理。
5. 运行类型检查和 ESLint。
6. 对高风险写操作检查参数、读回结果和断线行为。
7. 需要交付 Android 包时构建 Release APK、安装并检查冷启动日志。
8. 功能状态变化后同步更新根 `README.md` 和 `mobile/docs/`。

## 常用命令

在 `mobile/` 目录执行：

```bash
npm ci
npm run typecheck
npm run lint
npm run android
npm run android:apk
```

Release APK：

```text
mobile/android/app/build/outputs/apk/release/app-release.apk
```

安装与启动检查：

```bash
adb devices -l
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am force-stop com.yingfu.wrtpilot
adb logcat -c
adb shell monkey -p com.yingfu.wrtpilot -c android.intent.category.LAUNCHER 1
adb logcat -d -v brief '*:S' AndroidRuntime:E ReactNativeJS:E Expo:E
```

## 版本与发布

- App 版本需要同步更新 `mobile/app.json` 和 `mobile/android/app/build.gradle`。
- `versionCode` 每次交付 Android 安装包都应递增。
- 当前 Release 变体仍使用 debug keystore，仅供内部安装测试，不能用于应用商店或正式分发。
- 正式发布前必须配置独立 release keystore，并确保密钥和密码不进入仓库。

## 完成标准

- `npm run typecheck` 通过。
- `npm run lint` 通过且没有警告。
- Android Release 构建成功。
- 新增路由可以实际进入，加载、错误和空状态正常。
- 真机能力与本机 LEDE 源码、ACL 和 `.config` 相符。
- 页面没有无法执行的按钮、虚构数据或与 LuCI 行为冲突的交互。
