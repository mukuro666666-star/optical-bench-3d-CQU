# AGENTS.md — 全员 AI 协同开发最高铁律

本仓库是「大学物理实验 · 薄透镜成像及应用研究 3D 虚拟光学实验台」桌面程序（Windows `.exe`）。
本项目由 **主 Agent（Antigravity）** 负责架构、接口契约、代码审核、合并与发版；多个子 AI（ChatGPT Pro/Plus Codex、WorkBuddy MiniMax M4）按目录隔离并行开发。

## 一、绝对禁止事项（铁律）

1. **禁止中途向人类提问或等待确认**：
   - 人类协作者不是专业程序员，严禁在执行任务中途抛出一堆技术选择题让人类回答。
   - 若遇到规范文档未覆盖的次要细节，**直接采用最稳妥、最符合工程惯例的默认值自行实现**，并在最终汇报的「工程假设」一节用 2–4 行简述即可。
2. **严格遵守目录领地（严禁越界修改）**：
   - 每个任务卡都会明确写出 `允许修改的目录/文件`。
   - **严禁修改 `src/types.ts`、`src/catalog.ts`、`src/main.ts`、`package.json`、`src-tauri/`、`.github/`**（除非任务卡显式授权）。
   - 如果你认为某个公共接口缺字段，不要私自改动 `src/types.ts`，在汇报里写「接口建议」，由主 Agent 统一升级。
3. **禁止破坏构建与测试**：
   - 交活前必须在项目根目录运行 `npm run check`（包含 `tsc --noEmit`、`vitest run`、`vite build`），**全部退出码为 0** 才能提交。

## 二、统一工程基准（零歧义约定）

- **物理单位**：所有数据字段统一用 **毫米（`mm`）**，角度统一用 **度（`deg`）**。
- **Three.js 3D 缩放**：`1 Three.js 世界单位 = 10 mm (= 1 cm)`，使用 `src/types.ts` 中的 `mmToWorld()` / `worldToMm()`。
- **坐标系（右手系）**：
  - `+X`：沿导轨从左（`0 mm`）向右（`railLengthMm`）；**主光路从左向右传播**。
  - `+Y`：竖直向上；导轨顶面在 `Y = 0`，光轴基准中心在 `Y = 180 mm`（即 Three.js 的 `y = 18`）。
  - `+Z`：朝向操作者正面（正视图相机在 `+Z` 看 `-Z`）。
- **代码风格**：TypeScript 严格模式（`strict: true`），禁止使用 `any`（必要时用 `unknown` 窄化），不引入未在 `package.json` 声明的新第三方依赖。

## 三、标准 Git 提交流程（AI 自动替人类执行）

收到任务卡后，按以下顺序自动完成，不要让人类手动敲 Git 命令：
1. `git fetch origin` 并确保从 `origin/main` 切出任务卡指定的分支（如 `git checkout -B feat/xxx origin/main`）。
2. 完成编码与测试，运行 `npm run check` 验证 100% 通过。
3. 运行 `git status` 确认只修改了分配范围内的文件（若误改范围外文件，立刻 `git checkout -- <file>` 恢复）。
4. `git add` 分配范围内的文件，`git commit -m "<清晰的中文或英文提交信息>"`，并 `git push -u origin <分支名>`。
5. 输出简洁的交活总结：改了哪些文件、`npm run check` 结果、工程假设、以及推送的分支名。
