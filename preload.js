const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('aetherAPI', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  sendChat: (payload) => ipcRenderer.invoke('chat:send', payload),
  startChatStream: (payload) => ipcRenderer.invoke('chat:stream-start', payload),
  cancelChatStream: (streamId) => ipcRenderer.send('chat:stream-cancel', streamId),
  resetChat: () => ipcRenderer.invoke('chat:reset'),
  transcribeWav: (base64Wav) => ipcRenderer.invoke('asr:transcribe', base64Wav),
  synthesizeTTS: (text) => ipcRenderer.invoke('tts:synthesize', text),
  testFishTTS: (opts) => ipcRenderer.invoke('tts:test-fish', opts),
  pickAvatar: () => ipcRenderer.invoke('avatar:pick'),
  readAvatarFile: (filePath) => ipcRenderer.invoke('avatar:read-file', filePath),
  // Native Gemini 4 Live WebSocket bidirectional audio API
  startGeminiLive: () => ipcRenderer.invoke('gemini-live:start'),
  stopGeminiLive: () => ipcRenderer.invoke('gemini-live:stop'),
  sendGeminiLiveAudio: (base64Pcm16k) => ipcRenderer.send('gemini-live:audio', base64Pcm16k),
  sendGeminiLiveAudioEnd: () => ipcRenderer.send('gemini-live:audio-end'),
  sendGeminiLiveText: (text) => ipcRenderer.send('gemini-live:text', text),
  getDroppedFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file?.path || '';
    }
  },
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:ignore-mouse', ignore),
  moveWindowBy: (dx, dy) => ipcRenderer.send('window:move-by', { dx, dy }),
  setWindowScale: (scale) => ipcRenderer.send('window:set-scale', scale),
  setSettingsOpen: (isOpen) => ipcRenderer.send('window:set-settings-open', isOpen),
  quitApp: () => ipcRenderer.send('app:quit'),
  onCursorPos: (cb) => ipcRenderer.on('cursor-pos', (_e, data) => cb(data)),
  onToggleVoice: (cb) => ipcRenderer.on('toggle-voice', () => cb()),
  onToggleLive: (cb) => ipcRenderer.on('toggle-live', () => cb()),
  onOpenSettings: (cb) => ipcRenderer.on('open-settings', () => cb()),
  onFrontAppChanged: (cb) => ipcRenderer.on('front-app-changed', (_e, name) => cb(name)),
  // Streaming chat events
  onChatUserTranscript: (cb) => ipcRenderer.on('chat:user-transcript', (_e, data) => cb(data)),
  onChatStreamDelta: (cb) => ipcRenderer.on('chat:stream-delta', (_e, data) => cb(data)),
  onChatStreamDone: (cb) => ipcRenderer.on('chat:stream-done', (_e, data) => cb(data)),
  // Native Gemini 4 Live events
  onGeminiLivePcm: (cb) => ipcRenderer.on('gemini-live:pcm24k', (_e, b64) => cb(b64)),
  onGeminiLiveInputTranscript: (cb) => ipcRenderer.on('gemini-live:input-transcript', (_e, text) => cb(text)),
  onGeminiLiveOutputTranscript: (cb) => ipcRenderer.on('gemini-live:output-transcript', (_e, text) => cb(text)),
  onGeminiLiveInterrupted: (cb) => ipcRenderer.on('gemini-live:interrupted', () => cb()),
  onGeminiLiveTurnComplete: (cb) => ipcRenderer.on('gemini-live:turn-complete', () => cb()),
  onGeminiLiveStatus: (cb) => ipcRenderer.on('gemini-live:status', (_e, data) => cb(data)),
});
