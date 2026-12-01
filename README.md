# 千刃小侠 · QRBoy

古风 Q 版竖屏单机转刀无尽生存原型。独立仓库：https://github.com/YuLiGod/QRBoy

## 试玩

```sh
npm ci
npm run build:preview
npm run preview
```

打开 http://localhost:4173 。小型浮动轮盘移动：轻推慢走，推住保持移动，松手即停；电脑也可使用 WASD / 方向键。飞刀自动攻击，击败敌人收集碎片与经验，升级三选一；150 秒出现 Boss。右上角暂停，切换窗口自动暂停。

## 当前实现

- 刀片锋锐（身体伤害）与坚韧（碰刀消耗）独立。
- 碰刀双方各消耗 1 坚韧，短暂弹开；品质强化增加刀片坚韧。
- 最后一把刀不碎，碰刀后失去格挡与攻击能力 0.65 秒，不能作为永久护盾。
- 碎片优先补刀，补刀继承品质与坚韧。刀片容量最多 12。
- 根骨、气运、身法、刀阵进阶、疾旋、添刃与护符选择。
- 基础移动速度略降；玩家与怪物实体互挡，可沿身体边缘绕行，快速拖动不穿身。
- 小怪、疾行怪、重甲怪、精英、Boss 与范围攻击预警。
- 1260×1800 探索地图、跟随镜头、地标和小地图；附近刷怪并主动追击，减少找怪时间。
- 胜负结算、重开、浏览器本地击杀纪录。

已接入第一版古风 Q 版角色、竹石装饰和地面纹理；角色现采用待机与 6 帧跑步循环，按实际位移播放，支持左右转向。素材位于 assets/resources/art，头像位于 assets/branding。

## 代码

- assets/scripts/core.ts：无引擎依赖的战斗模型。
- assets/scripts/BladeGame.ts：Cocos 场景组件。
- preview/paint.ts、preview.ts：浏览器原型画面与操作。
- assets/scripts/joystick.ts、world.ts：浮动轮盘与地图显示配置。
- tests：碰刀、保底刀、补刀、升级、Boss 与长局稳定性测试。

Cocos 编辑器固定 3.8.8，已安装至 /Applications/CocosCreator-3.8.8。已构建 Web Mobile 与微信小游戏，微信包约 1.8MB。微信构建与真机步骤见 docs/WECHAT.md。

## 验证

```sh
npm test
```

当前是无尽生存原型，已具备第一版美术与碰刀音效；更多方向动画、完整装备仓库、广告、上线审核及 Android 真机验收仍待后续完善。不需要服务器或 AppSecret。

## Cocos 验证

引擎 Web Mobile 构建后，运行 `npx playwright test --config=playwright.cocos.config.mjs` 检查引擎触控与升级选卡。
