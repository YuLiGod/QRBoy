# 千刃小侠 · QRBoy

古风 Q 版竖屏单机转刀无尽生存小游戏，目标平台为微信小游戏（Android 优先）。独立仓库：https://github.com/YuLiGod/QRBoy

## 环境

- Node.js 20 或 22。Playwright 1.51 不支持 Node 26，跑浏览器测试时请使用 20/22。
- Cocos Creator 3.8.8。构建与类型检查需要设置编辑器路径：
  ```sh
  export COCOS_CREATOR=/Applications/CocosCreator-3.8.8/CocosCreator.app
  ```
  类型检查依赖编辑器生成的 `temp/`：首次克隆后先用编辑器打开项目，或执行一次 `npm run build:web`。

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm ci` | 安装依赖 |
| `npm test` | 编译纯逻辑模块并运行全部单元测试，含平衡回归 |
| `npm run typecheck` | Cocos 脚本类型检查 |
| `npm run sim` | 平衡模拟：多种 AI 与选卡策略的存活和升级曲线 |
| `npm run preview` | 浏览器调试预览，http://localhost:4173 |
| `npm run test:browser` | 浏览器预览的交互测试 |
| `npm run build:web` | Cocos Web Mobile 构建 |
| `npm run test:cocos` | 对 Web Mobile 构建做实际触控与界面测试 |
| `npm run build:wechat` | 微信小游戏构建，并检查资源与主包体积 |

微信开发者工具导入 `build/wechatgame` 即可预览，真机与上线步骤见 [docs/WECHAT.md](docs/WECHAT.md)。

## 玩法概要

- 下半屏任意位置按下即出现模拟量摇杆，推得越远走得越快；电脑预览可用 WASD 或方向键。
- 刀阵绕身旋转，从身体挥出，贴身的敌人也能被扫中；命中有击退、闪白和顿帧。
- 8 种强化（每种 4 层），紫卡与金卡突破，3 种互斥绝技。
- 7 种行为各异的普通敌人、3 种精英和会进入二阶段并狂暴的首领，按时间推进波次。
- 局外天赋用铜钱购买；存档、设置、最佳纪录保存在本地。

详细规则与数值见 [docs/DESIGN.md](docs/DESIGN.md)，美术方向见 [docs/ART-DIRECTION.md](docs/ART-DIRECTION.md)。

## 代码

- `assets/scripts/core.ts` 等纯逻辑模块：无引擎依赖的战斗、成长、波次与局外成长，Cocos 与浏览器共用，Node 下可测。数值集中在 `config.ts`。
- `assets/scripts/BladeGame.ts`：Cocos 场景入口。`Game*.ts` 是其他依赖 `cc` 的组件（世界渲染、界面、HUD）。
- `assets/scripts/platform.ts`：微信 / 浏览器平台层。
- `preview/`：浏览器调试预览，只用于快速验证核心逻辑，正式表现以 Cocos 为准。
- `tests/`：单元测试、平衡回归、浏览器与 Cocos 交互测试。
- `tools/`：本地服务器、Cocos 构建封装、类型检查、平衡模拟、微信包检查。

## 上线前

上线检查清单（版号、软著、适龄提示、隐私指引、真机性能等）见 [docs/WECHAT.md](docs/WECHAT.md)。不需要服务器或 AppSecret；严禁提交 AppSecret、私钥或访问令牌。
