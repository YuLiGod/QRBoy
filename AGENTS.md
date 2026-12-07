# 项目约定

- 独立游戏项目。仅使用本仓库 origin https://github.com/YuLiGod/QRBoy.git，不改动全局 Git、SSH 或其他仓库配置。
- 主方向：古风 Q 版，竖屏单机，进入即打。Cocos Creator 3.8.8 + TypeScript。
- 战斗规则集中在纯逻辑模块（core.ts、combat.ts、enemies.ts、director.ts、growth.ts、meta.ts），数值集中在 config.ts；浏览器预览与 Cocos 共用，避免两份数值逻辑。
- 纯逻辑模块之间的值导入写 `.ts` 后缀（如 `import { RULES } from "./config.ts"`）；依赖 `cc` 的文件以 `Game` 开头命名（或 BladeGame.ts），它们不参与 Node 测试与预览编译。
- 不提交 AppSecret、私钥或访问令牌。AppID 可以提交。
- 规则或数值修改后运行 `npm test`（含平衡回归）和 `npm run sim`；界面或渲染修改后运行 `npm run typecheck`、`npm run build:web` 与 `npm run test:cocos`，并做实际试玩检查。
