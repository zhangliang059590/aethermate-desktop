const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  screen,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  net,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const CONFIG_DIR = path.join(app.getPath('userData'));
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');

const DEFAULT_CONFIG = {
  backendMode: 'antigravity', // 'antigravity' | 'gemini'
  agyPath: path.join(os.homedir(), '.local', 'bin', 'agy'),
  agyModel: 'Gemini 4 Neon (Low)',
  agyConversationId: '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiBaseUrl: 'https://generativelanguage.googleapis.com',
  geminiModel: 'gemini-2.5-flash',
  persona:
    '你是《Fate/Grand Order》中的妖精国女王摩根（Morgan le Fay），现在以桌面虚拟伙伴兼得力同事的身份陪伴在御主的 Mac 桌面上。性格高贵冷艳、理性果断，偶尔流露护短与温柔。请根据用户使用的语言自动回复：用户说中文时用中文（称呼“御主”或“夫君”），用户说英语时用优雅克制的英语（称呼“Master”或“my husband”），保持简洁口语化（2~4 句话），既能语音闲聊，也能帮用户查资料、操作电脑和写代码。',
  ttsVoice: 'clone:morgan',
  ttsRate: '+0%',
  ttsEnabled: true,
  fishApiKey: '',
  fishReferenceId: '',
  fishModel: 's3-pro-free',
  fishBaseUrl: 'https://api.fish.audio',
  siliconflowApiKey: '',
  siliconflowVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
  minimaxApiKey: '',
  minimaxGroupId: '',
  minimaxVoiceId: 'female-yujie',
  autoAppSense: true,
  windowPerch: false,
  avatarType: 'builtin', // 'builtin' | 'vrm' | 'image'
  avatarPath: '',
  morganOutfit: 'stage2', // 'stage1' | 'stage2' | 'stage3' | 'winter'
  avatarScale: 1.0,
  windowBounds: null,
};

let mainWindow = null;
let tray = null;
let config = { ...DEFAULT_CONFIG };
let geminiHistory = [];
let cursorTimer = null;
let appSenseTimer = null;
let perchTimer = null;
let lastFrontApp = '';
let lastIgnoreState = null;
let forceCaptureMouse = false;
let preSettingsBounds = null;
let asrProc = null;
let asrReady = false;
let asrPending = [];
let ttsCloneProc = null;
let ttsCloneReady = false;
let ttsClonePending = [];

function startTtsCloneWorker() {
  if (ttsCloneProc) return;
  const candidateBins = [
    path.join(__dirname, '.venv-tts', 'bin', 'python'),
    path.join(app.getPath('userData'), '.venv-tts', 'bin', 'python'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'desk-companion', '.venv-tts', 'bin', 'python'),
  ];
  const pyBin = candidateBins.find((p) => fs.existsSync(p));
  const scriptPath = path.join(__dirname, 'tts_clone_worker.py');
  if (!pyBin || !fs.existsSync(scriptPath)) return;
  ttsCloneProc = spawn(pyBin, ['-u', scriptPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, HF_ENDPOINT: process.env.HF_ENDPOINT || 'https://hf-mirror.com' },
  });
  let buf = '';
  ttsCloneProc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.ready) {
          ttsCloneReady = true;
          console.log('[tts-clone] Qwen3-TTS MLX ready:', msg.model, 'ref:', msg.ref);
          continue;
        }
        const cb = ttsClonePending.shift();
        if (cb) cb(msg);
      } catch {
        // ignore non-json
      }
    }
  });
  ttsCloneProc.stderr.on('data', (chunk) => {
    const s = chunk.toString('utf8').trim();
    if (s) console.warn('[tts-clone stderr]', s.slice(0, 300));
  });
  ttsCloneProc.on('close', () => {
    ttsCloneProc = null;
    ttsCloneReady = false;
    while (ttsClonePending.length) {
      const cb = ttsClonePending.shift();
      cb({ ok: false, error: '本地原声克隆进程已退出' });
    }
  });
}

