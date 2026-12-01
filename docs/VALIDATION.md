# 原型验证 · 2026-12-01

## 战斗模型
`npm test`：13 项通过，覆盖三弱刀换一强刀、最后一刀保护与死亡、碎片补刀继承、暂停/选卡冻结、Boss 胜利、碰撞冷却、品质修复、长局稳定性。

## 浏览器操作
`npm run test:browser`：通过。手机尺寸下拖动移动、暂停恢复、升级选卡、失败重开。无 JavaScript 运行时异常。

## Cocos 构建与操作
官方 3.8.8 安装包，macOS 签名验证通过；编辑器安装在 `/Applications/CocosCreator-3.8.8`。

Web Mobile 与微信小游戏均构建成功（Cocos CLI 成功退出码为 36）。引擎 Web 页面完成截图检查；`npx playwright test --config=playwright.cocos.config.mjs` 验证实际 Cocos 场景的触控移动与升级选卡通过。

微信模块精简后构建目录约 1.8MB，AppID 已写入生成的 project.config.json，竖屏配置正确。未执行上传和发布。

## 待完成
- 微信开发者工具已登录，已成功导入 `build/wechatgame`；模拟器显示战斗场景，Errors 为 0。CLI preview 成功，预览包 1,843,607 字节，二维码保存在 local/wechat-preview.png（不提交临时预览二维码）。
- 尚未完成 Android 真机性能与兼容性测试。
- GitHub 账号 YuLiGod 已认证，main 已推送。认证 helper 仅配置在本仓库 .git/config，未改动全局 Git 或其他仓库。
- 正式美术、音效、装备扩展与游戏平衡还需后续迭代。

## 拖动修复验证 · 2026-12-01

新增停手无漂移、立即反向、边界/暂停限制和快速拖动路径碰撞测试。浏览器与实际 Cocos Web Mobile 触控测试均验证：保持触摸但不移动时角色停下；反向小幅滑动无需跨过首次按下原点；松手后位置稳定。仍需 Android 用户复测实际跟手感与帧率。

## 速度与身体碰撞验证 · 2026-12-01

新增正面快速拖动阻挡、切向滑行、Boss 半径、1000 次随机连续拖动的边界与多怪约束、生成避让和死亡怪物不阻挡测试。原有碰刀及无惯性输入测试继续通过。
