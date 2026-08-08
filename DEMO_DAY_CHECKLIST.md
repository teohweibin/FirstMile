# Demo Day Checklist — 早上做这些

## 1. 切换到 Production Build (让Claude Code帮你做)
说一句 "帮我把frontend切换成production build" 就行。原理:
- 把 `.env` 里的 `FRONTEND_TARGET=dev` 改成 `FRONTEND_TARGET=prod`
- `docker compose up -d --force-recreate frontend`
- Prod build 没有热重载开销, 内存/CPU占用低很多, демо更稳

**注意**: 切换后如果还要改代码, 每次改完要重新build才能看到效果 (不会自动热重载)。

## 2. 关闭不必要的程序
- 只留 1 个浏览器窗口 (够用的标签页)
- 只留 1 个 Claude Code / 终端窗口
- 关掉其他不需要的软件 (Photoshop / 游戏 / 其他IDE等)

## 3. 提前"预热" (demo前10分钟)
把这6个页面全部点开一遍，让它们编译好:
- `/` (Dashboard)
- `/workbench`
- `/ai/policies`
- `/ai/insights`
- `/data-manager`
- `/settings`

## 4. 检查ngrok URL没过期
Supervity workflow用的ngrok URL会在重启后变化，确认还是同一个，或者更新Supervity workflow配置。

## 5. 万一卡顿的应急方案
双击 `restart-frontend.bat` — 10-15秒重启frontend容器。

## 6. 已知的硬件限制 (提前心里有数)
这台电脑只有8GB内存，Docker+Next.js dev mode本身就吃紧。已做的优化:
- ✅ Windows Defender 排除了项目文件夹 + Docker相关进程
- ✅ Groq LLM (比Gemini快5-10倍) 已接入AI Manager Chat
- 生产构建模式会显著改善这个问题，所以第1步很重要