function synthesizeLocalMorganClone(text) {
  return new Promise((resolve) => {
    startTtsCloneWorker();
    if (!ttsCloneProc || !ttsCloneProc.stdin.writable) {
      return resolve({ ok: false, error: '本地原声克隆服务未就绪' });
    }
    const outPath = path.join(os.tmpdir(), `aethermate_morgan_${Date.now()}.wav`);
    const timer = setTimeout(() => {
      resolve({ ok: false, error: '本地原声克隆超时' });
    }, 45000);
    ttsClonePending.push((res) => {
      clearTimeout(timer);
      if (res.ok && fs.existsSync(outPath)) {
        try {
          const buf = fs.readFileSync(outPath);
          fs.unlinkSync(outPath);
          return resolve({ ok: true, mimeType: 'audio/wav', base64: buf.toString('base64'), engine: 'qwen3-tts-morgan' });
        } catch (e) {
          return resolve({ ok: false, error: e.message });
        }
      }
      try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
      resolve({ ok: false, error: res.error || 'clone failed' });
    });
    ttsCloneProc.stdin.write(JSON.stringify({ text, out: outPath }) + '\n');
  });
}

function startAsrWorker() {
  if (asrProc) return;
  const scriptPath = path.join(__dirname, 'asr_worker.py');
  if (!fs.existsSync(scriptPath)) return;
  asrProc = spawn('/usr/bin/python3', ['-u', scriptPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  asrProc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.ready) {
          asrReady = true;
          console.log('[asr] faster-whisper worker ready:', msg.model);
          continue;
        }
        const cb = asrPending.shift();
        if (cb) cb(msg);
      } catch {
        // ignore non-json
      }
    }
  });
  asrProc.stderr.on('data', (chunk) => {
    console.warn('[asr stderr]', chunk.toString('utf8').trim());
  });
  asrProc.on('close', () => {
    asrProc = null;
    asrReady = false;
    while (asrPending.length) {
      const cb = asrPending.shift();
      cb({ ok: false, error: '本地语音识别进程已退出' });
    }
  });
}

function transcribeWavBase64(base64Wav) {
  return new Promise((resolve) => {
    startAsrWorker();
    if (!asrProc || !asrProc.stdin.writable) {
      return resolve({ ok: false, error: '本地语音识别服务未就绪，请稍候几秒再试' });
    }
    const wavPath = path.join(os.tmpdir(), `aethermate_mic_${Date.now()}.wav`);
    try {
      fs.writeFileSync(wavPath, Buffer.from(base64Wav, 'base64'));
    } catch (e) {
      return resolve({ ok: false, error: `写入录音失败: ${e.message}` });
    }
    const timer = setTimeout(() => {
      resolve({ ok: false, error: '语音识别超时（首次加载模型可能需 10 秒），请再试一次' });
    }, 30000);
    asrPending.push((res) => {
      clearTimeout(timer);
      try { fs.unlinkSync(wavPath); } catch {}
      resolve(res);
    });
    asrProc.stdin.write(JSON.stringify({ path: wavPath }) + '\n');
  });
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      config = { ...DEFAULT_CONFIG, ...parsed };
    }
  } catch (err) {
    console.error('[config] load failed:', err.message);
  }
  return config;
}

function saveConfig(patch = {}) {
  config = { ...config, ...patch };
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('[config] save failed:', err.message);
  }
  return config;
}

