# 千刃小侠 · QRBoy

古风 Q 版竖屏单机转刀无尽生存原型。独立仓库：https://github.com/YuLiGod/QRBoy

## 试玩

```sh
npm ci
npm run build:preview
npm run preview
```

打开 http://localhost:4173 。大轮盘闲置时位于底部正中，可在底部限定区域起手并随手指拖动，轻推并保持即可持续移动，回中或松手停止；电脑可使用 WASD / 方向键。普通怪给经验，精英与 Boss 同时给经验和飞刀，靠近路边飞刀会自动吸附。首个 Boss 在 75 秒出现。

## 当前实现

- 竖屏无尽生存、1260×1800 灰褐石板庭院、竹子与零散草丛、附近刷新、追击、小地图。
- 每局随机灰石障碍，角色和怪物有实体碰撞，出生区与石块之间保留通路。
- 刀片独立品质与坚韧；最后一刀保留，但破损时短暂失效。
- 等级增加刀阵容量，普通上限 40，万刃流上限 48；顺时针单双圈排布。
- 十种三层强化：输出、破阵、护刃、暴击、吸血、根骨、身法与气运等。
- 银卡用于普通升级；每五级紫卡、每十级金卡，突破奖励替代该次普通强化。
- 三种互斥绝技：万刃归宗、摧锋、血战，在金卡等级按流派条件提供；银卡每局两次免费刷新。
- 吸血按实际伤害与共享每秒上限结算，不通过碰刀或溢出伤害回血。
- 刀卫、疾袭、飞镖三种精英与有范围预警的 Boss。
- 玉牌气血/修为槽、精英数值血量、流派状态与十个强化印章。
- 实体碰撞、限定区域跟随摇杆、低帧率分步推进、暂停与重开。

已接入第一版古风 Q 版角色、竹石装饰和地面纹理；角色现采用待机与 6 帧跑步循环，按实际位移播放，支持左右转向。素材位于 assets/resources/art，头像位于 assets/branding。

## 代码

- assets/scripts/core.ts：无引擎依赖的战斗模型。
- assets/scripts/BladeGame.ts：Cocos 场景组件。
- preview/paint.ts、preview.ts：浏览器原型画面与操作。
- assets/scripts/joystick.ts、world.ts：限定区域跟随轮盘与地图显示配置。
- tests：碰刀、保底刀、补刀、升级、Boss 与长局稳定性测试。

Cocos 编辑器固定 3.8.8，已安装至 /Applications/CocosCreator-3.8.8。已构建 Web Mobile 与微信小游戏，微信包约 2.8MB。微信构建与真机步骤见 docs/WECHAT.md。

## 验证

```sh
npm test
```

当前是无尽生存原型，已具备第一版美术与碰刀音效；更多方向动画、广告、上线审核及 Android 真机验收仍待后续完善。不需要服务器或 AppSecret。

## Cocos 验证

引擎 Web Mobile 构建后，运行 `npx playwright test --config=playwright.cocos.config.mjs` 检查引擎触控与升级选卡。
