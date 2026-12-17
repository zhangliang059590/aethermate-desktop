const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('aetherAPI', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  sendChat: (payload) => ipcRenderer.invoke('chat:send', payload),
  resetChat: () => ipcRenderer.invoke('chat:reset'),
  transcribeWav: (base64Wav) => ipcRenderer.invoke('asr:transcribe', base64Wav),
  synthesizeTTS: (text) => ipcRenderer.invoke('tts:synthesize', text),
  testFishTTS: (opts) => ipcRenderer.invoke('tts:test-fish', opts),
  pickAvatar: () => ipcRenderer.invoke('avatar:pick'),
  readAvatarFile: (filePath) => ipcRenderer.invoke('avatar:read-file', filePath),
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
  onOpenSettings: (cb) => ipcRenderer.on('open-settings', () => cb()),
  onFrontAppChanged: (cb) => ipcRenderer.on('front-app-changed', (_e, name) => cb(name)),
});