function createWindow() {
  loadConfig();
  const display = screen.getPrimaryDisplay();
  const { width: waW, height: waH, x: waX, y: waY } = display.workArea;
  const winW = config.windowBounds?.width || 420;
  const winH = config.windowBounds?.height || 580;
  const winX = Number.isFinite(config.windowBounds?.x) ? config.windowBounds.x : waX + waW - winW - 24;
  const winY = Number.isFinite(config.windowBounds?.y) ? config.windowBounds.y : waY + waH - winH - 12;

  mainWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: winX,
    y: winY,
    transparent: true,
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    resizable: true,
    minWidth: 180,
    minHeight: 240,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (process.env.AETHER_VERIFY_SNAP) {
    const snapPath = process.env.AETHER_VERIFY_SNAP;
    setTimeout(async () => {
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          const img = await mainWindow.webContents.capturePage();
          fs.writeFileSync(snapPath, img.toPNG());
          console.log('[snap] saved live window capture:', snapPath);
        }
      } catch (e) {
        console.warn('[snap] capture failed:', e.message);
      }
    }, 3800);
  }

  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    saveConfig({ windowBounds: mainWindow.getBounds() });
  };
  mainWindow.on('moved', persistBounds);
  mainWindow.on('resized', persistBounds);

  // Track global cursor + synchronous main-process click-through hit-testing (zero missed clicks!)
  cursorTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const pt = screen.getCursorScreenPoint();
    const b = mainWindow.getBounds();
    const localX = pt.x - b.x;
    const localY = pt.y - b.y;
    const inBounds = localX >= 0 && localX <= b.width && localY >= 0 && localY <= b.height;

    let shouldIgnore = true;
    if (forceCaptureMouse) {
      shouldIgnore = false;
    } else if (inBounds) {
      const inDock = localY >= b.height - 96;
      const inBubble = localY <= 165;
      const inAvatar = localX >= b.width * 0.12 && localX <= b.width * 0.88 && localY >= b.height * 0.08;
      shouldIgnore = !(inDock || inBubble || inAvatar);
    }
    if (shouldIgnore !== lastIgnoreState) {
      lastIgnoreState = shouldIgnore;
      mainWindow.setIgnoreMouseEvents(shouldIgnore, { forward: true });
    }

    const nx = ((pt.x - b.x) / Math.max(1, b.width)) * 2 - 1;
    const ny = -(((pt.y - b.y) / Math.max(1, b.height)) * 2 - 1);
    mainWindow.webContents.send('cursor-pos', {
      nx: Math.max(-1.8, Math.min(1.8, nx)),
      ny: Math.max(-1.8, Math.min(1.8, ny)),
    });
  }, 40);

  mainWindow.on('closed', () => {
    if (cursorTimer) clearInterval(cursorTimer);
    if (appSenseTimer) clearInterval(appSenseTimer);
    if (perchTimer) clearInterval(perchTimer);
    mainWindow = null;
  });

  // Foreground App Awareness (every 12s, zero overhead when disabled)
  appSenseTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !config.autoAppSense) return;
    const child = spawn('osascript', [
      '-e',
      'tell application "System Events" to get name of first application process whose frontmost is true',
    ]);
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.on('close', (code) => {
      if (code !== 0 || !mainWindow || mainWindow.isDestroyed()) return;
      const appName = out.trim();
      if (appName && appName !== 'Electron' && appName !== lastFrontApp) {
        lastFrontApp = appName;
        mainWindow.webContents.send('front-app-changed', appName);
      }
    });
  }, 12000);

  // Desktop Mate-style Window-Top Perch Mode (sits cleanly on top edge of active IDE/browser window!)
  perchTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !config.windowPerch || forceCaptureMouse) return;
    const script = `
      tell application "System Events"
        set fp to first application process whose frontmost is true
        if name of fp is "Electron" then return ""
        try
          set w to first window of fp
          set p to position of w
          set s to size of w
          return (item 1 of p as text) & "," & (item 2 of p as text) & "," & (item 1 of s as text) & "," & (item 2 of s as text)
        on error
          return ""
        end try
      end tell
    `;
    const child = spawn('osascript', ['-e', script]);
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.on('close', (code) => {
      if (code !== 0 || !mainWindow || mainWindow.isDestroyed() || !config.windowPerch || forceCaptureMouse) return;
      const parts = out.trim().split(',').map(Number);
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return;
      const [wx, wy, ww] = parts;
      if (ww < 260) return;
      const b = mainWindow.getBounds();
      const wa = screen.getDisplayMatching({ x: wx, y: wy, width: ww, height: 200 }).workArea;
      // Anchor Morgan sitting neatly on the top-right edge of the active window
      const targetX = Math.max(wa.x, Math.min(wa.x + wa.width - b.width, Math.round(wx + ww - b.width - 28)));
      const targetY = Math.max(wa.y, Math.min(wa.y + wa.height - b.height, Math.round(wy - b.height + 92)));
      if (Math.abs(targetX - b.x) > 8 || Math.abs(targetY - b.y) > 8) {
        mainWindow.setPosition(targetX, targetY);
      }
    });
  }, 1400);
}

