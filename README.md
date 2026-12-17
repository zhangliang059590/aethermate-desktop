# AetherMate (macOS AI 桌面虚拟伙伴 & 办公同事)

透明悬浮、全局置顶、智能鼠标防穿透的 macOS 桌面虚拟伴侣，内置 **《Fate/Grand Order》摩根（Morgan le Fay）** 全套 4 灵基 × 13 差分表情、4 套日常动态场景（看书翻页 / 喝红茶 / 喝咖啡 / 托腮办公）及 3D 骨骼渲染引擎（支持 `.vrm` / `.fbx` / `.glb`）。

## 核心特性

- **双对话大脑（中/英双语自动跟随）**
  - **Antigravity (`agy`) 直连（默认免 Key）**：原生多模态直接听取麦克风 WAV 音频，既能日常语音陪伴，也能查资料、写代码、操作电脑。
  - **Gemini API 直连**：支持自定义 `GEMINI_API_KEY`、模型与 Base URL，支持原生音频直传。
- **多引擎流式语音合成（分句预取 + 随时打断 Barge-in）**
  - 本机 Apple Silicon MLX `Qwen3-TTS-1.7B-Base-4bit` 摩根原声零样本克隆（`tts_clone_worker.py`）
  - 国内直连 **MiniMax 海螺语音 (`speech-02-turbo`)** & **硅基流动 (`CosyVoice2-0.5B`)**
  - **Fish Audio** 云端克隆 & **Edge 神经网络语音** / macOS 原生离线兜底
- **丰富形象与日常陪伴**
  - 4 套 FGO 官方灵基立绘（13 种官方眨眼、说话口型同步、害羞/微笑/傲娇差分表情）
  - 4 套日常动态场景（优雅看书翻页、午后举杯喝红茶、捧咖啡杯小憩、托腮办公）+ 空闲 2 分钟自动切换
  - 完整 Three.js 3D 骨骼引擎：支持拖入 `.vrm` / `.fbx` / `.glb` 模型，带 3D 端茶杯/捧魔导书动作、`SpringBone` 物理微风与 360° 旋转
  - 内置 **🍅 25 分钟专注番茄钟**、**🌧️ Web Audio 温暖雨声白噪音**、**前台写代码自动陪办公 & 久坐提醒**
- **快捷键**
  - `Option + Space`：全局开始 / 结束语音对话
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
