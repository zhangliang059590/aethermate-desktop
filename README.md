# AetherMate (macOS AI 桌面虚拟伙伴 & 办公同事)

透明悬浮、全局置顶、智能鼠标防穿透的 macOS 桌面虚拟伴侣，内置 **《Fate/Grand Order》摩根（Morgan le Fay）** 全套 4 灵基 × 13 差分表情、4 套日常动态场景（看书翻页 / 喝红茶 / 喝咖啡 / 托腮办公）及 3D 骨骼渲染引擎（支持 `.vrm` / `.fbx` / `.glb`）。

## 核心特性

- **持续实时流式语音通话（📞 免按键 VAD + 边流式生成边播报 + 随时打断 Barge-in）**
  - 点击输入栏 **`📞`（或按 `Option + L`）** 一键进入**持续实时对话模式**：自适应回声抑制 VAD 自动感知开口与停顿，无需反复点击麦克风；说话中途随时开口即可毫秒级打断角色播报。
  - **Antigravity 常驻热流式会话（免 Key）**：底层常驻 `agy --input-format stream-json --output-format stream-json` 热进程 + 内存常驻 `faster-whisper`，气泡逐字流式吐出，首句抵达即刻并行送入摩根原声克隆流式开口。
  - **Gemini 4 Live 原生双向音频流（`gemini-4-live` WebSocket）**：配置 `GEMINI_API_KEY` 后可直连 `@google/genai` `v1beta` `gemini-4-live` 实时 16kHz→24kHz PCM 双向语音流，支持 `Aoede` / `Kore` / `Leda` 等多款原生音色与 `0.75x ~ 1.50x` 语速调节。
- **双对话大脑（中/英双语自动跟随）**
  - **Antigravity (`agy`) 直连（默认免 Key）**：既能持续实时语音陪伴，也能查资料、写代码、操作电脑。
  - **Gemini API 直连**：支持自定义 `GEMINI_API_KEY`、SSE 流式输出与 Gemini 4 Live 原生语音。
- **多引擎流式语音合成（分句预取 + 语速微调 + 随时打断）**
  - 本机 Apple Silicon MLX `Qwen3-TTS-1.7B-Base-4bit` 摩根原声零样本克隆（`tts_clone_worker.py`）
  - 国内直连 **MiniMax 海螺语音 (`speech-02-turbo`)** & **硅基流动 (`CosyVoice2-0.5B`)**
  - **Fish Audio** 云端克隆 & **Edge 神经网络语音** / macOS 原生离线兜底
- **丰富形象与日常陪伴（分件 3D VRM 精模 + 官方 2D 立绘双引擎）**
  - **真 3D 分件精模摩根（`assets/morgan_3d.vrm`，Blender 5.3 + VRM MToon 管线）**：独立二次元面部拓扑（58 维 ARKit/VRM Blendshapes 多元音口型、眨眼与眼球光标追踪）、1.5 万面多缕铂金银高马尾与刘海 `SpringBone` 物理飘动、雪白广袖王袍与黑曜石冰蓝内裙分件、独立 3D 哥特五尖王冠 / 黑纱 / 颈环 / 伦戈米尼亚德圣枪，支持 3D 端红茶杯品茗、捧魔导书翻页、托腮思考与右键 360° 旋转。
  - 4 套 FGO 官方灵基立绘（13 种官方眨眼、说话口型同步、害羞/微笑/傲娇差分表情）
  - 4 套日常动态场景（优雅看书翻页、午后举杯喝红茶、捧咖啡杯小憩、托腮办公）+ 空闲 2 分钟自动切换
  - 支持自由拖入外部 `.vrm` / `.fbx` / `.glb` / 图片模型
  - 内置 **🍅 25 分钟专注番茄钟**、**🌧️ Web Audio 温暖雨声白噪音**、**前台写代码自动陪办公 & 久坐提醒**
- **快捷键**
  - `Option + L`：开启 / 挂断**持续实时流式语音通话**（免按键连续对话）
  - `Option + Space`：单次开始 / 结束语音发送
  - `Option + H`：全局一键隐藏 / 唤出桌宠
  - `Cmd + 滚轮`（在角色上）：平滑缩放大小

## 快速开始

```bash
# 1. 安装前端与 Electron 依赖
npm install

# 2. 开发运行
npm start

# 3. 打包并安装独立 macOS 应用 (/Applications/AetherMate.app)
npm run build:mac
```