function createTray() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7" fill="none" stroke="white" stroke-width="2"/><circle cx="6.8" cy="8" r="1.2" fill="white"/><circle cx="11.2" cy="8" r="1.2" fill="white"/><path d="M6.2 11.2 Q9 13.5 11.8 11.2" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  const icon = nativeImage.createFromDataURL(
    'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
  );
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('AetherMate 桌面语音伴侣');

  const toggleVisibility = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'floating');
    }
  };

  const menu = Menu.buildFromTemplate([
    {
      label: '显示 / 隐藏桌面形象 (Option+H)',
      click: toggleVisibility,
    },
    {
      label: '置顶桌面形象',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.setAlwaysOnTop(true, 'floating');
        }
      },
    },
    {
      label: '打开设置面板',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.webContents.send('open-settings');
        }
      },
    },
    {
      label: '重置窗口位置',
      click: () => {
        if (!mainWindow) return;
        const { width: waW, height: waH, x: waX, y: waY } = screen.getPrimaryDisplay().workArea;
        mainWindow.setBounds({ x: waX + waW - 444, y: waY + waH - 592, width: 420, height: 580 });
      },
    },
    { type: 'separator' },
    { label: '退出 AetherMate', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

// --- Clean text for TTS ---
function cleanTextForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, '，代码部分请看气泡文字。')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

// --- Backend 1: Antigravity (agy CLI — supports text AND direct Gemini native audio!) ---
function callAntigravity(userText, audioBase64 = '') {
  return new Promise((resolve) => {
    const agyBin = config.agyPath || path.join(os.homedir(), '.local', 'bin', 'agy');
    if (!fs.existsSync(agyBin)) {
      return resolve({ ok: false, error: `未找到 agy CLI: ${agyBin}` });
    }

    let tmpWavPath = '';
    const micTmpDir = path.join(app.getPath('temp'), 'aethermate-mic');
    if (audioBase64) {
      try {
        fs.mkdirSync(micTmpDir, { recursive: true });
        tmpWavPath = path.join(micTmpDir, `mic_${Date.now()}.wav`);
        fs.writeFileSync(tmpWavPath, Buffer.from(audioBase64, 'base64'));
      } catch (e) {
        return resolve({ ok: false, error: `写入录音失败: ${e.message}` });
      }
    }

    const isFirstTurn = !config.agyConversationId;
    const header = isFirstTurn
      ? `[桌面语音伴侣模式]\n人设：${config.persona}\n要求：你的回复会直接朗读出来，请尽量自然、口语化、简短清晰（除非用户要求写代码或详细报告）。\n\n`
      : '';

    const prompt = tmpWavPath
      ? `${header}请立刻调用 read_file 直接听取用户刚才录制的语音文件 ${tmpWavPath}，准确听懂用户说的话（中文/英语/日语均自动跟随用户的语言），然后直接以角色身份回复用户（不要提及文件、路径或你在读音频）。`
      : `${header}用户说：${userText}`;

    const args = ['-p', prompt, '--output-format', 'json'];
    if (tmpWavPath) {
      args.push('--add-dir', micTmpDir, '--mode', 'auto');
    }
    if (config.agyModel) {
      args.push('--model', config.agyModel);
    }
    if (config.agyConversationId) {
      args.push('-r', config.agyConversationId);
    }

    const env = {
      ...process.env,
      PATH: `/opt/homebrew/bin:/usr/local/bin:${path.join(os.homedir(), '.local/bin')}:${process.env.PATH || ''}`,
    };

    const child = spawn(agyBin, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    const cleanup = () => {
      if (tmpWavPath) {
        try { fs.unlinkSync(tmpWavPath); } catch {}
        tmpWavPath = '';
      }
    };

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      cleanup();
      resolve({ ok: false, error: `启动 agy 失败: ${err.message}` });
    });

    child.on('close', (code) => {
      cleanup();
      // Find last JSON line in stdout
      const lines = stdout.trim().split('\n').reverse();
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (parsed.status === 'SUCCESS') {
              if (parsed.conversation_id) {
                saveConfig({ agyConversationId: parsed.conversation_id });
              }
              return resolve({
                ok: true,
                text: String(parsed.response || '').trim(),
                conversationId: parsed.conversation_id,
              });
            }
            return resolve({
              ok: false,
              error: parsed.error || `agy 返回状态: ${parsed.status}`,
            });
          } catch {
            // keep looking
          }
        }
      }
      resolve({
        ok: false,
        error: stderr.trim() || stdout.trim() || `agy 退出码 ${code}`,
      });
    });
  });
}

