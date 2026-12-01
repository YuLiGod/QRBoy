# 项目约定

- 独立游戏项目。仅使用本仓库 origin https://github.com/YuLiGod/QRBoy.git，不改动全局 Git、SSH 或其他仓库配置。
- 主方向：古风 Q 版，竖屏单机，进入即打。Cocos Creator 3.8.8 + TypeScript。
- 战斗规则优先集中在 core.ts，浏览器与 Cocos 共用，避免两份数值逻辑。
- 不提交 AppSecret、私钥或访问令牌。AppID 可以提交。
- 重大规则修改后运行 npm test；浏览器交互需补充实际试玩检查。
