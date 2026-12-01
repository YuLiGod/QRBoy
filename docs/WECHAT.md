# 微信接入

- AppID: `wx3c9eab2cae40ff27`
- 单机客户端不需要 AppSecret；严禁将 AppSecret、上传私钥或账号凭据加入仓库。
- 目标：微信小游戏 Android，非独立 APK。
- Cocos Creator 版本：3.8.8。
- 在 Cocos 构建面板选择微信小游戏，填写上述 AppID，生成构建目录后用微信开发者工具打开。
- 微信登录用户需要是该小游戏的管理员或开发成员。
- 开发者工具点击「预览」，Android 手机使用相应微信扫码。需要调试日志时使用「真机调试」。
- 已完成微信小游戏构建；尚未完成 Android 真机验收。开发者工具已登录并成功导入，模拟器战斗画面正常；已生成手机预览二维码。

## 本机编辑器
安装位置：`/Applications/CocosCreator-3.8.8/CocosCreator.app`。官方来源：https://www.cocos.com/en/creator-download ，已验证 macOS 应用签名。

构建配置位于 `build-configs/wechatgame.json`。命令行：

```sh
/Applications/CocosCreator-3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator --project /Users/icourt/ai/blade-xia --build 'configPath=/Users/icourt/ai/blade-xia/build-configs/wechatgame.json'
```

已生成构建目录：`/Users/icourt/ai/blade-xia/build/wechatgame`。微信开发者工具登录后导入该目录。

预览前运行 `npm run verify:wechat`，检查角色 PNG 与草地 JPG 已进入构建目录。角色动画使用标准 PNG，避免微信预览过滤 WebP。
