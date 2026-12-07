# 微信接入

- AppID: `wx3c9eab2cae40ff27`
- 单机客户端不需要 AppSecret；严禁将 AppSecret、上传私钥或账号凭据加入仓库。
- 目标：微信小游戏 Android，非独立 APK。
- Cocos Creator 版本：3.8.8。
- 在 Cocos 构建面板选择微信小游戏，填写上述 AppID，生成构建目录后用微信开发者工具打开。
- 微信登录用户需要是该小游戏的管理员或开发成员。
- 开发者工具点击「预览」，Android 手机使用相应微信扫码。需要调试日志时使用「真机调试」。

## 命令行构建

编辑器路径不写死在仓库里，通过环境变量 `COCOS_CREATOR` 指定（`.app` 目录或其中的可执行文件均可）。官方下载：https://www.cocos.com/en/creator-download 。

```sh
# 以下命令均在仓库根目录执行
export COCOS_CREATOR=/Applications/Cocos/Creator/3.8.8/CocosCreator.app   # 按本机实际安装位置填写

npm run build:wechat   # 构建到 build/wechatgame，并自动运行 verify:wechat
npm run build:web      # 构建 Web Mobile 到 build/web-mobile（供 npm run test:cocos 使用）
```

`tools/cocos-build.mjs` 封装了 Cocos 命令行：Cocos 构建成功时退出码为 **36**，脚本会把它转换为 0；同一时间只允许一个构建（目录锁 `/tmp/qrboy-cocos.lock`）。等价的原始命令：

```sh
"$COCOS_CREATOR/Contents/MacOS/CocosCreator" --project "$PWD" --build "configPath=$PWD/build-configs/wechatgame.json"
```

构建配置位于 `build-configs/wechatgame.json`，产物在 `build/wechatgame`，微信开发者工具登录后导入该目录。

## 构建检查

`npm run verify:wechat`（`build:wechat` 会自动执行）检查：

- `assets/resources` 下的每个图片、音频都已打进 `build/wechatgame/assets/resources/native`，且文件头有效。角色动画使用标准 PNG，避免微信预览过滤 WebP。
- 主包体积（不含 `game.json` 声明的分包）< 4MB，超过 3.5MB 时警告；总包 < 30MB。超限时会列出最大的文件。

Cocos 脚本类型检查：`npm run typecheck`（依赖编辑器生成的 `temp/`，新克隆的仓库需先用编辑器打开一次或运行一次 `npm run build:web`）。

## 上线前检查清单

审核规则以微信公众平台当时公布的为准；标「人工」的项需要开发者本人确认或办理，代码无法替代。

### 资质与合规（人工）

- [ ] 游戏类目对应的**版号**（网络游戏出版物号）已取得，或已确认当前类目/形态可豁免。办理周期长，应最早启动。
- [ ] **计算机软件著作权**登记证书已取得，著作权人与小游戏主体一致。
- [ ] **适龄提示**：已在开屏或首页展示适龄标识（如 8+/12+/16+），并按要求在平台填写。
- [ ] **健康游戏忠告**：启动页展示完整的《健康游戏忠告》全文。
- [ ] **防沉迷 / 实名**：确认是否接入平台实名认证与未成年人防沉迷（含充值时）。
- [ ] **用户隐私保护指引**：已在公众平台「用户隐私保护指引」中如实填写所收集的信息（本游戏仅本地存档，如接入埋点/分享/广告需补充说明）；调用相关接口前按要求获得授权。
- [ ] **自查报告**：已在提审时按平台模板填写并上传游戏自查报告。
- [ ] 游戏名称、图标、简介、截图与实际内容一致，不含侵权素材；美术、音效的来源与授权已留档。

### 包体与性能

- [ ] `npm run build:wechat` 通过：主包 < 4MB，资源均已打包。
- [ ] `assets/resources` 中没有未使用的资源（`resources` 目录会被整体打包）。
- [ ] 中端 Android 真机连续游玩 15 分钟：稳定 60 帧（低端机不低于 30 帧），内存 < 300MB，无发热降频导致的明显卡顿。
- [ ] iOS 真机至少验证一台（音频解锁、触控、刘海安全区）。
- [ ] 不同长宽比（16:9、19.5:9、20:9、平板）截图验收，无黑边遮挡与刘海/底部手势条遮挡。

### 平台功能

- [ ] 转发菜单与分享卡片标题/图片正常。
- [ ] 切后台再回来：游戏暂停且可继续；来电/闹钟打断后音频恢复。
- [ ] `wx.onError` 错误上报可见；关键埋点（每局时长、死亡原因、选卡）可收到。
- [ ] 设置中的音乐、音效、震动开关生效并持久保存；最高纪录与局外成长存档在重启后保留。

### 发布流程

- [ ] `npm run test:all` 与 `npm run test:cocos` 全部通过；`npm run typecheck` 无错误。
- [ ] 版本号（`package.json` 的 `version`）与开发者工具上传版本号一致，并写好版本说明。
- [ ] 体验版至少经过一轮非开发人员试玩。