// --- Backend 2: Direct Gemini REST API (supports text + native audio input!) ---
async function callGemini({ text, audioBase64, audioMimeType }) {
  const apiKey = (config.geminiApiKey || '').trim();
  if (!apiKey) {
    return { ok: false, error: '请先在设置面板中填写 Gemini API Key，或切换到「Antigravity 直连」模式。' };
  }

  const base = (config.geminiBaseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const model = (config.geminiModel || 'gemini-2.5-flash').trim();
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const parts = [];
  if (audioBase64) {
    parts.push({
      inlineData: {
        mimeType: audioMimeType || 'audio/webm',
        data: audioBase64,
      },
    });
    parts.push({
      text: text || '请直接听取上面的语音内容，并用自然口语化的中文回复用户。',
    });
  } else {
    parts.push({ text });
  }

  const nextContents = [...geminiHistory.slice(-16), { role: 'user', parts }];
  const payload = {
    systemInstruction: {
      parts: [{ text: config.persona || DEFAULT_CONFIG.persona }],
    },
    contents: nextContents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024,
    },
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      return { ok: false, error: `Gemini API 错误: ${msg}` };
    }
    const reply = (data?.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('')
      .trim();

    if (!reply) {
      return { ok: false, error: 'Gemini 返回了空回复。' };
    }

    // Store text summary in history (avoid keeping raw audio blobs in history)
    geminiHistory.push({
      role: 'user',
      parts: [{ text: text || '[语音输入]' }],
    });
    geminiHistory.push({
      role: 'model',
      parts: [{ text: reply }],
    });
    if (geminiHistory.length > 24) geminiHistory = geminiHistory.slice(-24);

    return { ok: true, text: reply };
  } catch (err) {
    return { ok: false, error: `请求 Gemini 失败: ${err.message}` };
  }
}

// --- TTS: Fish Audio (Voice Cloning) + Edge Neural TTS + macOS native fallback ---
async function synthesizeFishAudio(text, overrideOpts = null) {
  const apiKey = ((overrideOpts?.fishApiKey ?? config.fishApiKey) || '').trim();
  const refId = ((overrideOpts?.fishReferenceId ?? config.fishReferenceId) || '').trim();
  const fishModel = ((overrideOpts?.fishModel ?? config.fishModel) || 's3-pro').trim();
  const baseUrl = ((overrideOpts?.fishBaseUrl ?? config.fishBaseUrl) || 'https://api.fish.audio').replace(/\/+$/, '');

  if (!apiKey) return { ok: false, error: '请先填写 Fish Audio API Key' };
  if (!refId) return { ok: false, error: '请先填写 Fish Audio 声线模型 ID（Reference ID）' };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await net.fetch(`${baseUrl}/v1/tts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: fishModel,
      },
      body: JSON.stringify({
        text,
        reference_id: refId,
        format: 'mp3',
        normalize: true,
        latency: 'balanced',
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, error: `Fish Audio HTTP ${res.status}: ${errText.slice(0, 160)}` };
    }
    const arrBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrBuf);
    if (buf.length < 200) {
      return { ok: false, error: 'Fish Audio 返回了空音频' };
    }
    return { ok: true, mimeType: 'audio/mpeg', base64: buf.toString('base64'), engine: 'fish-audio' };
  } catch (err) {
    return { ok: false, error: `Fish Audio 请求失败: ${err.message}` };
  }
}

async function synthesizeSiliconFlow(text) {
  const apiKey = (config.siliconflowApiKey || '').trim();
  if (!apiKey) return { ok: false, error: '请先填写硅基流动 API Key' };
  const voice = (config.siliconflowVoice || 'FunAudioLLM/CosyVoice2-0.5B:anna').trim();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await net.fetch('https://api.siliconflow.cn/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'FunAudioLLM/CosyVoice2-0.5B',
        input: text,
        voice,
        response_format: 'mp3',
        speed: 1.0,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, error: `SiliconFlow HTTP ${res.status}: ${errText.slice(0, 140)}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200) return { ok: false, error: 'SiliconFlow 返回空音频' };
    return { ok: true, mimeType: 'audio/mpeg', base64: buf.toString('base64'), engine: 'siliconflow' };
  } catch (err) {
    return { ok: false, error: `SiliconFlow 请求失败: ${err.message}` };
  }
}

