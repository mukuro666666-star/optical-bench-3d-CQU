# 薄透镜成像 · 3D 虚拟光学实验台

大学物理实验「薄透镜成像及应用研究实验」3D 虚拟仿真桌面程序（Windows `.exe`，基于 Three.js + TypeScript + Tauri 2）。

## 组员极简协同指南（无需懂 Git）

1. **只管投喂任务卡**：在 `tasks/` 文件夹里找到分给你的 `.md` 任务卡，**整份复制**发给对应的 AI（WorkBuddy 或 ChatGPT Pro / Plus）。
2. **AI 会自动干活并上传**：每张任务卡都已写死「禁止向人类提问」和「自动切换分支 + 自检 + `git push`」，不用手动敲命令。
3. **交活通知主控**：等 AI 提示“已推送到分支 `feat/...`”后，把分支名告诉主 Agent（Antigravity），由主 Agent 审代码、合并并触发云端打包。
4. **下载最新 `.exe`**：每次合并到 `main` 后，打开 GitHub 仓库顶部的 **Actions → Build Windows EXE → 最新一次运行 → Artifacts**，直接下载 `OpticalBench3D-Windows-EXE` 里的绿色免安装 `.exe` 双击即可运行。

## 本地常用命令（供 AI 自检）

```bash
npm install        # 安装依赖
npm run dev        # 本地预览开发（浏览器 http://localhost:5173）
npm run check      # 全量自检：类型检查 + 物理单元测试 + 生产打包
```