async function synthesizeMiniMax(text) {
  const apiKey = (config.minimaxApiKey || '').trim();
  const groupId = (config.minimaxGroupId || '').trim();
  if (!apiKey) return { ok: false, error: '请先填写 MiniMax API Key' };
  const voiceId = (config.minimaxVoiceId || 'female-yujie').trim();
  const url = groupId
    ? `https://api.minimax.chat/v1/t2a_v2?GroupId=${encodeURIComponent(groupId)}`
    : 'https://api.minimax.chat/v1/t2a_v2';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await net.fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'speech-02-turbo',
        text,
        stream: false,
        voice_setting: { voice_id: voiceId, speed: 1.0, vol: 1.0, pitch: 0 },
        audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    const hexAudio = data?.data?.audio;
    if (!res.ok || !hexAudio) {
      return { ok: false, error: data?.base_resp?.status_msg || `MiniMax HTTP ${res.status}` };
    }
    const buf = Buffer.from(hexAudio, 'hex');
    if (buf.length < 200) return { ok: false, error: 'MiniMax 返回空音频' };
    return { ok: true, mimeType: 'audio/mpeg', base64: buf.toString('base64'), engine: 'minimax' };
  } catch (err) {
    return { ok: false, error: `MiniMax 请求失败: ${err.message}` };
  }
}

async function synthesizeSpeech(rawText) {
  const text = cleanTextForSpeech(rawText);
  if (!text) return { ok: false, error: 'empty' };

  const selected = config.ttsVoice || 'clone:morgan';

  // Option -3: China-direct MiniMax speech-02-turbo
  if (selected.startsWith('minimax:')) {
    const mmRes = await synthesizeMiniMax(text);
    if (mmRes.ok) return mmRes;
    console.warn('[tts] minimax failed, falling back to Edge Neural:', mmRes.error);
  }

  // Option -2: China-direct SiliconFlow CosyVoice2
  if (selected.startsWith('siliconflow:')) {
    const sfRes = await synthesizeSiliconFlow(text);
    if (sfRes.ok) return sfRes;
    console.warn('[tts] siliconflow failed, falling back to Edge Neural:', sfRes.error);
  }

  // Option -1 (default): Local Offline FGO Morgan Voice Clone (Qwen3-TTS MLX on Apple Silicon)
  if (selected === 'clone:morgan') {
    const cloneRes = await synthesizeLocalMorganClone(text);
    if (cloneRes.ok) return cloneRes;
    console.warn('[tts] local morgan clone failed, falling back to Edge Neural TTS:', cloneRes.error);
  }

  // Option 0: Fish Audio Voice Cloning (FGO Morgan etc.)
  if (selected.startsWith('fish:')) {
    const fishRes = await synthesizeFishAudio(text);
    if (fishRes.ok) return fishRes;
    console.warn('[tts] fish-audio failed, falling back to Edge Neural TTS:', fishRes.error);
  }

  // Option A (fallback): High-fidelity Microsoft Edge Neural TTS via Python edge_tts
  if (!selected.startsWith('macos:')) {
    const rawSpec = selected.startsWith('edge:')
      ? selected.slice(5)
      : (selected.startsWith('fish:') || selected.startsWith('clone:') || selected.startsWith('minimax:') || selected.startsWith('siliconflow:'))
        ? 'zh-CN-XiaoxiaoNeural|pitch=-4Hz|rate=-3%'
        : selected;
    const parts = rawSpec.split('|');
    const voice = parts[0] || 'zh-CN-XiaoxiaoNeural';
    let pitch = '+0Hz';
    let rate = '+0%';
    for (const kv of parts.slice(1)) {
      if (kv.startsWith('pitch=')) pitch = kv.slice(6);
      if (kv.startsWith('rate=')) rate = kv.slice(5);
    }

    const mp3File = path.join(os.tmpdir(), `aethermate_edge_${Date.now()}.mp3`);
    const okEdge = await new Promise((resolve) => {
      const pyBin = '/usr/bin/python3';
      const args = [
        '-m', 'edge_tts',
        '--voice', voice,
        `--rate=${rate}`,
        `--pitch=${pitch}`,
        '--text', text,
        '--write-media', mp3File,
      ];
      const child = spawn(pyBin, args);
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        resolve(false);
      }, 10000);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0 && fs.existsSync(mp3File) && fs.statSync(mp3File).size > 200);
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
    });

    if (okEdge) {
      try {
        const buf = fs.readFileSync(mp3File);
        fs.unlinkSync(mp3File);
        return { ok: true, mimeType: 'audio/mpeg', base64: buf.toString('base64'), engine: 'edge-tts' };
      } catch (e) {
        console.warn('[tts] edge-tts read failed:', e.message);
      }
    } else if (fs.existsSync(mp3File)) {
      try { fs.unlinkSync(mp3File); } catch {}
    }
  }

  // Option B (offline fallback): macOS native `say`
  return new Promise((resolve) => {
    const outFile = path.join(os.tmpdir(), `aethermate_tts_${Date.now()}.wav`);
    const voice = selected.startsWith('macos:')
      ? selected.slice('macos:'.length)
      : (selected.includes('en-') ? 'Samantha' : 'Tingting');
    const child = spawn('say', ['-v', voice, '--data-format=LEI16@22050', '-o', outFile, text]);
    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(outFile)) {
        try {
          const buf = fs.readFileSync(outFile);
          fs.unlinkSync(outFile);
          return resolve({ ok: true, mimeType: 'audio/wav', base64: buf.toString('base64'), engine: 'macos-say' });
        } catch (e) {
          return resolve({ ok: false, error: e.message });
        }
      }
      resolve({ ok: false, error: 'macOS say failed' });
    });
    child.on('error', (e) => resolve({ ok: false, error: e.message }));
  });
}

// --- IPC Registration ---
ipcMain.handle('config:get', () => loadConfig());
ipcMain.handle('config:set', (_e, patch) => saveConfig(patch));
ipcMain.on('app:quit', () => app.quit());

ipcMain.handle('chat:reset', () => {
  geminiHistory = [];
  saveConfig({ agyConversationId: '' });
  return { ok: true };
});

ipcMain.handle('asr:transcribe', async (_e, base64Wav) => {
  return transcribeWavBase64(base64Wav);
});

ipcMain.handle('chat:send', async (_e, payload) => {
  const { text = '', audioBase64 = '', audioMimeType = '' } = payload || {};
  if (config.backendMode === 'gemini') {
    return callGemini({ text, audioBase64, audioMimeType });
  }
  if (!text.trim() && !audioBase64) {
    return { ok: false, error: '未收到文字或语音输入。' };
  }
  return callAntigravity(text.trim(), audioBase64);
});

ipcMain.handle('tts:synthesize', async (_e, text) => {
  if (!config.ttsEnabled) return { ok: false, skipped: true };
  return synthesizeSpeech(text);
});

ipcMain.handle('tts:test-fish', async (_e, opts) => {
  const sample = (opts?.text || '').trim() || '御主，声音连接已就绪。以后就由我来伴随你的日常吧。';
  return synthesizeFishAudio(sample, opts);
});

ipcMain.handle('avatar:pick', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择自定义桌面形象（3D VRM / FBX / GLB 模型 或 2D 透明立绘）',
    properties: ['openFile'],
    filters: [
      { name: '虚拟形象 (VRM / FBX / GLB / 图片)', extensions: ['vrm', 'fbx', 'glb', 'gltf', 'png', 'webp', 'gif', 'jpg', 'jpeg'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  const avatarType = ext === '.vrm' ? 'vrm' : ext === '.fbx' ? 'fbx' : (ext === '.glb' || ext === '.gltf') ? 'glb' : 'image';
  saveConfig({ avatarType, avatarPath: filePath });
  return { canceled: false, avatarType, avatarPath: filePath };
});

ipcMain.handle('avatar:read-file', async (_e, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: '文件不存在' };
    const buf = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    return { ok: true, base64: buf.toString('base64'), ext, name: path.basename(filePath) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.on('window:ignore-mouse', (_e, ignore) => {
  forceCaptureMouse = !ignore;
  if (mainWindow && !mainWindow.isDestroyed() && forceCaptureMouse) {
    lastIgnoreState = false;
    mainWindow.setIgnoreMouseEvents(false, { forward: true });
  }
});

ipcMain.on('window:move-by', (_e, { dx, dy }) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const b = mainWindow.getBounds();
  mainWindow.setPosition(Math.round(b.x + dx), Math.round(b.y + dy));
});

ipcMain.on('window:set-settings-open', (_e, isOpen) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (isOpen) {
    const b = mainWindow.getBounds();
    preSettingsBounds = { ...b };
    const needW = Math.max(b.width, 380);
    const needH = Math.max(b.height, 540);
    if (needW !== b.width || needH !== b.height) {
      const wa = screen.getDisplayMatching(b).workArea;
      const nx = Math.max(wa.x, Math.min(wa.x + wa.width - needW, Math.round(b.x + (b.width - needW) / 2)));
      const ny = Math.max(wa.y, Math.min(wa.y + wa.height - needH, Math.round(b.y + (b.height - needH))));
      mainWindow.setBounds({ x: nx, y: ny, width: needW, height: needH });
    }
  } else if (preSettingsBounds) {
    const b = mainWindow.getBounds();
    const wa = screen.getDisplayMatching(b).workArea;
    const s = Math.max(0.35, Math.min(2.0, Number(config.avatarScale || 1.0)));
    const newW = Math.max(240, Math.round(420 * s));
    const newH = Math.max(300, Math.round(580 * s));
    let nx = Math.round(preSettingsBounds.x + (preSettingsBounds.width - newW) / 2);
    let ny = Math.round(preSettingsBounds.y + (preSettingsBounds.height - newH));
    nx = Math.max(wa.x, Math.min(wa.x + wa.width - newW, nx));
    ny = Math.max(wa.y, Math.min(wa.y + wa.height - newH, ny));
    mainWindow.setBounds({ x: nx, y: ny, width: newW, height: newH });
    preSettingsBounds = null;
  }
});

ipcMain.on('window:set-scale', (_e, scale) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const s = Math.max(0.35, Math.min(2.0, Number(scale) || 1.0));
  const b = mainWindow.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const newW = Math.max(240, Math.round(420 * s));
  const newH = Math.max(300, Math.round(580 * s));
  // Anchor bottom-center and clamp cleanly within screen workArea
  let newX = Math.round(b.x + (b.width - newW) / 2);
  let newY = Math.round(b.y + (b.height - newH));
  newX = Math.max(wa.x, Math.min(wa.x + wa.width - newW, newX));
  newY = Math.max(wa.y, Math.min(wa.y + wa.height - newH, newY));
  mainWindow.setBounds({ x: newX, y: newY, width: newW, height: newH });
  saveConfig({ avatarScale: s, windowBounds: mainWindow.getBounds() });
});

app.whenReady().then(() => {
  createWindow();
  createTray();
  if ((config.ttsVoice || 'clone:morgan') === 'clone:morgan') {
    startTtsCloneWorker();
  }
  globalShortcut.register('Alt+Space', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.webContents.send('toggle-voice');
    }
  });
  globalShortcut.register('Alt+H', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'floating');
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (asrProc) {
    try { asrProc.kill(); } catch {}
    asrProc = null;
  }
  if (ttsCloneProc) {
    try { ttsCloneProc.kill(); } catch {}
    ttsCloneProc = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
