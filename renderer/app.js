import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// --- DOM Elements ---
const canvas = document.getElementById('glCanvas');
const stage = document.getElementById('stage');
const imageStage = document.getElementById('imageStage');
const morganCanvas = document.getElementById('morganCanvas');
const morganCtx = morganCanvas.getContext('2d');
const avatarImage = document.getElementById('avatarImage');
const imageAura = document.getElementById('imageAura');
const dropOverlay = document.getElementById('dropOverlay');
const bubble = document.getElementById('bubble');
const bubbleText = document.getElementById('bubbleText');
const btnToggleTts = document.getElementById('btnToggleTts');
const btnStopAudio = document.getElementById('btnStopAudio');
const dock = document.getElementById('dock');
const btnDrag = document.getElementById('btnDrag');
const btnLive = document.getElementById('btnLive');
const btnMic = document.getElementById('btnMic');
const textInput = document.getElementById('textInput');
const btnSend = document.getElementById('btnSend');
const btnAction = document.getElementById('btnAction');
const btnOutfit = document.getElementById('btnOutfit');
const btnPomo = document.getElementById('btnPomo');
const btnAmbient = document.getElementById('btnAmbient');
const pomoBadge = document.getElementById('pomoBadge');
const btnSettings = document.getElementById('btnSettings');
const settingsModal = document.getElementById('settingsModal');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnSaveSettings = document.getElementById('btnSaveSettings');
const btnPickVrm = document.getElementById('btnPickVrm');
const btnUse3dMorgan = document.getElementById('btnUse3dMorgan');
const btnUseBuiltin = document.getElementById('btnUseBuiltin');
const btnResetChat = document.getElementById('btnResetChat');

const cfgBackendMode = document.getElementById('cfgBackendMode');
const agyFields = document.getElementById('agyFields');
const geminiFields = document.getElementById('geminiFields');
const cfgAgyModel = document.getElementById('cfgAgyModel');
const cfgGeminiKey = document.getElementById('cfgGeminiKey');
const cfgGeminiModel = document.getElementById('cfgGeminiModel');
const cfgGeminiBaseUrl = document.getElementById('cfgGeminiBaseUrl');
const cfgLiveUseNativeAudio = document.getElementById('cfgLiveUseNativeAudio');
const cfgLiveVoiceName = document.getElementById('cfgLiveVoiceName');
const cfgTtsVoice = document.getElementById('cfgTtsVoice');
const cfgTtsSpeed = document.getElementById('cfgTtsSpeed');
const ttsSpeedVal = document.getElementById('ttsSpeedVal');
const fishFields = document.getElementById('fishFields');
const cfgFishKey = document.getElementById('cfgFishKey');
const cfgFishRefId = document.getElementById('cfgFishRefId');
const cfgFishModel = document.getElementById('cfgFishModel');
const btnTestFish = document.getElementById('btnTestFish');
const minimaxFields = document.getElementById('minimaxFields');
const cfgMinimaxKey = document.getElementById('cfgMinimaxKey');
const cfgMinimaxGroup = document.getElementById('cfgMinimaxGroup');
const cfgMinimaxVoice = document.getElementById('cfgMinimaxVoice');
const siliconflowFields = document.getElementById('siliconflowFields');
const cfgSfKey = document.getElementById('cfgSfKey');
const cfgSfVoice = document.getElementById('cfgSfVoice');
const cfgTtsEnabled = document.getElementById('cfgTtsEnabled');
const cfgAutoAppSense = document.getElementById('cfgAutoAppSense');
const cfgWindowPerch = document.getElementById('cfgWindowPerch');
const cfgMorganOutfit = document.getElementById('cfgMorganOutfit');
const cfgAvatarScale = document.getElementById('cfgAvatarScale');
const scaleVal = document.getElementById('scaleVal');
const cfgPersona = document.getElementById('cfgPersona');

// --- App State ---
let config = {};
let avatarMood = 'idle'; // 'idle' | 'listening' | 'thinking' | 'speaking'
let currentEmotion = 'gentle'; // 'gentle' | 'smile' | 'smirk' | 'serious' | 'annoyed' | 'stern' | 'thinking'
let emotionResetTimer = null;
let activeAction = null; // { type: 'nod'|'tilt'|'bounce'|'regal'|'pat', start: number, duration: number }
let nextIdleActionAt = 6.0;
let cursorTarget = { nx: 0, ny: 0 };
let mouthOpenLevel = 0;

// Official FGO Morgan Multi-Outfit (4 Ascensions) + 4 Daily Life Scenes
const OUTFIT_ORDER = [
  'stage2',
  'winter',
  'stage3',
  'stage1',
  'daily:reading',
  'daily:tea',
  'daily:coffee',
  'daily:working',
];
const DAILY_SCENES = {
  'daily:reading': { label: '日常 · 优雅看书', src: '../assets/morgan_daily/reading.png', altSrc: '../assets/morgan_daily/reading_turn.png', particle: 'magic' },
  'daily:tea': { label: '日常 · 午后红茶', src: '../assets/morgan_daily/tea.png', altSrc: '../assets/morgan_daily/tea_sip.png', particle: 'steam' },
  'daily:coffee': { label: '日常 · 捧咖啡杯小憩', src: '../assets/morgan_daily/coffee.png', particle: 'steam' },
  'daily:working': { label: '日常 · 托腮办公', src: '../assets/morgan_daily/working.png', particle: 'magic' },
};
let activeDailyKey = null;
let dailyImgCache = {}; // key -> { base: Image, alt: Image|null }
let morganManifest = null;
let morganCache = {}; // outfitKey -> { body: HTMLImageElement, faces: HTMLImageElement[], meta }
let activeMorganOutfit = null;
let lastDrawnFaceKey = '';

const EMOTION_TO_FACE = {
  serious: 0,
  gentle: 1,
  smile: 2,
  thinking: 3,
  speak_soft: 4,
  smirk: 5,
  speak_loud: 6,
  annoyed: 7,
  stern: 8,
  blush: 11,
};

const FGO_SHOWCASE_ACTIONS = [
  { name: '宝具 · 理想乡的尽头', emotion: 'stern', action: 'roadless', line: '『已无归途的理想乡（Roadless Camelot）』——一切灾厄，在此终结。', audioUrl: '../assets/morgan_voice/0_H100.mp3' },
  { name: '女王 · 傲娇撇头', emotion: 'blush', action: 'tsundere', line: '哼……盯着女王看这么久，真是拿你没办法。', audioUrl: '../assets/morgan_voice/0_H030.mp3' },
  { name: '礼仪 · 优雅欠身', emotion: 'smile', action: 'curtsy', line: '御主，今日也请安心将一切托付于我。', audioUrl: '../assets/morgan_voice/0_H040.mp3' },
  { name: '威严 · 妖精国之主', emotion: 'smirk', action: 'regal', line: '既为我的夫君，便不必对任何人低头。', audioUrl: '../assets/morgan_voice/0_H110.mp3' },
  { name: '沉思 · 闭目养神', emotion: 'thinking', action: 'tilt', line: '……稍微安静片刻吧，我在为你推演下一步棋。', audioUrl: '../assets/morgan_voice/0_H040.mp3' },
];
let showcaseIdx = 0;

const PAT_REACTIONS = [
  { emotion: 'blush', action: 'pat', line: '御主，随手触碰女王的头发，胆子倒是不小呢……', audioUrl: '../assets/morgan_voice/0_H030.mp3' },
  { emotion: 'annoyed', action: 'pat', line: '无礼之徒。不过看在你是夫君的份上，暂且饶你一次。', audioUrl: '../assets/morgan_voice/0_H100.mp3' },
  { emotion: 'smirk', action: 'regal', line: '哼，既然是夫君的请求，便容许你片刻吧。', audioUrl: '../assets/morgan_voice/0_H040.mp3' },
  { emotion: 'smile', action: 'bounce', line: '……仅此一次，下不为例。有正事就快说。', audioUrl: '../assets/morgan_voice/0_H110.mp3' },
  { emotion: 'stern', action: 'tilt', line: '别用这种眼神看着我，今天的事务都处理完了吗？', audioUrl: '../assets/morgan_voice/0_H030.mp3' },
  { emotion: 'thinking', action: 'nod', line: '嗯……若是你觉得疲惫了，稍作休息也无妨。', audioUrl: '../assets/morgan_voice/0_H040.mp3' },
];

function triggerAction(type, duration = 0.95) {
  activeAction = { type, start: clock.elapsedTime, duration };
}

function setEmotion(emotion, holdMs = 8000) {
  currentEmotion = emotion || 'gentle';
  if (emotionResetTimer) clearTimeout(emotionResetTimer);
  if (holdMs > 0) {
    emotionResetTimer = setTimeout(() => {
      if (avatarMood === 'idle') currentEmotion = 'gentle';
    }, holdMs);
  }
}

function inferEmotionFromReply(text) {
  const s = String(text || '');
  if (/(哼|愚蠢|无礼|别浪费|胆子|不许|警告|放肆|讨厌|烦)/.test(s)) {
    setEmotion('annoyed', 10000);
    triggerAction('regal', 1.1);
  } else if (/(得意|当然|区区|轻而易举|不过如此|女王|统治|臣服|夫君)/.test(s)) {
    setEmotion('smirk', 10000);
    triggerAction('regal', 1.0);
  } else if (/(笑|不错|辛苦|很好|高兴|喜欢|温柔|谢谢|陪伴|安心|休息)/.test(s)) {
    setEmotion('smile', 10000);
    triggerAction('bounce', 0.95);
  } else if (/(思考|分析|排查|稍等|确认|检查|看看|研究)/.test(s)) {
    setEmotion('stern', 9000);
    triggerAction('tilt', 1.0);
  } else {
    setEmotion('gentle', 8000);
    triggerAction('nod', 0.85);
  }
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function ensureMorganOutfitLoaded(outfitKey) {
  if (!morganManifest) {
    const res = await fetch('../assets/morgan_fgo/manifest.json');
    morganManifest = await res.json();
  }
  const key = morganManifest.stages[outfitKey] ? outfitKey : 'stage2';
  if (!morganCache[key]) {
    const meta = morganManifest.stages[key];
    const [body, ...faces] = await Promise.all([
      loadImg(meta.body),
      ...meta.faces.map((f) => loadImg(f)),
    ]);
    morganCache[key] = { body, faces, meta };
  }
  return { key, entry: morganCache[key] };
}

function drawMorganFrame(faceIdx) {
  if (!activeMorganOutfit || !morganCache[activeMorganOutfit]) return;
  const drawKey = `${activeMorganOutfit}:${faceIdx}`;
  if (drawKey === lastDrawnFaceKey) return;
  lastDrawnFaceKey = drawKey;

  const { body, faces, meta } = morganCache[activeMorganOutfit];
  if (morganCanvas.width !== meta.width || morganCanvas.height !== meta.height) {
    morganCanvas.width = meta.width;
    morganCanvas.height = meta.height;
  }
  morganCtx.clearRect(0, 0, morganCanvas.width, morganCanvas.height);
  morganCtx.drawImage(body, 0, 0);
  const faceImg = faces[faceIdx] || faces[1];
  if (faceImg) {
    morganCtx.drawImage(faceImg, meta.faceX, meta.faceY, meta.faceSize, meta.faceSize);
  }
}
let isRecording = false;
let recStream = null;
let recAudioCtx = null;
let recProcessor = null;
let recChunks = [];
let recSampleRate = 16000;

// Audio playback + lip-sync analyser (supports both TTS Audio elements & Gemini 4 Live 24kHz PCM stream)
let audioCtx = null;
let currentAudio = null;
let analyser = null;
let freqData = null;
let livePlayCtx = null;
let liveAnalyser = null;
let liveFreqData = null;
let livePcmPlayingCount = 0;
let liveScheduledNodes = [];
let nextLivePlayTime = 0;
let liveCallActive = false;
let liveEngineMode = 'vad-stream'; // 'vad-stream' | 'gemini-live'
let geminiLiveConnected = false;

// --- Three.js Scene (Genshin Impact-style anime lighting + rim backlight) ---
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
camera.position.set(0, 1.32, 2.35);
camera.lookAt(0, 1.24, 0);

// Genshin-style 3-point anime lighting: warm key + sky fill + strong cyan moonlight rim backlight
const hemiLight = new THREE.HemisphereLight(0xf2f7ff, 0x3b4466, 1.35);
scene.add(hemiLight);
const rimBackLight = new THREE.DirectionalLight(0x88d8ff, 1.8);
rimBackLight.position.set(-1.4, 2.2, -2.0);
scene.add(rimBackLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
keyLight.position.set(1.8, 2.6, 2.2);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x88b4ff, 0.85);
rimLight.position.set(-2.0, 1.8, -1.6);
scene.add(rimLight);

const avatarRoot = new THREE.Group();
scene.add(avatarRoot);

let currentVrm = null;
let currentGlb = null;
let glbRig = null; // { bones: { name -> { bone, restLocal, parentWorldRest, boneWorldRest } } }
let currentMixer = null;
let liveMeshRig = null; // Three.js WebGL 5,184-vertex deformable Live2D-style mesh rig!
let vrmProps = { teacup: null, book: null, lance: null };
let vrmActivity = 'idle'; // 'idle' | 'tea' | 'reading' | 'working'
let glbBaseY = 0;
let glbSpinYaw = 0;
let vrmBaseYaw = 0;
let isSpinningGlb = false;
let builtinRig = null;
const clock = new THREE.Clock();
let nextBlinkAt = 2.6;
let blinkProgress = 0;

function resizeRenderer() {
  const rect = stage.getBoundingClientRect();
  const w = Math.max(100, rect.width);
  const h = Math.max(100, rect.height);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeRenderer);
resizeRenderer();

// --- Built-in Stylized 3D FGO Morgan (摩根 · 妖精国女王) Avatar ---
function createBuiltinAvatar() {
  const group = new THREE.Group();
  group.position.set(0, 1.12, 0);

  // Materials
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfff3ec, roughness: 0.42, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xeef3ff, roughness: 0.32, metalness: 0.12 });
  const hairBackMat = new THREE.MeshStandardMaterial({ color: 0xdbe5fa, roughness: 0.36, metalness: 0.1 });
  const dressDarkMat = new THREE.MeshStandardMaterial({ color: 0x161a29, roughness: 0.55, metalness: 0.18 });
  const laceWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f4ff, roughness: 0.4, metalness: 0.08 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x262c40, roughness: 0.25, metalness: 0.75 });
  const veilMat = new THREE.MeshStandardMaterial({
    color: 0x121626,
    roughness: 0.6,
    metalness: 0.1,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: 0x8cd0ff,
    emissive: 0x4ca8ff,
    emissiveIntensity: 1.35,
    roughness: 0.12,
    metalness: 0.2,
  });
  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: 0x8ec8ff,
    emissive: 0x4da4ff,
    emissiveIntensity: 0.75,
    roughness: 0.15,
  });
  const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x1c2f63, roughness: 0.1 });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x1a1e2e, roughness: 0.4 });
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xf7a8bc, transparent: true, opacity: 0.38 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0xe27a92, roughness: 0.35 });

  // --- Body / Gothic Royal Gown ---
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = -0.34;
  group.add(bodyGroup);

  // Flared royal skirt
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.54, 32), dressDarkMat);
  skirt.position.y = -0.18;
  bodyGroup.add(skirt);

  // Silver-white inner apron/trim on skirt front
  const skirtTrim = new THREE.Mesh(new THREE.ConeGeometry(0.366, 0.06, 32, 1, true), laceWhiteMat);
  skirtTrim.position.y = -0.41;
  bodyGroup.add(skirtTrim);

  // Corset torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.32, 24), dressDarkMat);
  torso.position.y = 0.08;
  bodyGroup.add(torso);

  // White lace royal collar & chest bib
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.032, 14, 32), laceWhiteMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.21;
  bodyGroup.add(collar);

  const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), gemMat);
  brooch.scale.set(0.85, 1.15, 0.55);
  brooch.position.set(0, 0.15, 0.155);
  bodyGroup.add(brooch);

  // Gothic sleeves + slender arms
  const sleeveGeo = new THREE.SphereGeometry(0.085, 16, 16);
  const sleeveL = new THREE.Mesh(sleeveGeo, dressDarkMat);
  sleeveL.scale.set(0.95, 1.25, 0.95);
  sleeveL.position.set(-0.2, 0.15, 0);
  const sleeveR = sleeveL.clone();
  sleeveR.position.x = 0.2;
  bodyGroup.add(sleeveL, sleeveR);

  const armGeo = new THREE.CapsuleGeometry(0.034, 0.18, 8, 12);
  const armL = new THREE.Mesh(armGeo, dressDarkMat);
  armL.position.set(-0.23, -0.02, 0.02);
  armL.rotation.z = -0.18;
  const armR = armL.clone();
  armR.position.x = 0.23;
  armR.rotation.z = 0.18;
  bodyGroup.add(armL, armR);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.11, 16), skinMat);
  neck.position.y = 0.25;
  bodyGroup.add(neck);

  // --- Head Group (tracks cursor) ---
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.12;
  group.add(headGroup);

  // Sculpted anime face
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.275, 36, 36), skinMat);
  head.scale.set(0.98, 1.02, 0.94);
  headGroup.add(head);

  // Eyes (left & right groups for blinking)
  function buildAnimeEye(side) {
    const eg = new THREE.Group();
    eg.position.set(side * 0.095, -0.015, 0.238);
    eg.rotation.y = side * 0.18;

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.048, 20, 20), whiteMat);
    sclera.scale.set(1.05, 1.15, 0.35);
    eg.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.037, 20, 20), eyeIrisMat);
    iris.scale.set(0.95, 1.12, 0.38);
    iris.position.set(0, -0.002, 0.01);
    eg.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 16), eyePupilMat);
    pupil.scale.set(0.9, 1.1, 0.4);
    pupil.position.set(0, -0.003, 0.018);
    eg.add(pupil);

    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), whiteMat);
    hl1.position.set(-0.012, 0.016, 0.024);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), whiteMat);
    hl2.position.set(0.012, -0.013, 0.023);
    eg.add(hl1, hl2);

    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.009, 8, 20, Math.PI * 0.85), lashMat);
    lash.rotation.z = Math.PI * 0.08;
    lash.position.set(0, 0.012, 0.018);
    eg.add(lash);

    return eg;
  }
  const leftEye = buildAnimeEye(-1);
  const rightEye = buildAnimeEye(1);
  headGroup.add(leftEye, rightEye);

  // Soft cheek blush
  const blushL = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), blushMat);
  blushL.position.set(-0.135, -0.068, 0.225);
  blushL.rotation.y = -0.35;
  const blushR = blushL.clone();
  blushR.position.x = 0.135;
  blushR.rotation.y = 0.35;
  headGroup.add(blushL, blushR);

  // Mouth (60fps lip-sync driven)
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), mouthMat);
  mouth.scale.set(1.2, 0.35, 0.5);
  mouth.position.set(0, -0.112, 0.242);
  headGroup.add(mouth);

  // --- Silver-White Hair (Morgan's iconic hairstyle) ---
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.295, 32, 32, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCap.position.set(0, 0.02, -0.015);
  headGroup.add(hairCap);

  // Layered bangs across forehead
  const bangAngles = [-0.42, -0.22, 0, 0.22, 0.42];
  bangAngles.forEach((ang, idx) => {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.2, 10), hairMat);
    bang.rotation.z = Math.PI + ang * 0.35;
    bang.rotation.x = 0.22;
    const rad = 0.255;
    bang.position.set(Math.sin(ang) * rad, 0.11 - (idx === 2 ? 0.01 : 0), Math.cos(ang) * rad);
    headGroup.add(bang);
  });

  // Long side hair locks framing cheeks
  const sideLockGeo = new THREE.ConeGeometry(0.072, 0.56, 12);
  const sideLockL = new THREE.Mesh(sideLockGeo, hairMat);
  sideLockL.rotation.z = Math.PI - 0.12;
  sideLockL.position.set(-0.245, -0.11, 0.08);
  const sideLockR = new THREE.Mesh(sideLockGeo, hairMat);
  sideLockR.rotation.z = Math.PI + 0.12;
  sideLockR.position.set(0.245, -0.11, 0.08);
  headGroup.add(sideLockL, sideLockR);

  // Flowing long silver back hair
  const backHair = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.35, 0.88, 24, 1, false, Math.PI * 0.65, Math.PI * 1.7), hairBackMat);
  backHair.position.set(0, -0.32, -0.09);
  headGroup.add(backHair);

  // --- Morgan's Gothic Crown Tiara ---
  const crownGroup = new THREE.Group();
  crownGroup.position.set(0, 0.26, 0.07);
  crownGroup.rotation.x = -0.22;
  headGroup.add(crownGroup);

  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.016, 10, 28, Math.PI * 1.15), crownMat);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.rotation.z = -Math.PI * 0.075;
  crownGroup.add(crownBand);

  const spikeConfigs = [
    { x: 0, h: 0.13, z: 0.135, rz: 0 },
    { x: -0.075, h: 0.095, z: 0.11, rz: 0.28 },
    { x: 0.075, h: 0.095, z: 0.11, rz: -0.28 },
  ];
  spikeConfigs.forEach((sc) => {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.022, sc.h, 6), crownMat);
    spike.position.set(sc.x, sc.h / 2, sc.z);
    spike.rotation.z = sc.rz;
    crownGroup.add(spike);
  });

  const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), gemMat);
  crownGem.position.set(0, 0.045, 0.155);
  crownGroup.add(crownGem);

  // --- Signature Translucent Black Bridal Veil ---
  const veil = new THREE.Mesh(
    new THREE.ConeGeometry(0.46, 0.98, 24, 1, true, Math.PI * 0.55, Math.PI * 1.9),
    veilMat
  );
  veil.position.set(0, -0.18, -0.07);
  headGroup.add(veil);

  // --- Rhongomyniad Floating Magic Halo & Crystal Lances ---
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.04, -0.34);
  group.add(haloGroup);

  const haloMat = new THREE.MeshStandardMaterial({
    color: 0x8bc8ff,
    emissive: 0x4ea4ff,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0.82,
  });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 12, 64), haloMat);
  haloGroup.add(halo);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.007, 10, 48), haloMat);
  haloGroup.add(innerRing);

  // 3 floating Rhongomyniad crystal spears orbiting behind her
  const spears = [];
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const spear = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemMat);
    spear.scale.set(0.45, 2.3, 0.45);
    spear.position.set(Math.cos(angle) * 0.42, Math.sin(angle) * 0.42, 0);
    spear.rotation.z = angle - Math.PI / 2;
    haloGroup.add(spear);
    spears.push(spear);
  }

  return {
    group,
    headGroup,
    leftEye,
    rightEye,
    mouth,
    halo: haloGroup,
    eyeMat: eyeIrisMat,
    haloMat,
    gemMat,
    sideLockL,
    sideLockR,
    veil,
  };
}

function create3dTeacup() {
  const g = new THREE.Group();
  const porcelain = new THREE.MeshStandardMaterial({ color: 0xfaf8f5, roughness: 0.22, metalness: 0.08 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe6b94c, roughness: 0.25, metalness: 0.78 });
  const teaMat = new THREE.MeshStandardMaterial({ color: 0x8b3a1a, roughness: 0.12 });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.026, 0.055, 20), porcelain);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.003, 10, 24), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.027;
  const tea = new THREE.Mesh(new THREE.CircleGeometry(0.034, 18), teaMat);
  tea.rotation.x = -Math.PI / 2;
  tea.position.y = 0.02;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0035, 8, 16, Math.PI * 1.3), gold);
  handle.position.set(0.038, 0.002, 0);
  handle.rotation.z = -Math.PI * 0.65;
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.044, 0.009, 24), porcelain);
  saucer.position.y = -0.031;
  g.add(cup, rim, tea, handle, saucer);
  g.visible = false;
  return g;
}

function create3dBook() {
  const g = new THREE.Group();
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x182b52, roughness: 0.45, metalness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xdcb450, roughness: 0.3, metalness: 0.7 });
  const pageMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e1, roughness: 0.8 });
  const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.008), coverMat);
  leftCover.position.set(-0.056, 0, 0);
  leftCover.rotation.y = 0.28;
  const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.008), coverMat);
  rightCover.position.set(0.056, 0, 0);
  rightCover.rotation.y = -0.28;
  const leftPages = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.012), pageMat);
  leftPages.position.set(-0.052, 0, 0.008);
  leftPages.rotation.y = 0.28;
  const rightPages = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.012), pageMat);
  rightPages.position.set(0.052, 0, 0.008);
  rightPages.rotation.y = -0.28;
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.152, 0.014), goldMat);
  g.add(leftCover, rightCover, leftPages, rightPages, spine);
  g.visible = false;
  return g;
}

function createMorgan3dCrown() {
  const g = new THREE.Group();
  const obsidian = new THREE.MeshStandardMaterial({ color: 0x181c2c, roughness: 0.28, metalness: 0.82 });
  const cyanGem = new THREE.MeshStandardMaterial({
    color: 0x6cd4ff,
    emissive: 0x2ba8ff,
    emissiveIntensity: 1.25,
    roughness: 0.12,
    metalness: 0.25,
  });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.009, 12, 32), obsidian);
  band.rotation.x = Math.PI / 2;
  g.add(band);
  // Iconic gothic crown spikes with cyan crystal tips
  const spikeAngles = [-0.85, -0.45, 0, 0.45, 0.85, Math.PI - 0.55, Math.PI, Math.PI + 0.55];
  spikeAngles.forEach((ang, i) => {
    const isCenter = i === 2;
    const h = isCenter ? 0.115 : (i === 1 || i === 3 ? 0.088 : 0.062);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(isCenter ? 0.014 : 0.01, h, 4), obsidian);
    spike.position.set(Math.sin(ang) * 0.082, h * 0.46, Math.cos(ang) * 0.082);
    spike.rotation.z = -Math.sin(ang) * 0.16;
    spike.rotation.x = Math.cos(ang) * 0.14;
    g.add(spike);
    if (i <= 4) {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(isCenter ? 0.013 : 0.0085, 0), cyanGem);
      gem.position.set(Math.sin(ang) * 0.086, h * 0.35, Math.cos(ang) * 0.086);
      g.add(gem);
    }
  });
  return g;
}

function createMorgan3dBackBow() {
  const g = new THREE.Group();
  const satin = new THREE.MeshStandardMaterial({ color: 0x151822, roughness: 0.52, metalness: 0.12 });
  const wingGeo = new THREE.BoxGeometry(0.095, 0.055, 0.018);
  const leftW = new THREE.Mesh(wingGeo, satin);
  leftW.position.set(-0.048, 0.01, 0);
  leftW.rotation.z = 0.25;
  leftW.rotation.y = 0.22;
  const rightW = new THREE.Mesh(wingGeo, satin);
  rightW.position.set(0.048, 0.01, 0);
  rightW.rotation.z = -0.25;
  rightW.rotation.y = -0.22;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), satin);
  const tailGeo = new THREE.BoxGeometry(0.032, 0.11, 0.012);
  const tL = new THREE.Mesh(tailGeo, satin);
  tL.position.set(-0.028, -0.058, 0);
  tL.rotation.z = -0.22;
  const tR = new THREE.Mesh(tailGeo, satin);
  tR.position.set(0.028, -0.058, 0);
  tR.rotation.z = 0.22;
  g.add(leftW, rightW, knot, tL, tR);
  return g;
}

function createMorgan3dLance() {
  const g = new THREE.Group();
  const obsidian = new THREE.MeshStandardMaterial({ color: 0x151926, roughness: 0.24, metalness: 0.86 });
  const cyanGlow = new THREE.MeshStandardMaterial({
    color: 0x6ce0ff,
    emissive: 0x22b6ff,
    emissiveIntensity: 1.65,
    roughness: 0.12,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 1.54, 16), obsidian);
  const collarGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.014, 0.16, 8), obsidian);
  collarGuard.position.y = 0.34;
  const upperCollar = new THREE.Mesh(new THREE.ConeGeometry(0.040, 0.12, 4), obsidian);
  upperCollar.position.y = 0.62;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.22, 4), obsidian);
  tip.position.y = 0.74;
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.034, 0.022), obsidian);
  cross.position.y = 0.52;
  // Stage-2 Rhongomyniad gothic cross-halberd crescent wings & cyan runes
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.030, 0.14, 4), obsidian);
    wing.position.set(side * 0.16, 0.52, 0);
    wing.rotation.z = -side * (Math.PI / 2);
    const barb = new THREE.Mesh(new THREE.ConeGeometry(0.020, 0.08, 4), obsidian);
    barb.position.set(side * 0.09, 0.565, 0);
    barb.rotation.z = -side * 0.45;
    const barbLow = new THREE.Mesh(new THREE.ConeGeometry(0.020, 0.08, 4), obsidian);
    barbLow.position.set(side * 0.09, 0.475, 0);
    barbLow.rotation.z = Math.PI + side * 0.45;
    const bladeGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.015, 0), cyanGlow);
    bladeGem.scale.set(2.3, 0.55, 0.55);
    bladeGem.position.set(side * 0.10, 0.52, 0.010);
    g.add(wing, barb, barbLow, bladeGem);
  }
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), cyanGlow);
  core.scale.set(0.72, 1.38, 0.65);
  core.position.y = 0.52;
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016 - i * 0.0012, 0.0030, 8, 20), cyanGlow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.27 - i * 0.048;
    g.add(ring);
  }
  g.add(shaft, collarGuard, upperCollar, tip, cross, core);
  return g;
}

function setVrmActivity(act) {
  vrmActivity = act || 'idle';
  if (vrmProps.teacup) vrmProps.teacup.visible = vrmActivity === 'tea';
  if (vrmProps.book) vrmProps.book.visible = vrmActivity === 'reading';
  if (vrmProps.lance) vrmProps.lance.visible = Boolean(currentVrm && vrmActivity === 'idle');
}

function clearAvatarScene() {
  currentMixer = null;
  glbRig = null;
  vrmProps = { teacup: null, book: null, lance: null };
  vrmActivity = 'idle';
  if (liveMeshRig) {
    avatarRoot.remove(liveMeshRig.mesh);
    liveMeshRig.geom.dispose();
    liveMeshRig.mat.dispose();
    liveMeshRig.tex.dispose();
    liveMeshRig = null;
  }
  if (currentVrm) {
    avatarRoot.remove(currentVrm.scene);
    VRMUtils.deepDispose(currentVrm.scene);
    currentVrm = null;
  }
  if (currentGlb) {
    avatarRoot.remove(currentGlb);
    currentGlb.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose?.());
      }
    });
    currentGlb = null;
  }
  if (builtinRig) {
    avatarRoot.remove(builtinRig.group);
    builtinRig = null;
  }
}

// Genshin-style bright 2-tone cel gradient (keeps anime face bright & crisp without grey 3D chin shadows!)
const genshinToonGrad = (() => {
  const data = new Uint8Array([
    224, 228, 240, 255,
    244, 246, 252, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

const _tmpEuler = new THREE.Euler();
const _tmpDeltaQ = new THREE.Quaternion();
const _tmpTargetQ = new THREE.Quaternion();

function setGlbBoneModelEuler(entry, rx, ry, rz, slerpAlpha = 0.14) {
  if (!entry) return;
  _tmpEuler.set(rx, ry, rz, 'XYZ');
  _tmpDeltaQ.setFromEuler(_tmpEuler);
  // Q_local = inv(Q_parent_world_rest) * DeltaQ_model * Q_bone_world_rest
  _tmpTargetQ.copy(entry.parentWorldInv).multiply(_tmpDeltaQ).multiply(entry.boneWorldRest);
  entry.bone.quaternion.slerp(_tmpTargetQ, slerpAlpha);
}

async function loadGlbAvatar(sourceUrl, isFilePath = false) {
  let urlToLoad = sourceUrl;
  let tempBlobUrl = null;
  if (isFilePath) {
    const res = await window.aetherAPI.readAvatarFile(sourceUrl);
    if (!res.ok) {
      showBubble(`加载 3D 模型失败：${res.error}`, true);
      showBuiltinAvatar();
      return;
    }
    const binStr = atob(res.base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    tempBlobUrl = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
    urlToLoad = tempBlobUrl;
  }

  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(urlToLoad);
    if (tempBlobUrl) URL.revokeObjectURL(tempBlobUrl);

    clearAvatarScene();
    imageStage.classList.add('hidden');
    canvas.classList.remove('hidden');

    const root = new THREE.Group();
    const model = gltf.scene;

    // Normalize bounding box to height ~1.72 centered cleanly for upper/three-quarter desktop framing
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const normScale = 1.72 / maxDim;
    model.scale.setScalar(normScale);
    model.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);

    // Upgrade textured anime meshes to Genshin 2-tone Cel-Shader (crisp face, zero grey chin mud!)
    // and collect any named Humanoid Bones from Blender rig!
    const foundBones = {};
    model.updateMatrixWorld(true);
    model.traverse((obj) => {
      if (obj.isBone && obj.name) {
        foundBones[obj.name] = obj;
      }
      if ((obj.isMesh || obj.isSkinnedMesh) && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const nextMats = mats.map((m) => {
          if (m.map) {
            m.map.colorSpace = THREE.SRGBColorSpace;
            m.map.anisotropy = 4;
            // Pure unlit anime cel texture: 100% crisp Takeuchi lineart & colors with ZERO crawling shadow-band shimmer!
            return new THREE.MeshBasicMaterial({
              map: m.map,
            });
          }
          return m;
        });
        obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
      }
    });

    // Compute rest world quaternions relative to model root for bone-roll-invariant skeletal animation
    const modelWorldQ = new THREE.Quaternion();
    model.getWorldQuaternion(modelWorldQ);
    const modelWorldInv = modelWorldQ.clone().invert();
    if (foundBones.head && (foundBones.leftUpperArm || foundBones.rightUpperArm)) {
      const entries = {};
      for (const [bname, bone] of Object.entries(foundBones)) {
        const bw = new THREE.Quaternion();
        bone.getWorldQuaternion(bw);
        bw.premultiply(modelWorldInv);
        const pw = new THREE.Quaternion();
        if (bone.parent) {
          bone.parent.getWorldQuaternion(pw);
          pw.premultiply(modelWorldInv);
        }
        entries[bname] = {
          bone,
          boneWorldRest: bw,
          parentWorldInv: pw.clone().invert(),
        };
      }
      glbRig = { bones: entries };

      // Attach 3D Teacup, Grimoire Book, and Rhongomyniad Lance to rigged Morgan's hands!
      const teacup = create3dTeacup();
      const book = create3dBook();
      const lance = createMorgan3dLance();
      if (foundBones.rightHand) {
        teacup.scale.setScalar(1.35);
        teacup.position.set(0, 0.04, 0.03);
        foundBones.rightHand.add(teacup);
      }
      if (foundBones.leftHand) {
        book.scale.setScalar(1.25);
        book.position.set(0, 0.05, 0.06);
        book.rotation.set(-0.4, 0.2, 0);
        foundBones.leftHand.add(book);

        lance.scale.setScalar(0.95);
        lance.position.set(0, 0.06, 0.03);
        lance.rotation.set(0.15, 0, -0.25);
        foundBones.leftHand.add(lance);
      }
      vrmProps = { teacup, book, lance };
      setVrmActivity('idle');
    } else if (gltf.animations && gltf.animations.length > 0) {
      currentMixer = new THREE.AnimationMixer(model);
      currentMixer.clipAction(gltf.animations[0]).play();
    }

    root.add(model);
    glbBaseY = 0.86;
    glbSpinYaw = 0;
    root.position.set(0, glbBaseY, 0);
    avatarRoot.add(root);
    currentGlb = root;

    // Frame full crown tip down to boots/knees cleanly with top margin below speech bubble!
    camera.position.set(0, 1.06, 2.82);
    camera.lookAt(0, 0.99, 0);
    applyAvatarScale();
  } catch (err) {
    if (tempBlobUrl) URL.revokeObjectURL(tempBlobUrl);
    showBubble(`3D 模型加载失败，已回退 2D 立绘：${err.message}`, true);
    showBuiltinAvatar();
  }
}

function buildLive2dWebGLRig(aspect, headNormX = 0.487, headNormY = 0.374) {
  const segX = 68;
  const segY = 68;
  const height = 1.92;
  const width = height * aspect;
  const geom = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const count = pos.count;
  const basePos = new Float32Array(count * 3);
  const weights = {
    head: new Float32Array(count),
    chest: new Float32Array(count),
    hair: new Float32Array(count),
    lance: new Float32Array(count),
    leftArm: new Float32Array(count),
    anchor: new Float32Array(count),
  };

  for (let i = 0; i < count; i++) {
    const u = uv.getX(i);       // 0 (left/lance) -> 1 (right/ponytail)
    const vTop = 1 - uv.getY(i); // 0 (top crown) -> 1 (bottom waist/legs)

    // Smooth localized anatomical weights
    const dhx = (u - headNormX) / 0.145;
    const dhy = (vTop - headNormY) / 0.19;
    const wHead = Math.exp(-(dhx * dhx + dhy * dhy));

    const dcx = (u - headNormX) / 0.16;
    const dcy = (vTop - (headNormY + 0.25)) / 0.15;
    const wChest = Math.exp(-(dcx * dcx + dcy * dcy)) * (1 - wHead * 0.7);

    // Long flowing silver ponytail & ribbons on the right side
    const hairRight = Math.max(0, Math.min(1, (u - (headNormX + 0.08)) / 0.16));
    const hairVert = Math.max(0, Math.min(1, (vTop - (headNormY - 0.05)) / 0.22));
    const wHair = hairRight * hairVert * (1 - wHead * 0.85);

    // Right arm + Rhongomyniad staff on the left side of image (u < headNormX - 0.09)
    const wLance = Math.max(0, Math.min(1, ((headNormX - 0.09) - u) / 0.16)) * (1 - wHead * 0.9);

    // Left forearm / hand on lower-right side near torso
    const dlx = (u - (headNormX + 0.13)) / 0.11;
    const dly = (vTop - (headNormY + 0.42)) / 0.16;
    const wLeftArm = Math.exp(-(dlx * dlx + dly * dly)) * (1 - wHair * 0.5);

    // Lower body stays anchored so she does NOT bob up and down like a cardboard standee!
    const wAnchor = Math.max(0, Math.min(1, (vTop - 0.80) / 0.18));

    // 2.5D stereo Z-relief depth: face & chest forward (+Z), lance slightly forward, back ponytail behind (-Z)
    const zDepth = wHead * 0.085 + wChest * 0.065 + wLance * 0.04 - wHair * 0.075;

    basePos[i * 3] = pos.getX(i);
    basePos[i * 3 + 1] = pos.getY(i);
    basePos[i * 3 + 2] = zDepth;
    pos.setZ(i, zDepth);

    weights.head[i] = wHead;
    weights.chest[i] = wChest;
    weights.hair[i] = wHair;
    weights.lance[i] = wLance;
    weights.leftArm[i] = wLeftArm;
    weights.anchor[i] = wAnchor;
  }

  const tex = new THREE.CanvasTexture(morganCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.015,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(0, 1.16, 0);

  // Pivot coordinates in mesh local space
  const neckPivotX = (headNormX - 0.5) * width;
  const neckPivotY = (0.5 - (headNormY + 0.11)) * height;
  const rShoulderX = (headNormX - 0.10 - 0.5) * width;
  const rShoulderY = (0.5 - (headNormY + 0.16)) * height;
  const chestPivotX = (headNormX - 0.5) * width;
  const chestPivotY = (0.5 - (headNormY + 0.26)) * height;

  return {
    mesh,
    geom,
    mat,
    tex,
    basePos,
    weights,
    width,
    height,
    pivots: { neckPivotX, neckPivotY, rShoulderX, rShoulderY, chestPivotX, chestPivotY },
  };
}

async function showBuiltinAvatar(outfitOverride = null) {
  clearAvatarScene();
  canvas.classList.add('hidden');
  imageStage.classList.remove('hidden');
  avatarImage.classList.add('hidden');
  morganCanvas.classList.remove('hidden');
  const desired = outfitOverride || config.morganOutfit || 'stage2';

  if (DAILY_SCENES[desired]) {
    activeMorganOutfit = null;
    activeDailyKey = desired;
    const sc = DAILY_SCENES[desired];
    if (!dailyImgCache[desired]) {
      const base = await loadImg(sc.src);
      const alt = sc.altSrc ? await loadImg(sc.altSrc).catch(() => null) : null;
      dailyImgCache[desired] = { base, alt };
    }
    const { base } = dailyImgCache[desired];
    morganCanvas.width = base.width;
    morganCanvas.height = base.height;
    morganCtx.clearRect(0, 0, base.width, base.height);
    morganCtx.drawImage(base, 0, 0);
  } else {
    activeDailyKey = null;
    try {
      const { key } = await ensureMorganOutfitLoaded(desired);
      activeMorganOutfit = key;
      lastDrawnFaceKey = '';
      drawMorganFrame(EMOTION_TO_FACE[currentEmotion] ?? 1);
    } catch (err) {
      console.warn('[morgan] manifest load failed:', err);
    }
  }
  applyAvatarScale();
}

async function loadVrmAvatar(filePathOrUrl, isLocalFile = true) {
  let loadUrl = filePathOrUrl;
  let tempBlobUrl = null;
  if (isLocalFile) {
    const res = await window.aetherAPI.readAvatarFile(filePathOrUrl);
    if (!res.ok) {
      showBubble(`加载 VRM 失败：${res.error}`, true);
      showBuiltinAvatar();
      return;
    }
    const binStr = atob(res.base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    tempBlobUrl = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
    loadUrl = tempBlobUrl;
  }

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  try {
    const gltf = await loader.loadAsync(loadUrl);
    if (tempBlobUrl) URL.revokeObjectURL(tempBlobUrl);
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('文件不是有效的 VRM 模型');

    clearAvatarScene();
    imageStage.classList.add('hidden');
    canvas.classList.remove('hidden');

    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    vrmBaseYaw = vrm.meta?.metaVersion === '0' ? Math.PI : 0;
    if (vrm.meta?.metaVersion === '0') {
      VRMUtils.rotateVRM0(vrm);
    }

    // Relax arms out of T-pose
    const lUpper = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
    const rUpper = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
    const lLower = vrm.humanoid?.getNormalizedBoneNode('leftLowerArm');
    const rLower = vrm.humanoid?.getNormalizedBoneNode('rightLowerArm');
    if (lUpper) lUpper.rotation.z = 1.15;
    if (rUpper) rUpper.rotation.z = -1.15;
    if (lLower) lLower.rotation.z = 0.15;
    if (rLower) rLower.rotation.z = -0.15;

    // Graceful anime finger curl: right hand wraps around Rhongomyniad staff, left hand relaxes naturally!
    for (const [fIdx, finger] of ['Index', 'Middle', 'Ring', 'Little'].entries()) {
      for (const seg of ['Proximal', 'Intermediate', 'Distal']) {
        const rB = vrm.humanoid?.getNormalizedBoneNode(`right${finger}${seg}`);
        if (rB) rB.rotation.z = -0.52 - fIdx * 0.05;
        const lB = vrm.humanoid?.getNormalizedBoneNode(`left${finger}${seg}`);
        if (lB) lB.rotation.z = 0.16 + fIdx * 0.06;
      }
    }
    const rThumb = vrm.humanoid?.getNormalizedBoneNode('rightThumbProximal');
    if (rThumb) { rThumb.rotation.y = -0.45; rThumb.rotation.z = -0.35; }

    glbSpinYaw = 0;
    avatarRoot.add(vrm.scene);
    currentVrm = vrm;

    // Attach real 3D props (teacup, grimoire book, Rhongomyniad lance) & FGO Morgan Crown/Bow to VRM bones!
    const headBone = vrm.humanoid?.getNormalizedBoneNode('head');
    const neckBone = vrm.humanoid?.getNormalizedBoneNode('neck');
    const rHand = vrm.humanoid?.getNormalizedBoneNode('rightHand');
    const lHand = vrm.humanoid?.getNormalizedBoneNode('leftHand');

    let hasBuiltInCrown = false;
    vrm.scene.traverse((obj) => {
      if (obj.name && obj.name.includes('Morgan_Crown')) hasBuiltInCrown = true;
    });

    if (!isLocalFile && !hasBuiltInCrown) {
      if (headBone) {
        const crown = createMorgan3dCrown();
        crown.position.set(0, 0.145, 0.01);
        crown.rotation.x = -0.1;
        headBone.add(crown);

        const bow = createMorgan3dBackBow();
        bow.position.set(0, 0.075, -0.105);
        headBone.add(bow);
      }
      if (neckBone) {
        const choker = new THREE.Mesh(
          new THREE.TorusGeometry(0.048, 0.008, 10, 24),
          new THREE.MeshStandardMaterial({ color: 0x1ea8e8, roughness: 0.35, metalness: 0.2 })
        );
        choker.rotation.x = Math.PI / 2;
        choker.position.set(0, 0.03, 0);
        neckBone.add(choker);
      }
    }

    const teacup = create3dTeacup();
    const book = create3dBook();
    const lance = createMorgan3dLance();
    if (rHand) {
      teacup.position.set(0.03, -0.02, 0.05);
      rHand.add(teacup);

      // Official FGO Stage-2 pose: upright royal Rhongomyniad cross-staff gripped right inside Morgan's RIGHT palm (viewer's left!)
      lance.scale.setScalar(0.84);
      lance.position.set(-0.04, 0.02, 0.03);
      lance.rotation.set(0.08, 0.0, 1.18);
      rHand.add(lance);
    }
    if (lHand) {
      book.position.set(-0.04, 0.03, 0.08);
      book.rotation.set(-0.35, 0.2, 0);
      lHand.add(book);
    }
    vrmProps = { teacup, book, lance };
    setVrmActivity('idle');

    // Auto-frame Stage-2 Morgan three-quarter view cleanly below speech bubble!
    const box = new THREE.Box3().setFromObject(vrm.scene);
    const size = box.getSize(new THREE.Vector3());
    const headNode = vrm.humanoid?.getNormalizedBoneNode('head');
    const headY = headNode ? headNode.getWorldPosition(new THREE.Vector3()).y : size.y * 0.85;
    camera.position.set(0, headY - 0.14, Math.max(1.56, size.y * 1.16));
    camera.lookAt(0, headY - 0.20, 0);
    applyAvatarScale();
  } catch (err) {
    if (tempBlobUrl) URL.revokeObjectURL(tempBlobUrl);
    showBubble(`VRM 解析失败：${err.message}`, true);
    showBuiltinAvatar();
  }
}

async function loadFbxAvatar(filePath) {
  const res = await window.aetherAPI.readAvatarFile(filePath);
  if (!res.ok) {
    showBubble(`加载 FBX 失败：${res.error}`, true);
    showBuiltinAvatar();
    return;
  }
  const binStr = atob(res.base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));

  const loader = new FBXLoader();
  try {
    const fbx = await loader.loadAsync(blobUrl);
    URL.revokeObjectURL(blobUrl);

    clearAvatarScene();
    imageStage.classList.add('hidden');
    canvas.classList.remove('hidden');

    const root = new THREE.Group();
    const box = new THREE.Box3().setFromObject(fbx);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const normScale = 1.85 / maxDim;
    fbx.scale.setScalar(normScale);
    fbx.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);

    if (fbx.animations && fbx.animations.length > 0) {
      currentMixer = new THREE.AnimationMixer(fbx);
      currentMixer.clipAction(fbx.animations[0]).play();
    }

    root.add(fbx);
    glbBaseY = 1.15;
    glbSpinYaw = 0;
    root.position.set(0, glbBaseY, 0);
    avatarRoot.add(root);
    currentGlb = root;

    camera.position.set(0, 1.18, 2.75);
    camera.lookAt(0, 1.14, 0);
    applyAvatarScale();
  } catch (err) {
    URL.revokeObjectURL(blobUrl);
    showBubble(`FBX 解析失败：${err.message}`, true);
    showBuiltinAvatar();
  }
}

async function loadImageAvatar(filePath) {
  const res = await window.aetherAPI.readAvatarFile(filePath);
  if (!res.ok) {
    showBubble(`加载图片失败：${res.error}`, true);
    showBuiltinAvatar();
    return;
  }
  clearAvatarScene();
  canvas.classList.add('hidden');
  imageStage.classList.remove('hidden');
  activeMorganOutfit = null;
  morganCanvas.classList.add('hidden');
  avatarImage.classList.remove('hidden');
  const mime = res.ext === '.webp' ? 'image/webp' : res.ext === '.gif' ? 'image/gif' : 'image/png';
  avatarImage.src = `data:${mime};base64,${res.base64}`;
  applyAvatarScale();
}

function applyAvatarScale() {
  // The Electron window itself scales smoothly with config.avatarScale, so keep avatarRoot at 1.0
  // to prevent double-shrinking or dropping the 3D character toward the floor!
  avatarRoot.scale.setScalar(1.0);
}

async function applyConfiguredAvatar() {
  if (config.avatarType === 'vrm') {
    if (config.avatarPath) {
      await loadVrmAvatar(config.avatarPath, true);
    } else {
      await loadVrmAvatar('../assets/morgan_3d.vrm', false);
    }
  } else if (config.avatarType === 'fbx' && config.avatarPath) {
    await loadFbxAvatar(config.avatarPath);
  } else if (config.avatarType === 'glb') {
    if (config.avatarPath) {
      await loadGlbAvatar(config.avatarPath, true);
    } else {
      await loadGlbAvatar('../assets/morgan_true3d.glb', false);
    }
  } else if (config.avatarType === 'image' && config.avatarPath) {
    await loadImageAvatar(config.avatarPath);
  } else {
    await showBuiltinAvatar();
  }
}

// --- 60fps Animation Loop (breathing, blinking, cursor tracking, lip-sync) ---
function getMoodColor(mood) {
  if (mood === 'listening') return 0xff6b88;
  if (mood === 'thinking') return 0xffc857;
  if (mood === 'speaking') return 0x6bffc6;
  return 0x5cc8ff;
}

function updateAudioAmplitude() {
  if (analyser && freqData && currentAudio && !currentAudio.paused) {
    analyser.getByteFrequencyData(freqData);
    let sum = 0;
    const len = Math.min(28, freqData.length);
    for (let i = 1; i < len; i++) sum += freqData[i];
    const target = Math.min(1, (sum / (len * 115)) * 1.45);
    mouthOpenLevel += (target - mouthOpenLevel) * 0.45;
  } else if (liveAnalyser && liveFreqData && livePcmPlayingCount > 0) {
    liveAnalyser.getByteFrequencyData(liveFreqData);
    let sum = 0;
    const len = Math.min(28, liveFreqData.length);
    for (let i = 1; i < len; i++) sum += liveFreqData[i];
    const target = Math.min(1, (sum / (len * 110)) * 1.5);
    mouthOpenLevel += (target - mouthOpenLevel) * 0.45;
  } else {
    mouthOpenLevel *= 0.8;
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  updateAudioAmplitude();

  // Blinking cadence
  if (t >= nextBlinkAt) {
    blinkProgress += dt * 7.5;
    if (blinkProgress >= Math.PI) {
      blinkProgress = 0;
      nextBlinkAt = t + 2.4 + Math.random() * 3.2;
    }
  }
  const blinkVal = Math.sin(blinkProgress);

  // Periodic subtle idle motions so Morgan feels genuinely alive
  if (avatarMood === 'idle' && !activeAction && t >= nextIdleActionAt) {
    const pool = ['tilt', 'nod', 'regal'];
    triggerAction(pool[Math.floor(Math.random() * pool.length)], 1.2);
    nextIdleActionAt = t + 7 + Math.random() * 8;
  }

  // Compute active action offsets (shared across 3D VRM and official FGO Morgan stage)
  let actY = 0;
  let actRotZ = 0;
  let actRotX = 0;
  let actScale = 1;
  if (activeAction) {
    const p = (t - activeAction.start) / activeAction.duration;
    if (p >= 1) {
      activeAction = null;
    } else {
      const env = Math.sin(p * Math.PI);
      if (activeAction.type === 'nod') {
        actY = Math.sin(p * Math.PI * 2) * 5 * env;
        actRotX = Math.sin(p * Math.PI * 2) * 5 * env;
      } else if (activeAction.type === 'tilt') {
        actRotZ = Math.sin(p * Math.PI) * 3.8;
      } else if (activeAction.type === 'bounce') {
        actY = -Math.abs(Math.sin(p * Math.PI * 2)) * 9 * env;
        actScale = 1 + env * 0.025;
      } else if (activeAction.type === 'regal') {
        actY = -env * 8;
        actScale = 1 + env * 0.035;
      } else if (activeAction.type === 'pat') {
        actY = Math.sin(p * Math.PI) * 6;
        actRotZ = Math.sin(p * Math.PI * 3) * 3.2 * (1 - p);
      } else if (activeAction.type === 'roadless') {
        // FGO Noble Phantasm charge: float upward + dramatic aura surge + crisp lock
        actY = -Math.sin(p * Math.PI) * 18;
        actScale = 1 + Math.sin(p * Math.PI) * 0.065;
        actRotX = -Math.sin(p * Math.PI) * 5;
      } else if (activeAction.type === 'curtsy') {
        // Regal FGO queen curtsy / graceful bow
        actY = Math.sin(p * Math.PI) * 12;
        actRotX = Math.sin(p * Math.PI) * 9;
        actScale = 1 - Math.sin(p * Math.PI) * 0.025;
      } else if (activeAction.type === 'tsundere') {
        // Proud queen slight turn away + quick glance back
        actRotZ = Math.sin(p * Math.PI) * -5.2;
        actY = -Math.sin(p * Math.PI * 2) * 4 * env;
      }
    }
  }

  if (currentVrm) {
    const spine = currentVrm.humanoid?.getNormalizedBoneNode('spine');
    const chest = currentVrm.humanoid?.getNormalizedBoneNode('chest');
    const head = currentVrm.humanoid?.getNormalizedBoneNode('head');
    const lUpper = currentVrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
    const rUpper = currentVrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
    const lLower = currentVrm.humanoid?.getNormalizedBoneNode('leftLowerArm');
    const rLower = currentVrm.humanoid?.getNormalizedBoneNode('rightLowerArm');

    // Smooth 360° user spin (preserving VRM 0.x Math.PI front-facing base yaw!) + Genshin-style natural weight-shifting
    const weightShift = Math.sin(t * 0.72) * 0.014;
    currentVrm.scene.rotation.y += (vrmBaseYaw + glbSpinYaw + Math.sin(t * 0.45) * 0.035 - currentVrm.scene.rotation.y) * 0.12;
    currentVrm.scene.position.x = weightShift;
    currentVrm.scene.position.y = Math.sin(t * 1.65) * 0.014 - actY * 0.004;

    const hips = currentVrm.humanoid?.getNormalizedBoneNode('hips');
    const lShoulder = currentVrm.humanoid?.getNormalizedBoneNode('leftShoulder');
    const rShoulder = currentVrm.humanoid?.getNormalizedBoneNode('rightShoulder');
    if (hips) hips.rotation.z = Math.sin(t * 0.72) * 0.025;
    if (lShoulder) lShoulder.rotation.z = Math.sin(t * 1.65) * 0.03;
    if (rShoulder) rShoulder.rotation.z = -Math.sin(t * 1.65) * 0.03;

    const actEnv = activeAction ? Math.sin(Math.min(1, (t - activeAction.start) / activeAction.duration) * Math.PI) : 0;
    const actType = activeAction?.type || '';

    // Expressive skeletal arm poses for FGO Stage-2 Morgan (right hand gripping upright Rhongomyniad staff, left arm relaxed gracefully)!
    let targetLUZ = 1.18 + Math.sin(t * 1.4) * 0.018;
    let targetRUZ = -0.88 - Math.sin(t * 1.4) * 0.020;
    let targetLUX = -0.08;
    let targetRUX = -0.14;
    let targetRLZ = -0.28;
    let targetRLX = -0.12;
    let targetLLZ = 0.16;
    let targetLLX = -0.12;
    let activityHeadPitch = 0;
    let activityHeadYaw = 0;
    let activityBlinkForce = 0;

    if (actType === 'roadless') {
      targetRUZ = -1.15 + actEnv * 1.95;
      targetRUX = -actEnv * 0.45;
      targetRLZ = -0.15 - actEnv * 0.35;
    } else if (actType === 'curtsy') {
      targetLUZ = 1.15 - actEnv * 0.35;
      targetRUZ = -1.15 + actEnv * 0.35;
    } else if (actType === 'pat' || actType === 'bounce') {
      targetRUZ = -1.15 + actEnv * 1.45;
      targetRLZ = -0.15 + Math.sin(t * 10) * 0.25 * actEnv;
    } else if (actType === 'tsundere') {
      targetLUX = actEnv * 0.35;
      targetRUX = actEnv * 0.35;
    } else if (vrmActivity === 'tea') {
      // Continuous 7-second localized 3D tea-sipping cycle!
      const cyc = (t % 7.0) / 7.0;
      const sipPhase = cyc < 0.25 ? cyc / 0.25 : cyc < 0.55 ? 1.0 : cyc < 0.8 ? (0.8 - cyc) / 0.25 : 0.0;
      const smoothSip = sipPhase * sipPhase * (3 - 2 * sipPhase);
      targetRUZ = -0.65 + smoothSip * 0.42;
      targetRUX = -0.55 - smoothSip * 0.52;
      targetRLZ = -0.75 - smoothSip * 0.55;
      targetRLX = -0.25 - smoothSip * 0.25;
      targetLUZ = 0.95;
      targetLLZ = 0.45;
      activityHeadPitch = -smoothSip * 0.12;
      if (smoothSip > 0.78) activityBlinkForce = 0.92; // gently close eyes while sipping!
    } else if (vrmActivity === 'reading') {
      // Continuous localized 3D book reading + periodic right-hand page turn!
      const cyc = (t % 6.0) / 6.0;
      const turnPhase = cyc > 0.72 && cyc < 0.94 ? Math.sin(((cyc - 0.72) / 0.22) * Math.PI) : 0;
      targetLUZ = 0.72;
      targetLUX = -0.65;
      targetLLZ = 0.75;
      targetRUZ = -0.78 + turnPhase * 0.38;
      targetRUX = -0.58 - turnPhase * 0.25;
      targetRLZ = -0.72 - turnPhase * 0.45;
      activityHeadPitch = 0.24;
      activityHeadYaw = Math.sin(t * 1.4) * 0.16; // eyes/head scanning lines across the page
    } else if (vrmActivity === 'working') {
      // Chin-rest thinking pose
      targetRUZ = -0.45;
      targetRUX = -0.85;
      targetRLZ = -1.35;
      activityHeadYaw = Math.sin(t * 0.6) * 0.12;
    }

    if (lUpper) {
      lUpper.rotation.z += (targetLUZ - lUpper.rotation.z) * 0.14;
      lUpper.rotation.x += (targetLUX - lUpper.rotation.x) * 0.14;
    }
    if (rUpper) {
      rUpper.rotation.z += (targetRUZ - rUpper.rotation.z) * 0.14;
      rUpper.rotation.x += (targetRUX - rUpper.rotation.x) * 0.14;
    }
    if (lLower) {
      lLower.rotation.z += (targetLLZ - lLower.rotation.z) * 0.16;
      lLower.rotation.x += (targetLLX - lLower.rotation.x) * 0.16;
    }
    if (rLower) {
      rLower.rotation.z += (targetRLZ - rLower.rotation.z) * 0.16;
      rLower.rotation.x += (targetRLX - rLower.rotation.x) * 0.16;
    }

    if (spine) {
      spine.rotation.z = Math.sin(t * 0.9) * 0.025 + actRotZ * 0.015;
      spine.rotation.x = actType === 'curtsy' ? actEnv * 0.22 : actRotX * 0.01;
    }
    if (chest) chest.rotation.x = Math.sin(t * 1.7) * 0.02 + actRotX * 0.012;
    if (head) {
      const yawOffset = (actType === 'tsundere' ? -actEnv * 0.42 : 0) + activityHeadYaw;
      const targetYaw = THREE.MathUtils.clamp(cursorTarget.nx * 0.16 + yawOffset, -0.38, 0.38);
      // Keep chin subtly tucked in an aristocratic queen gaze (prevent awkward upward chin tilt when cursor is far above window!)
      const rawPitch = -cursorTarget.ny * 0.09 + actRotX * 0.02 + activityHeadPitch;
      const targetPitch = THREE.MathUtils.clamp(rawPitch + 0.04, -0.14, 0.28);
      head.rotation.y += (targetYaw - head.rotation.y) * 0.12;
      head.rotation.x += (targetPitch - head.rotation.x) * 0.12;
      head.rotation.z += (actRotZ * 0.03 - head.rotation.z) * 0.12;
    }

    const expr = currentVrm.expressionManager;
    if (expr) {
      expr.setValue('blink', Math.max(blinkVal, activityBlinkForce));
      // Multi-vowel 58-blendshape anime syllable articulation (aa / oh / ih / ee / ou)
      const vWave = Math.sin(t * 11.5);
      const vWave2 = Math.cos(t * 8.3);
      expr.setValue('aa', mouthOpenLevel * (0.68 + 0.32 * Math.max(0, vWave)));
      expr.setValue('oh', mouthOpenLevel * 0.42 * Math.max(0, -vWave));
      expr.setValue('ih', mouthOpenLevel * 0.38 * Math.max(0, vWave2));
      expr.setValue('ee', mouthOpenLevel * 0.28 * Math.max(0, -vWave2));
      expr.setValue('ou', mouthOpenLevel * 0.24);
      expr.setValue('happy', (currentEmotion === 'smile' || currentEmotion === 'smirk') ? 0.65 : (avatarMood === 'speaking' ? 0.18 : 0.05));
      expr.setValue('angry', (currentEmotion === 'annoyed' || currentEmotion === 'stern') ? 0.52 : 0);
      expr.setValue('relaxed', currentEmotion === 'thinking' ? 0.65 : 0);
      expr.setValue('surprised', currentEmotion === 'blush' ? 0.4 : 0);
    }
    const lEye = currentVrm.humanoid?.getNormalizedBoneNode('leftEye');
    const rEye = currentVrm.humanoid?.getNormalizedBoneNode('rightEye');
    if (lEye && rEye) {
      const eyeYaw = THREE.MathUtils.clamp(cursorTarget.nx * 0.08, -0.11, 0.11);
      const eyePitch = THREE.MathUtils.clamp(-cursorTarget.ny * 0.06, -0.08, 0.08);
      lEye.rotation.y = eyeYaw;
      rEye.rotation.y = eyeYaw;
      lEye.rotation.x = eyePitch;
      rEye.rotation.x = eyePitch;
    }
    // Natural SpringBone breeze for 3D VRM hair & skirt inertia
    if (currentVrm.springBoneManager?.joints) {
      const breezeX = Math.sin(t * 1.1) * 0.14;
      const breezeZ = Math.cos(t * 0.85) * 0.08;
      for (const joint of currentVrm.springBoneManager.joints) {
        if (joint.settings?.gravityDir) {
          joint.settings.gravityDir.set(breezeX, -1, breezeZ).normalize();
        }
      }
    }
    currentVrm.update(dt);
  } else if (currentGlb) {
    if (currentMixer) currentMixer.update(dt);
    // Keep base body steady & grounded (no continuous root swaying that looks like floating/rippling!)
    currentGlb.position.x = 0;
    currentGlb.position.y = glbBaseY - actY * 0.003;
    const bodyYaw = glbSpinYaw + (glbRig ? cursorTarget.nx * 0.04 : cursorTarget.nx * 0.22);
    currentGlb.rotation.y += (bodyYaw - currentGlb.rotation.y) * 0.1;
    currentGlb.rotation.x += ((glbRig ? 0 : -cursorTarget.ny * 0.12) - currentGlb.rotation.x) * 0.1;
    currentGlb.rotation.z = glbRig ? 0 : actRotZ * 0.015;

    if (glbRig) {
      const b = glbRig.bones;
      const actEnv = activeAction ? Math.sin(Math.min(1, (t - activeAction.start) / activeAction.duration) * Math.PI) : 0;
      const actType = activeAction?.type || '';
      const speakWave = avatarMood === 'speaking' ? Math.sin(t * 7.5) * mouthOpenLevel * 0.07 : 0;

      // Relax 35-deg A-pose arms naturally down toward sides; keep idle micro-motion subtle & solid
      let lUA = { x: 0.04, y: 0, z: -0.26 - Math.sin(t * 1.2) * 0.008 };
      let rUA = { x: 0.04, y: 0, z: 0.26 + Math.sin(t * 1.2) * 0.008 };
      let lLA = { x: -0.10, y: 0, z: -0.06 };
      let rLA = { x: -0.10, y: 0, z: 0.06 };
      let headRx = THREE.MathUtils.clamp(-cursorTarget.ny * 0.16 + actRotX * 0.02 + speakWave * 0.5, -0.26, 0.26);
      let headRy = THREE.MathUtils.clamp(cursorTarget.nx * 0.24, -0.40, 0.40);
      let headRz = actRotZ * 0.022;
      let spineRx = Math.sin(t * 1.4) * 0.007;
      let spineRz = 0;

      if (actType === 'roadless') {
        // Raise arm forward-upward for Noble Phantasm summon!
        rUA = { x: -1.15 * actEnv, y: 0, z: 0.26 - 0.55 * actEnv };
        rLA = { x: -0.35 * actEnv, y: 0, z: 0 };
        lUA = { x: -0.35 * actEnv, y: 0, z: -0.15 };
        headRx -= 0.12 * actEnv;
      } else if (actType === 'curtsy') {
        spineRx += 0.22 * actEnv;
        lUA.z = -0.10;
        rUA.z = 0.10;
        headRx += 0.14 * actEnv;
      } else if (actType === 'pat' || actType === 'bounce') {
        // Graceful queen wave
        rUA = { x: -0.85 * actEnv, y: 0, z: 0.26 - 0.45 * actEnv };
        rLA = { x: -0.65 * actEnv, y: 0, z: Math.sin(t * 9) * 0.22 * actEnv };
      } else if (actType === 'tsundere') {
        headRy -= 0.36 * actEnv;
        headRz -= 0.08 * actEnv;
        rUA.x = -0.32 * actEnv;
        lUA.x = -0.32 * actEnv;
      } else if (vrmActivity === 'tea') {
        // Continuous 7s localized 3D tea-sipping cycle!
        const cyc = (t % 7.0) / 7.0;
        const sip = cyc < 0.25 ? cyc / 0.25 : cyc < 0.55 ? 1.0 : cyc < 0.8 ? (0.8 - cyc) / 0.25 : 0.0;
        const sm = sip * sip * (3 - 2 * sip);
        rUA = { x: -0.48 - sm * 0.42, y: 0, z: 0.30 + sm * 0.14 };
        rLA = { x: -0.55 - sm * 0.48, y: 0, z: 0.18 + sm * 0.15 };
        lUA = { x: -0.25, y: 0, z: -0.30 };
        lLA = { x: -0.45, y: 0, z: -0.15 };
        headRx += 0.08 - sm * 0.14;
      } else if (vrmActivity === 'reading') {
        // Continuous localized 3D book reading + periodic right-hand page turn!
        const cyc = (t % 6.0) / 6.0;
        const turn = cyc > 0.72 && cyc < 0.94 ? Math.sin(((cyc - 0.72) / 0.22) * Math.PI) : 0;
        lUA = { x: -0.52, y: 0, z: -0.32 };
        lLA = { x: -0.62, y: 0, z: -0.18 };
        rUA = { x: -0.45 - turn * 0.28, y: 0, z: 0.30 + turn * 0.10 };
        rLA = { x: -0.52 - turn * 0.35, y: 0, z: 0.15 - turn * 0.22 };
        headRx += 0.20;
        headRy += Math.sin(t * 1.35) * 0.14;
      } else if (vrmActivity === 'working') {
        // Thoughtful chin-rest pose
        rUA = { x: -0.68, y: 0, z: 0.36 };
        rLA = { x: -0.95, y: 0, z: 0.24 };
        headRz += 0.08;
        headRy += Math.sin(t * 0.55) * 0.10;
      } else if (avatarMood === 'speaking') {
        // Subtle expressive hand gesture while speaking
        rUA.x = -0.18 - mouthOpenLevel * 0.16;
        rLA.x = -0.28 - mouthOpenLevel * 0.20;
      }

      setGlbBoneModelEuler(b.hips, 0, 0, 0);
      setGlbBoneModelEuler(b.spine, spineRx, 0, spineRz);
      setGlbBoneModelEuler(b.chest, Math.sin(t * 1.65) * 0.022 + speakWave * 0.25, 0, 0);
      setGlbBoneModelEuler(b.neck, headRx * 0.35, headRy * 0.35, 0);
      setGlbBoneModelEuler(b.head, headRx * 0.65, headRy * 0.65, headRz);
      setGlbBoneModelEuler(b.leftUpperArm, lUA.x, lUA.y, lUA.z);
      setGlbBoneModelEuler(b.leftLowerArm, lLA.x, lLA.y, lLA.z);
      setGlbBoneModelEuler(b.rightUpperArm, rUA.x, rUA.y, rUA.z);
      setGlbBoneModelEuler(b.rightLowerArm, rLA.x, rLA.y, rLA.z);
    } else {
      const speakPulse = (1 + mouthOpenLevel * 0.032) * actScale;
      currentGlb.scale.set(speakPulse, (1 + Math.sin(t * 1.65) * 0.008 + mouthOpenLevel * 0.035) * actScale, speakPulse);
    }
  } else if (builtinRig) {
    const { group, headGroup, leftEye, rightEye, mouth, halo, eyeMat, haloMat, gemMat, sideLockL, sideLockR } = builtinRig;
    group.position.y = 1.12 + Math.sin(t * 1.7) * 0.028;
    group.rotation.z = Math.sin(t * 0.85) * 0.022;

    const targetYaw = THREE.MathUtils.clamp(cursorTarget.nx * 0.32, -0.42, 0.42);
    const targetPitch = THREE.MathUtils.clamp(-cursorTarget.ny * 0.2, -0.26, 0.26);
    headGroup.rotation.y += (targetYaw - headGroup.rotation.y) * 0.11;
    headGroup.rotation.x += (targetPitch - headGroup.rotation.x) * 0.11;

    const eyeScaleY = Math.max(0.08, 1 - blinkVal * 0.92);
    leftEye.scale.y = eyeScaleY;
    rightEye.scale.y = eyeScaleY;

    // Gentle hair sway
    if (sideLockL && sideLockR) {
      sideLockL.rotation.z = Math.PI - 0.12 + Math.sin(t * 1.6) * 0.035;
      sideLockR.rotation.z = Math.PI + 0.12 - Math.sin(t * 1.6) * 0.035;
    }

    // Real-time lip-sync mouth opening
    mouth.scale.x = 1.1 + mouthOpenLevel * 0.55;
    mouth.scale.y = 0.32 + mouthOpenLevel * 1.25;

    // Orbiting Rhongomyniad magic halo
    halo.rotation.z = t * (avatarMood === 'thinking' ? 1.8 : 0.35);

    const targetColor = new THREE.Color(getMoodColor(avatarMood));
    haloMat.emissive.lerp(targetColor, 0.08);
    if (gemMat) gemMat.emissive.lerp(targetColor, 0.08);
    eyeMat.emissiveIntensity = 0.65 + mouthOpenLevel * 0.5;
  } else if (liveMeshRig) {
    // 1. Update dynamic Morgan canvas texture (blinking, lip-sync, 13 expressions OR tea-sipping / page-turning + particles)
    let texDirty = false;
    if (activeDailyKey && dailyImgCache[activeDailyKey]) {
      const { base, alt } = dailyImgCache[activeDailyKey];
      const sc = DAILY_SCENES[activeDailyKey];
      morganCtx.clearRect(0, 0, morganCanvas.width, morganCanvas.height);
      morganCtx.globalAlpha = 1;
      morganCtx.drawImage(base, 0, 0);
      if (alt) {
        const period = activeDailyKey === 'daily:tea' ? 6.5 : 5.5;
        const cyc = (t % period) / period;
        let mix = 0;
        if (cyc > 0.35 && cyc <= 0.48) mix = (cyc - 0.35) / 0.13;
        else if (cyc > 0.48 && cyc <= 0.78) mix = 1;
        else if (cyc > 0.78 && cyc <= 0.91) mix = 1 - (cyc - 0.78) / 0.13;
        const smoothMix = mix * mix * (3 - 2 * mix);
        if (smoothMix > 0.01) {
          morganCtx.globalAlpha = smoothMix;
          morganCtx.drawImage(alt, 0, 0);
          morganCtx.globalAlpha = 1;
        }
      }
      if (sc.particle === 'steam') {
        const cx = morganCanvas.width * 0.34;
        const cy = morganCanvas.height * 0.33;
        for (let i = 0; i < 4; i++) {
          const p = ((t * 0.38 + i * 0.25) % 1);
          const x = cx + Math.sin(t * 1.8 + i * 2.1) * 14 + i * 6;
          const y = cy - p * 95;
          const a = Math.sin(p * Math.PI) * 0.38;
          morganCtx.beginPath();
          morganCtx.arc(x, y, 10 + p * 18, 0, Math.PI * 2);
          morganCtx.fillStyle = `rgba(240, 248, 255, ${a.toFixed(3)})`;
          morganCtx.fill();
        }
      } else if (sc.particle === 'magic') {
        const cx = morganCanvas.width * 0.32;
        const cy = morganCanvas.height * 0.56;
        for (let i = 0; i < 6; i++) {
          const p = ((t * 0.42 + i * 0.17) % 1);
          const x = cx + Math.sin(t * 2.2 + i * 1.9) * 58;
          const y = cy - p * 140;
          const a = Math.sin(p * Math.PI) * 0.72;
          morganCtx.beginPath();
          morganCtx.arc(x, y, 3.2 + (1 - p) * 2.5, 0, Math.PI * 2);
          morganCtx.fillStyle = `rgba(110, 220, 255, ${a.toFixed(3)})`;
          morganCtx.fill();
        }
      }
      texDirty = true;
    } else if (activeMorganOutfit) {
      let faceIdx = EMOTION_TO_FACE[currentEmotion] ?? 1;
      if (avatarMood === 'thinking') faceIdx = 3;
      else if (avatarMood === 'listening') faceIdx = 1;
      else if (avatarMood === 'speaking') {
        if (mouthOpenLevel > 0.52) faceIdx = currentEmotion === 'annoyed' ? 6 : 4;
        else if (mouthOpenLevel > 0.16) faceIdx = currentEmotion === 'smirk' ? 5 : 4;
      }
      if (blinkVal > 0.65 && mouthOpenLevel < 0.25) faceIdx = 3;
      const prevKey = lastDrawnFaceKey;
      drawMorganFrame(faceIdx);
      if (lastDrawnFaceKey !== prevKey) texDirty = true;
    }
    if (texDirty) liveMeshRig.tex.needsUpdate = true;

    // 2. Deform 5,184 vertices independently (Live2D-style localized bones: planted hips, breathing chest, cursor-tracking head, wind-rippling hair, articulating lance arm!)
    const { geom, basePos, weights, pivots, mesh } = liveMeshRig;
    const pos = geom.attributes.position;
    const count = pos.count;

    const breath = Math.sin(t * 1.85);
    const headTiltZ = THREE.MathUtils.clamp(-cursorTarget.nx * 0.055, -0.075, 0.075) + actRotZ * 0.012 + Math.sin(t * 0.65) * 0.015;
    const headShiftX = THREE.MathUtils.clamp(cursorTarget.nx * 0.022, -0.032, 0.032);
    const headShiftY = THREE.MathUtils.clamp(cursorTarget.ny * 0.016, -0.024, 0.024) - actRotX * 0.0025;
    const cosH = Math.cos(headTiltZ);
    const sinH = Math.sin(headTiltZ);

    const actEnv = activeAction ? Math.sin(Math.min(1, (t - activeAction.start) / activeAction.duration) * Math.PI) : 0;
    const actType = activeAction?.type || '';
    // Lance arm pivots independently around right shoulder!
    const lanceAngle = Math.sin(t * 1.15) * 0.024 + (actType === 'roadless' ? -actEnv * 0.16 : actType === 'regal' ? -actEnv * 0.07 : 0);
    const cosL = Math.cos(lanceAngle);
    const sinL = Math.sin(lanceAngle);

    for (let i = 0; i < count; i++) {
      let x = basePos[i * 3];
      let y = basePos[i * 3 + 1];
      let z = basePos[i * 3 + 2];

      const wHead = weights.head[i];
      const wChest = weights.chest[i];
      const wHair = weights.hair[i];
      const wLance = weights.lance[i];
      const wLeft = weights.leftArm[i];
      const wAnchor = weights.anchor[i];
      const free = 1 - wAnchor;

      // (a) Localized chest breathing expansion (hips stay completely planted!)
      if (wChest > 0.005) {
        const dxC = x - pivots.chestPivotX;
        const dyC = y - pivots.chestPivotY;
        const exp = (breath * 0.018 + mouthOpenLevel * 0.022) * wChest;
        x += dxC * exp * 0.7;
        y += (dyC * exp + breath * 0.011 * wChest) * free;
        z += exp * 0.45;
      }

      // (b) Localized independent head tilt + parallax cursor tracking around neck joint
      if (wHead > 0.005) {
        const dxN = x - pivots.neckPivotX;
        const dyN = y - pivots.neckPivotY;
        const rx = dxN * cosH - dyN * sinH - dxN;
        const ry = dxN * sinH + dyN * cosH - dyN;
        x += (rx + headShiftX) * wHead;
        y += (ry + headShiftY + breath * 0.006) * wHead;
        z += Math.abs(headShiftX) * 0.4 * wHead;
      }

      // (c) Removed multi-wave sine ripple on 2D mesh so 2D sprites stay crystal-sharp without water distortion!
      if (wHair > 0.005) {
        x += Math.sin(t * 1.2) * 0.004 * wHair * free;
      }

      // (d) Independent right-arm & Rhongomyniad staff articulation around right shoulder
      if (wLance > 0.005) {
        const dxS = x - pivots.rShoulderX;
        const dyS = y - pivots.rShoulderY;
        const rx = dxS * cosL - dyS * sinL - dxS;
        const ry = dxS * sinL + dyS * cosL - dyS;
        x += rx * wLance * free;
        y += ry * wLance * free;
      }

      // (e) Subtle left hand sway
      if (wLeft > 0.01) {
        y += Math.sin(t * 1.5 + 1.1) * 0.009 * wLeft * free;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;

    // Gentle 2.5D stereo camera-facing rotation (creates real depth parallax with our Z-relief!)
    const targetRotY = THREE.MathUtils.clamp(cursorTarget.nx * 0.14, -0.18, 0.18);
    const targetRotX = THREE.MathUtils.clamp(-cursorTarget.ny * 0.07, -0.1, 0.1);
    mesh.rotation.y += (targetRotY - mesh.rotation.y) * 0.1;
    mesh.rotation.x += (targetRotX - mesh.rotation.x) * 0.1;
    mesh.position.y = 1.16 - actY * 0.004;
  } else if (!imageStage.classList.contains('hidden')) {
    // Official FGO Morgan Multi-Expression Canvas OR Localized Daily Animation Canvas (Tea Sipping / Page Turning + Particles)
    if (activeDailyKey && dailyImgCache[activeDailyKey]) {
      const { base, alt } = dailyImgCache[activeDailyKey];
      const sc = DAILY_SCENES[activeDailyKey];
      morganCtx.clearRect(0, 0, morganCanvas.width, morganCanvas.height);
      morganCtx.globalAlpha = 1;
      morganCtx.drawImage(base, 0, 0);
      if (alt) {
        // Smooth periodic localized motion cycle (sipping tea / turning book page)
        const period = activeDailyKey === 'daily:tea' ? 6.5 : 5.5;
        const cyc = (t % period) / period;
        let mix = 0;
        if (cyc > 0.35 && cyc <= 0.48) mix = (cyc - 0.35) / 0.13;
        else if (cyc > 0.48 && cyc <= 0.78) mix = 1;
        else if (cyc > 0.78 && cyc <= 0.91) mix = 1 - (cyc - 0.78) / 0.13;
        const smoothMix = mix * mix * (3 - 2 * mix);
        if (smoothMix > 0.01) {
          morganCtx.globalAlpha = smoothMix;
          morganCtx.drawImage(alt, 0, 0);
          morganCtx.globalAlpha = 1;
        }
      }
      // Live localized steam wisps (tea/coffee) or cyan magical runes (reading/working)
      if (sc.particle === 'steam') {
        const cx = morganCanvas.width * 0.34;
        const cy = morganCanvas.height * 0.33;
        for (let i = 0; i < 4; i++) {
          const p = ((t * 0.38 + i * 0.25) % 1);
          const x = cx + Math.sin(t * 1.8 + i * 2.1) * 14 + i * 6;
          const y = cy - p * 95;
          const a = Math.sin(p * Math.PI) * 0.38;
          morganCtx.beginPath();
          morganCtx.arc(x, y, 10 + p * 18, 0, Math.PI * 2);
          morganCtx.fillStyle = `rgba(240, 248, 255, ${a.toFixed(3)})`;
          morganCtx.fill();
        }
      } else if (sc.particle === 'magic') {
        const cx = morganCanvas.width * 0.32;
        const cy = morganCanvas.height * 0.56;
        for (let i = 0; i < 6; i++) {
          const p = ((t * 0.42 + i * 0.17) % 1);
          const x = cx + Math.sin(t * 2.2 + i * 1.9) * 58;
          const y = cy - p * 140;
          const a = Math.sin(p * Math.PI) * 0.72;
          morganCtx.beginPath();
          morganCtx.arc(x, y, 3.2 + (1 - p) * 2.5, 0, Math.PI * 2);
          morganCtx.fillStyle = `rgba(110, 220, 255, ${a.toFixed(3)})`;
          morganCtx.fill();
        }
      }
    } else if (activeMorganOutfit) {
      let faceIdx = EMOTION_TO_FACE[currentEmotion] ?? 1;
      if (avatarMood === 'thinking') {
        faceIdx = 3; // eyes closed, pensive
      } else if (avatarMood === 'listening') {
        faceIdx = 1; // attentive soft gaze
      } else if (avatarMood === 'speaking') {
        if (mouthOpenLevel > 0.52) faceIdx = currentEmotion === 'annoyed' ? 6 : 4;
        else if (mouthOpenLevel > 0.16) faceIdx = currentEmotion === 'smirk' ? 5 : 4;
        else faceIdx = EMOTION_TO_FACE[currentEmotion] ?? 1;
      }
      // Natural blinking overlay when not shouting/speaking wide
      if (blinkVal > 0.65 && mouthOpenLevel < 0.25) {
        faceIdx = 3;
      }
      drawMorganFrame(faceIdx);
    }

    // Steady crisp Retina canvas (no whole-board swaying or water ripple; only gentle action feedback when clicked!)
    const targetEl = (activeMorganOutfit || activeDailyKey) ? morganCanvas : avatarImage;
    if (Math.abs(actY) > 0.05 || Math.abs(actRotZ) > 0.05) {
      targetEl.style.transform = `translateY(${actY.toFixed(2)}px) rotate(${actRotZ.toFixed(2)}deg) scale(${actScale.toFixed(4)})`;
    } else {
      targetEl.style.transform = 'none';
    }

    if (imageAura) {
      const auraScale = 1 + mouthOpenLevel * 0.35 + Math.sin(t * 2) * 0.05;
      imageAura.style.transform = `scale(${auraScale.toFixed(3)})`;
      if (avatarMood === 'listening') {
        imageAura.style.background = 'radial-gradient(circle, rgba(255, 107, 136, 0.58), rgba(255, 120, 160, 0.18) 55%, transparent 75%)';
      } else if (avatarMood === 'thinking') {
        imageAura.style.background = 'radial-gradient(circle, rgba(255, 200, 90, 0.52), rgba(160, 120, 255, 0.2) 55%, transparent 75%)';
      } else if (avatarMood === 'speaking') {
        imageAura.style.background = `radial-gradient(circle, rgba(110, 225, 255, ${(0.45 + mouthOpenLevel * 0.45).toFixed(2)}), rgba(130, 150, 255, 0.25) 55%, transparent 75%)`;
      } else {
        imageAura.style.background = 'radial-gradient(circle, rgba(125, 195, 255, 0.42), rgba(140, 120, 255, 0.14) 55%, transparent 75%)';
      }
    }
  }

  if (currentVrm || currentGlb || builtinRig || liveMeshRig) {
    renderer.render(scene, camera);
  }
}
animate();

// --- Smart Click-Through (only capture mouse over avatar or interactive UI) ---
let isDraggingWindow = false;
let dragLastScreen = { x: 0, y: 0 };
let dragStartScreen = { x: 0, y: 0 };
let dragMovedDist = 0;

// Idle auto daily-life mode (switches to reading / tea / coffee / working after 2 min idle)
let lastInteractionAt = Date.now();
let autoDailyActive = false;
const DAILY_KEYS = ['daily:reading', 'daily:tea', 'daily:coffee', 'daily:working'];

function markUserInteraction() {
  lastInteractionAt = Date.now();
  if (autoDailyActive && config.avatarType === 'builtin' && !DAILY_SCENES[config.morganOutfit]) {
    autoDailyActive = false;
    showBuiltinAvatar(config.morganOutfit || 'stage2');
  }
}

setInterval(() => {
  if (config.avatarType !== 'builtin') return;
  if (avatarMood !== 'idle' || isRecording || liveCallActive || !settingsModal.classList.contains('hidden')) return;
  if (DAILY_SCENES[config.morganOutfit]) return; // user manually chose a daily scene
  if (Date.now() - lastInteractionAt > 120000 && !autoDailyActive) {
    autoDailyActive = true;
    const pick = DAILY_KEYS[Math.floor(Math.random() * DAILY_KEYS.length)];
    showBuiltinAvatar(pick);
  }
}, 15000);

function updateMousePassthrough() {
  // Click-through hit-testing is now handled synchronously in main.js; only lock capture when modal/dragging
  const lock = isDraggingWindow || !settingsModal.classList.contains('hidden');
  window.aetherAPI.setIgnoreMouse(!lock);
}

window.addEventListener('mousemove', (e) => {
  if (isSpinningGlb) {
    const dx = e.screenX - dragLastScreen.x;
    dragLastScreen = { x: e.screenX, y: e.screenY };
    glbSpinYaw += dx * 0.015;
    return;
  }
  if (isDraggingWindow) {
    const dx = e.screenX - dragLastScreen.x;
    const dy = e.screenY - dragLastScreen.y;
    dragLastScreen = { x: e.screenX, y: e.screenY };
    dragMovedDist += Math.abs(dx) + Math.abs(dy);
    if (dx !== 0 || dy !== 0) window.aetherAPI.moveWindowBy(dx, dy);
    return;
  }
  updateMousePassthrough(e);
});

btnDrag.addEventListener('mousedown', (e) => {
  isDraggingWindow = true;
  dragLastScreen = { x: e.screenX, y: e.screenY };
  window.aetherAPI.setIgnoreMouse(false);
});

window.addEventListener('mousedown', (e) => {
  if (!settingsModal.classList.contains('hidden')) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (el && el.closest('.interactive')) return;
  if ((currentGlb || currentVrm) && (e.button === 2 || e.shiftKey)) {
    isSpinningGlb = true;
    dragLastScreen = { x: e.screenX, y: e.screenY };
    window.aetherAPI.setIgnoreMouse(false);
    return;
  }
  if (e.button !== 0) return;
  isDraggingWindow = true;
  dragMovedDist = 0;
  dragStartScreen = { x: e.screenX, y: e.screenY };
  dragLastScreen = { x: e.screenX, y: e.screenY };
  window.aetherAPI.setIgnoreMouse(false);
});

window.addEventListener('contextmenu', (e) => {
  if (currentGlb || currentVrm) e.preventDefault();
});

window.addEventListener('dblclick', () => {
  if (currentGlb || currentVrm) glbSpinYaw = 0;
});

window.addEventListener('mouseup', () => {
  const wasTapOnAvatar = isDraggingWindow && dragMovedDist < 5;
  isDraggingWindow = false;
  isSpinningGlb = false;
  updateMousePassthrough();
  if (wasTapOnAvatar && avatarMood === 'idle') {
    markUserInteraction();
    const pick = PAT_REACTIONS[Math.floor(Math.random() * PAT_REACTIONS.length)];
    setEmotion(pick.emotion, 6500);
    triggerAction(pick.action, 1.0);
    showBubble(pick.line);
    if (config.ttsEnabled !== false) {
      if (pick.audioUrl) {
        playAudioUrl(pick.audioUrl);
      } else {
        speakText(pick.line);
      }
    }
  }
});

// Cmd + Wheel (or trackpad pinch-to-zoom) on avatar resizes window + avatar cleanly
window.addEventListener('wheel', (e) => {
  if (!settingsModal.classList.contains('hidden')) return;
  if (!e.metaKey && !e.ctrlKey) return;
  e.preventDefault();
  const cur = Number(config.avatarScale || 1.0);
  const delta = e.deltaY < 0 ? 0.06 : -0.06;
  const next = Math.max(0.35, Math.min(2.0, Number((cur + delta).toFixed(2))));
  config.avatarScale = next;
  cfgAvatarScale.value = String(next);
  scaleVal.textContent = next.toFixed(2);
  window.aetherAPI.setWindowScale(next);
  applyAvatarScale();
}, { passive: false });

// Drag & Drop .vrm / image directly onto desktop avatar
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dropOverlay.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const filePath = window.aetherAPI.getDroppedFilePath(file);
  if (!filePath) return;
  const lower = filePath.toLowerCase();
  const avatarType = lower.endsWith('.vrm') ? 'vrm' : lower.endsWith('.fbx') ? 'fbx' : (lower.endsWith('.glb') || lower.endsWith('.gltf')) ? 'glb' : 'image';
  config = await window.aetherAPI.setConfig({ avatarType, avatarPath: filePath });
  await applyConfiguredAvatar();
  showBubble(`已切换新形象：${file.name}`);
});

// --- Speech Bubble & Audio Playback ---
function updateModeBadge() {}

function showBubble(text, isError = false) {
  bubbleText.textContent = text;
  bubbleText.style.color = isError ? '#ff9eb1' : '#eef3ff';
  bubble.classList.remove('hidden');
  bubbleText.scrollTop = bubbleText.scrollHeight;
}

let speechSessionId = 0;
let activeStreamId = '';
let streamingTtsQueue = [];
let streamingTtsRunning = false;
let streamingUnspokenBuf = '';
let streamingEmotionSet = false;

function clearLivePcmQueue() {
  for (const node of liveScheduledNodes) {
    try { node.stop(); } catch {}
    try { node.disconnect(); } catch {}
  }
  liveScheduledNodes = [];
  livePcmPlayingCount = 0;
  nextLivePlayTime = 0;
}

function stopAudio(cancelActiveLlmStream = false) {
  speechSessionId++;
  streamingTtsQueue = [];
  streamingUnspokenBuf = '';
  if (cancelActiveLlmStream && activeStreamId) {
    window.aetherAPI.cancelChatStream(activeStreamId);
    activeStreamId = '';
  }
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  clearLivePcmQueue();
  avatarMood = liveCallActive ? 'listening' : 'idle';
  btnStopAudio.classList.add('hidden');
}

function playAudioUrl(url, revokeOnEnd = false, playbackRate = 1.0) {
  return new Promise((resolve) => {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    const audio = new Audio(url);
    audio.preservesPitch = true;
    audio.playbackRate = playbackRate;
    currentAudio = audio;

    try {
      if (!audioCtx) audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const src = audioCtx.createMediaElementSource(audio);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
    } catch (err) {
      console.warn('[audio] analyser setup skipped:', err.message);
    }

    avatarMood = 'speaking';
    btnStopAudio.classList.remove('hidden');
    const finish = () => {
      if (revokeOnEnd) URL.revokeObjectURL(url);
      if (currentAudio === audio) {
        avatarMood = liveCallActive ? 'listening' : 'idle';
        btnStopAudio.classList.add('hidden');
        currentAudio = null;
      }
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.play().catch(finish);
  });
}

async function playBase64Audio(base64, mimeType = 'audio/mpeg', playbackRate = 1.0) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  await playAudioUrl(url, true, playbackRate);
}

function splitIntoSpeechChunks(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const parts = raw.match(/[^。！？!?\n]+[。！？!?\n]?/g) || [raw];
  const chunks = [];
  let buf = '';
  for (const p of parts) {
    const s = p.trim();
    if (!s) continue;
    if ((buf + s).length <= 42) {
      buf += (buf ? ' ' : '') + s;
    } else {
      if (buf) chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.slice(0, 8);
}

function getPlaybackRateForEngine(engine) {
  const userSpeed = Math.max(0.75, Math.min(1.5, Number(config.ttsSpeed) || 1.0));
  if (engine === 'qwen3-tts-morgan') return 1.12;
  if (engine === 'edge-tts') return 1.0;
  return userSpeed;
}

async function speakText(text) {
  stopAudio();
  if (config.ttsEnabled === false) return;
  const mySession = speechSessionId;
  const chunks = splitIntoSpeechChunks(text);
  if (!chunks.length) return;

  // Streaming sentence-by-sentence prefetch pipeline: plays chunk i while synthesizing chunk i+1!
  let nextPromise = window.aetherAPI.synthesizeTTS(chunks[0]);
  for (let i = 0; i < chunks.length; i++) {
    const res = await nextPromise;
    if (mySession !== speechSessionId) return; // Instant Barge-in cancellation!
    if (i + 1 < chunks.length) {
      nextPromise = window.aetherAPI.synthesizeTTS(chunks[i + 1]);
    }
    if (res?.ok && res.base64) {
      await playBase64Audio(res.base64, res.mimeType || 'audio/mpeg', getPlaybackRateForEngine(res.engine));
      if (mySession !== speechSessionId) return;
    }
  }
}

async function drainStreamingTtsQueue(mySession) {
  if (streamingTtsRunning) return;
  streamingTtsRunning = true;
  try {
    let prefetched = null; // { text, promise }
    while (streamingTtsQueue.length > 0 && mySession === speechSessionId) {
      const currentClause = streamingTtsQueue.shift();
      const curPromise = (prefetched && prefetched.text === currentClause)
        ? prefetched.promise
        : window.aetherAPI.synthesizeTTS(currentClause);
      prefetched = null;

      if (streamingTtsQueue.length > 0) {
        const nextClause = streamingTtsQueue[0];
        prefetched = { text: nextClause, promise: window.aetherAPI.synthesizeTTS(nextClause) };
      }

      const res = await curPromise;
      if (mySession !== speechSessionId) return;
      if (!prefetched && streamingTtsQueue.length > 0) {
        const nextClause = streamingTtsQueue[0];
        prefetched = { text: nextClause, promise: window.aetherAPI.synthesizeTTS(nextClause) };
      }
      if (res?.ok && res.base64) {
        await playBase64Audio(res.base64, res.mimeType || 'audio/mpeg', getPlaybackRateForEngine(res.engine));
      }
    }
  } finally {
    streamingTtsRunning = false;
    if (streamingTtsQueue.length > 0 && mySession === speechSessionId) {
      drainStreamingTtsQueue(mySession);
    }
  }
}

function enqueueStreamingSpeechDelta(delta, flushAll = false, mySession = speechSessionId) {
  if (config.ttsEnabled === false) return;
  if (delta) streamingUnspokenBuf += delta;

  while (streamingUnspokenBuf.length > 0) {
    // Emit immediately on hard sentence end (。！？.!?\n), or on clause pause (，,；;：:) once >= 18 chars
    const hardMatch = streamingUnspokenBuf.match(/^[\s\S]*?[。！？.!?\n]+/);
    let cutLen = 0;
    if (hardMatch) {
      cutLen = hardMatch[0].length;
    } else if (streamingUnspokenBuf.length >= 18) {
      const softMatch = streamingUnspokenBuf.match(/^[\s\S]{14,}?[，,；;：:—]+/);
      if (softMatch) cutLen = softMatch[0].length;
    }
    if (!cutLen) break;
    const clause = streamingUnspokenBuf.slice(0, cutLen).trim();
    streamingUnspokenBuf = streamingUnspokenBuf.slice(cutLen);
    if (clause) {
      streamingTtsQueue.push(clause);
      drainStreamingTtsQueue(mySession);
    }
  }

  if (flushAll && streamingUnspokenBuf.trim()) {
    const tail = streamingUnspokenBuf.trim();
    streamingUnspokenBuf = '';
    streamingTtsQueue.push(tail);
    drainStreamingTtsQueue(mySession);
  }
}

// --- Real-Time Streaming Chat Flow (Token-by-Token Bubble + Clause-by-Clause Streaming Voice!) ---
window.aetherAPI.onChatUserTranscript(({ streamId, text }) => {
  if (streamId !== activeStreamId) return;
  showBubble(`🎙️「${text}」\n思考中…`);
});

window.aetherAPI.onChatStreamDelta(({ streamId, delta, fullText }) => {
  if (streamId !== activeStreamId) return;
  const cleanFull = String(fullText || '').trim();
  if (cleanFull) {
    showBubble(cleanFull);
    if (!streamingEmotionSet && cleanFull.length >= 8) {
      streamingEmotionSet = true;
      inferEmotionFromReply(cleanFull);
    }
  }
  if (delta) {
    enqueueStreamingSpeechDelta(delta, false, speechSessionId);
  }
});

window.aetherAPI.onChatStreamDone(({ streamId, ok, text, error }) => {
  if (streamId !== activeStreamId) return;
  activeStreamId = '';
  if (!liveCallActive) dock.classList.remove('active');
  if (!ok) {
    avatarMood = liveCallActive ? 'listening' : 'idle';
    showBubble(error || '请求失败', true);
    return;
  }
  if (!streamingEmotionSet) {
    inferEmotionFromReply(text);
  }
  showBubble(text);
  enqueueStreamingSpeechDelta('', true, speechSessionId);
  if (config.ttsEnabled === false) {
    avatarMood = liveCallActive ? 'listening' : 'idle';
  }
});

async function submitTurn({ text = '', audioBase64 = '', audioMimeType = '' }) {
  if (!text && !audioBase64) return;
  markUserInteraction();

  // If currently connected to native Gemini 4 Live WebSocket and user typed text, inject directly into Live session!
  if (liveCallActive && liveEngineMode === 'gemini-live' && geminiLiveConnected && text && !audioBase64) {
    stopAudio(false);
    window.aetherAPI.sendGeminiLiveText(text);
    showBubble(`「${text}」…`);
    return;
  }

  stopAudio(true);
  const streamId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  activeStreamId = streamId;
  streamingEmotionSet = false;
  streamingUnspokenBuf = '';
  avatarMood = 'thinking';
  dock.classList.add('active');
  showBubble(text ? `思考中…（「${text.slice(0, 28)}」）` : '正在识别并思考…');

  await window.aetherAPI.startChatStream({ streamId, text, audioBase64, audioMimeType });
}

async function handleSendText() {
  const val = textInput.value.trim();
  if (!val) return;
  textInput.value = '';
  await submitTurn({ text: val });
}

// --- Voice Input: Pure Web Audio 16kHz WAV Recorder (Local faster-whisper ASR OR Gemini native audio!) ---
function encodeWav16k(float32Samples, inputSampleRate) {
  const targetRate = 16000;
  let samples = float32Samples;
  if (inputSampleRate !== targetRate) {
    // Anti-aliased box-average downsampling (prevents high-freq mic aliasing noise)
    const ratio = inputSampleRate / targetRate;
    const newLen = Math.floor(float32Samples.length / ratio);
    samples = new Float32Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(float32Samples.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      const count = Math.max(1, end - start);
      for (let j = start; j < end; j++) sum += float32Samples[j];
      samples[i] = sum / count;
    }
  }
  // Gentle peak normalization so quiet MacBook microphones are crisp for Whisper
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.005 && peak < 0.75) {
    const gain = Math.min(12, 0.85 / peak);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.max(-1, Math.min(1, samples[i] * gain));
    }
  }
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

async function startVoiceInput() {
  stopAudio();
  try {
    recStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    recAudioCtx = new AudioContext();
    recSampleRate = recAudioCtx.sampleRate;
    const src = recAudioCtx.createMediaStreamSource(recStream);
    recProcessor = recAudioCtx.createScriptProcessor(4096, 1, 1);
    recChunks = [];
    recProcessor.onaudioprocess = (e) => {
      if (!isRecording) return;
      recChunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    src.connect(recProcessor);
    recProcessor.connect(recAudioCtx.destination);

    isRecording = true;
    avatarMood = 'listening';
    btnMic.classList.add('recording');
    dock.classList.add('active');
    showBubble('🎙️ 正在聆听… 说完后再次点击麦克风（或按 Option+Space）发送');
  } catch (err) {
    stopVoiceInputUI();
    showBubble(`无法打开麦克风：${err.message}（请在系统设置 → 隐私与安全性 → 麦克风 中允许 Electron）`, true);
  }
}

function stopVoiceInputUI() {
  isRecording = false;
  btnMic.classList.remove('recording');
  dock.classList.remove('active');
  if (avatarMood === 'listening') avatarMood = 'idle';
}

async function stopVoiceInput() {
  if (!isRecording) return;
  stopVoiceInputUI();

  if (recProcessor) {
    try { recProcessor.disconnect(); } catch {}
    recProcessor = null;
  }
  if (recStream) {
    recStream.getTracks().forEach((tr) => tr.stop());
    recStream = null;
  }
  const sr = recSampleRate;
  if (recAudioCtx) {
    try { await recAudioCtx.close(); } catch {}
    recAudioCtx = null;
  }

  const totalLen = recChunks.reduce((acc, c) => acc + c.length, 0);
  if (totalLen < sr * 0.25) {
    showBubble('录音时间太短，请点击麦克风说完后再点一次发送。');
    return;
  }
  const merged = new Float32Array(totalLen);
  let pos = 0;
  for (const c of recChunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  recChunks = [];
  const wavBase64 = encodeWav16k(merged, sr);
  // Both Antigravity (my Gemini) and Gemini API now listen to raw WAV audio natively!
  await submitTurn({ audioBase64: wavBase64, audioMimeType: 'audio/wav' });
}

function toggleVoice() {
  if (liveCallActive) {
    // If hands-free Live Call is running, clicking single-mic switches cleanly out of Live Call
    stopLiveCall();
    return;
  }
  if (isRecording) stopVoiceInput();
  else startVoiceInput();
}

// --- Hands-Free Continuous Real-Time Voice Call (📞 Live Mode: Adaptive VAD + Barge-In + Gemini 4 Live WebSocket) ---
let liveMicStream = null;
let liveMicCtx = null;
let liveMicProcessor = null;
let vadPreRoll = [];
let vadSpeechChunks = [];
let vadInSpeech = false;
let vadSilenceMs = 0;
let vadSpeechMs = 0;
let vadOnsetFrames = 0;
let vadBargeFrames = 0;
let vadNoiseFloor = 0.007;
let geminiLiveOutText = '';
let geminiLiveReconnecting = false;

function encodePcm16kBase64(float32Samples, inputSampleRate) {
  const targetRate = 16000;
  let samples = float32Samples;
  if (inputSampleRate !== targetRate) {
    const ratio = inputSampleRate / targetRate;
    const newLen = Math.floor(float32Samples.length / ratio);
    samples = new Float32Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(float32Samples.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += float32Samples[j];
      samples[i] = sum / Math.max(1, end - start);
    }
  }
  const buf = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x4000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  }
  return btoa(bin);
}

function playGeminiLivePcm24k(base64Pcm) {
  if (config.ttsEnabled === false) return;
  if (!livePlayCtx) {
    livePlayCtx = new AudioContext({ sampleRate: 24000 });
    liveAnalyser = livePlayCtx.createAnalyser();
    liveAnalyser.fftSize = 128;
    liveFreqData = new Uint8Array(liveAnalyser.frequencyBinCount);
    liveAnalyser.connect(livePlayCtx.destination);
  }
  if (livePlayCtx.state === 'suspended') livePlayCtx.resume();

  const bin = atob(base64Pcm);
  const sampleCount = Math.floor(bin.length / 2);
  if (sampleCount <= 0) return;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const audioBuf = livePlayCtx.createBuffer(1, sampleCount, 24000);
  const ch = audioBuf.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    ch[i] = view.getInt16(i * 2, true) / 32768;
  }

  const src = livePlayCtx.createBufferSource();
  src.buffer = audioBuf;
  src.playbackRate.value = Math.max(0.75, Math.min(1.5, Number(config.ttsSpeed) || 1.0));
  src.connect(liveAnalyser);

  const now = livePlayCtx.currentTime;
  const startAt = Math.max(now + 0.015, nextLivePlayTime);
  nextLivePlayTime = startAt + audioBuf.duration / src.playbackRate.value;
  livePcmPlayingCount++;
  liveScheduledNodes.push(src);
  avatarMood = 'speaking';
  btnStopAudio.classList.remove('hidden');

  src.onended = () => {
    livePcmPlayingCount = Math.max(0, livePcmPlayingCount - 1);
    const idx = liveScheduledNodes.indexOf(src);
    if (idx >= 0) liveScheduledNodes.splice(idx, 1);
    if (livePcmPlayingCount === 0) {
      avatarMood = liveCallActive ? 'listening' : 'idle';
      btnStopAudio.classList.add('hidden');
    }
  };
  src.start(startAt);
}

window.aetherAPI.onGeminiLivePcm((b64) => {
  if (!liveCallActive || liveEngineMode !== 'gemini-live') return;
  playGeminiLivePcm24k(b64);
});

window.aetherAPI.onGeminiLiveInputTranscript((txt) => {
  if (!liveCallActive || liveEngineMode !== 'gemini-live' || !txt) return;
  geminiLiveOutText = '';
  showBubble(`🎙️「${txt.trim()}」`);
});

window.aetherAPI.onGeminiLiveOutputTranscript((txt) => {
  if (!liveCallActive || liveEngineMode !== 'gemini-live' || !txt) return;
  geminiLiveOutText += txt;
  const clean = geminiLiveOutText.trim();
  if (clean) {
    showBubble(clean);
    inferEmotionFromReply(clean);
  }
});

window.aetherAPI.onGeminiLiveInterrupted(() => {
  clearLivePcmQueue();
  geminiLiveOutText = '';
  if (liveCallActive) avatarMood = 'listening';
});

window.aetherAPI.onGeminiLiveTurnComplete(() => {
  geminiLiveOutText = '';
});

window.aetherAPI.onGeminiLiveStatus(({ connected, reason, error }) => {
  geminiLiveConnected = Boolean(connected);
  if (!liveCallActive || liveEngineMode !== 'gemini-live') return;
  if (!connected && error) {
    showBubble(`Gemini Live 断开：${error}（已自动切换本地实时流式通话）`, true);
    liveEngineMode = 'vad-stream';
  } else if (!connected && (reason === 'go-away' || reason === 'idle-timeout')) {
    // Auto-reconnect transparently on next speech frame
    geminiLiveConnected = false;
  }
});

async function startLiveCall() {
  if (liveCallActive) return;
  if (isRecording) await stopVoiceInputUI();
  stopAudio(true);

  const wantGeminiLive =
    config.backendMode === 'gemini' &&
    Boolean((config.geminiApiKey || '').trim()) &&
    config.liveUseNativeAudio !== false;

  liveEngineMode = wantGeminiLive ? 'gemini-live' : 'vad-stream';
  if (liveEngineMode === 'gemini-live') {
    const res = await window.aetherAPI.startGeminiLive();
    if (!res?.ok) {
      liveEngineMode = 'vad-stream';
    } else {
      geminiLiveConnected = true;
    }
  }

  try {
    liveMicStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    liveMicCtx = new AudioContext();
    const sr = liveMicCtx.sampleRate;
    const src = liveMicCtx.createMediaStreamSource(liveMicStream);
    liveMicProcessor = liveMicCtx.createScriptProcessor(2048, 1, 1);

    vadPreRoll = [];
    vadSpeechChunks = [];
    vadInSpeech = false;
    vadSilenceMs = 0;
    vadSpeechMs = 0;
    vadOnsetFrames = 0;
    vadBargeFrames = 0;
    vadNoiseFloor = 0.007;
    const maxPreRollChunks = Math.max(4, Math.ceil((0.32 * sr) / 2048));

    liveMicProcessor.onaudioprocess = (e) => {
      if (!liveCallActive) return;
      const input = e.inputBuffer.getChannelData(0);
      const frame = new Float32Array(input);
      const frameMs = (frame.length / sr) * 1000;

      let sumSq = 0;
      for (let i = 0; i < frame.length; i++) sumSq += frame[i] * frame[i];
      const rms = Math.sqrt(sumSq / frame.length);

      // Visual audio ring feedback on #btnLive
      const ringPx = Math.min(9, 2 + Math.round(rms * 95));
      btnLive.style.setProperty('--vad-ring', `${ringPx}px`);

      if (liveEngineMode === 'gemini-live') {
        // Stream continuous 16kHz PCM directly to Gemini 4 Live WebSocket
        if (!geminiLiveConnected && rms > 0.018 && !geminiLiveReconnecting) {
          geminiLiveReconnecting = true;
          window.aetherAPI.startGeminiLive().finally(() => {
            geminiLiveReconnecting = false;
          });
        }
        if (geminiLiveConnected) {
          const b64 = encodePcm16kBase64(frame, sr);
          window.aetherAPI.sendGeminiLiveAudio(b64);
        }
        return;
      }

      // Path B: Adaptive Full-Duplex Client VAD + Barge-In + Streaming Antigravity/Gemini
      const isBotBusy = avatarMood === 'speaking' || Boolean(activeStreamId);
      if (!vadInSpeech && !isBotBusy) {
        vadNoiseFloor = Math.max(0.004, Math.min(0.024, vadNoiseFloor * 0.96 + rms * 0.04));
      }

      const startThreshold = Math.max(0.016, vadNoiseFloor * 2.7);
      const keepThreshold = Math.max(0.011, vadNoiseFloor * 1.9);
      // Higher barge-in threshold prevents MacBook built-in speaker bleed from self-interrupting
      const bargeThreshold = Math.max(0.072, vadNoiseFloor * 5.8);

      if (!vadInSpeech) {
        vadPreRoll.push(frame);
        if (vadPreRoll.length > maxPreRollChunks) vadPreRoll.shift();

        if (avatarMood === 'speaking') {
          if (rms >= bargeThreshold) {
            vadBargeFrames++;
            if (vadBargeFrames >= 4) {
              // User intentionally spoke over Morgan -> instant Barge-In!
              stopAudio(true);
              vadInSpeech = true;
              vadSpeechChunks = [...vadPreRoll];
              vadSpeechMs = vadSpeechChunks.length * frameMs;
              vadSilenceMs = 0;
              vadBargeFrames = 0;
              avatarMood = 'listening';
              showBubble('🟢 正在听你说…');
            }
          } else {
            vadBargeFrames = 0;
          }
        } else if (rms >= startThreshold) {
          vadOnsetFrames++;
          if (vadOnsetFrames >= 2) {
            if (activeStreamId) stopAudio(true);
            vadInSpeech = true;
            vadSpeechChunks = [...vadPreRoll];
            vadSpeechMs = vadSpeechChunks.length * frameMs;
            vadSilenceMs = 0;
            vadOnsetFrames = 0;
            avatarMood = 'listening';
            showBubble('🟢 正在听你说…');
          }
        } else {
          vadOnsetFrames = 0;
        }
      } else {
        vadSpeechChunks.push(frame);
        vadSpeechMs += frameMs;
        if (rms >= keepThreshold) {
          vadSilenceMs = 0;
        } else {
          vadSilenceMs += frameMs;
        }

        // End of utterance after ~680ms pause (or safety cap at 18s)
        if (vadSilenceMs >= 680 || vadSpeechMs >= 18000) {
          const chunksToSend = vadSpeechChunks;
          const voicedMs = vadSpeechMs - vadSilenceMs;
          vadInSpeech = false;
          vadSpeechChunks = [];
          vadPreRoll = [];
          vadSilenceMs = 0;
          vadSpeechMs = 0;

          if (voicedMs >= 300) {
            const totalLen = chunksToSend.reduce((acc, c) => acc + c.length, 0);
            const merged = new Float32Array(totalLen);
            let off = 0;
            for (const c of chunksToSend) {
              merged.set(c, off);
              off += c.length;
            }
            const wavBase64 = encodeWav16k(merged, sr);
            submitTurn({ audioBase64: wavBase64, audioMimeType: 'audio/wav' });
          } else {
            avatarMood = 'listening';
          }
        }
      }
    };

    src.connect(liveMicProcessor);
    liveMicProcessor.connect(liveMicCtx.destination);

    liveCallActive = true;
    avatarMood = 'listening';
    btnLive.classList.add('recording', 'live-active');
    btnLive.setAttribute('data-tip', '持续实时通话中：直接开口即可（点击挂断 · Option+L）');
    dock.classList.add('active');
    showBubble(
      liveEngineMode === 'gemini-live'
        ? '🟢 Gemini 4 Live 实时双向语音已连通！直接开口对话，随时可插话打断。'
        : '🟢 持续实时流式通话已开启！无需按键，直接开口说话即可（支持边流式回复边播报与随时插话）。'
    );
  } catch (err) {
    await stopLiveCall(true);
    showBubble(`无法开启实时语音麦克风：${err.message}`, true);
  }
}

async function stopLiveCall(silent = false) {
  liveCallActive = false;
  btnLive.classList.remove('recording', 'live-active');
  btnLive.style.removeProperty('--vad-ring');
  btnLive.setAttribute('data-tip', '持续实时流式通话 (免按键 · Option+L)');
  dock.classList.remove('active');

  if (liveMicProcessor) {
    try { liveMicProcessor.disconnect(); } catch {}
    liveMicProcessor = null;
  }
  if (liveMicStream) {
    liveMicStream.getTracks().forEach((tr) => tr.stop());
    liveMicStream = null;
  }
  if (liveMicCtx) {
    try { await liveMicCtx.close(); } catch {}
    liveMicCtx = null;
  }
  if (geminiLiveConnected || liveEngineMode === 'gemini-live') {
    geminiLiveConnected = false;
    await window.aetherAPI.stopGeminiLive();
  }
  stopAudio(true);
  avatarMood = 'idle';
  if (!silent) showBubble('已结束持续实时通话。');
}

function toggleLiveCall() {
  if (liveCallActive) stopLiveCall();
  else startLiveCall();
}

// --- Settings Modal ---
function syncBackendFields() {
  const isGem = cfgBackendMode.value === 'gemini';
  agyFields.classList.toggle('hidden', isGem);
  geminiFields.classList.toggle('hidden', !isGem);
}

function syncVoiceFields() {
  const v = cfgTtsVoice.value || '';
  fishFields.classList.toggle('hidden', !v.startsWith('fish:'));
  minimaxFields.classList.toggle('hidden', !v.startsWith('minimax:'));
  siliconflowFields.classList.toggle('hidden', !v.startsWith('siliconflow:'));
}

function syncTtsToggleBtn() {
  const on = config.ttsEnabled !== false;
  btnToggleTts.textContent = on ? '🔊' : '🔇';
  btnToggleTts.setAttribute('data-tip', on ? '语音播报：已开启（点击关闭）' : '语音播报：已关闭（点击开启）');
  btnToggleTts.style.opacity = on ? '1' : '0.55';
}

function openSettings() {
  cfgBackendMode.value = config.backendMode || 'antigravity';
  cfgAgyModel.value = config.agyModel || 'Gemini 4 Neon (Low)';
  cfgGeminiKey.value = config.geminiApiKey || '';
  cfgGeminiModel.value = config.geminiModel || 'gemini-2.5-flash';
  cfgGeminiBaseUrl.value = config.geminiBaseUrl || 'https://generativelanguage.googleapis.com';
  if (cfgLiveUseNativeAudio) cfgLiveUseNativeAudio.checked = config.liveUseNativeAudio !== false;
  if (cfgLiveVoiceName) cfgLiveVoiceName.value = config.liveVoiceName || 'Aoede';
  cfgTtsVoice.value = config.ttsVoice || 'clone:morgan';
  if (cfgTtsSpeed) {
    const spd = Number(config.ttsSpeed) || 1.0;
    cfgTtsSpeed.value = String(spd);
    if (ttsSpeedVal) ttsSpeedVal.textContent = spd.toFixed(2);
  }
  cfgFishKey.value = config.fishApiKey || '';
  cfgFishRefId.value = config.fishReferenceId || '';
  cfgFishModel.value = config.fishModel || 's3-pro-free';
  cfgMinimaxKey.value = config.minimaxApiKey || '';
  cfgMinimaxGroup.value = config.minimaxGroupId || '';
  cfgMinimaxVoice.value = config.minimaxVoiceId || 'female-yujie';
  cfgSfKey.value = config.siliconflowApiKey || '';
  cfgSfVoice.value = config.siliconflowVoice || 'FunAudioLLM/CosyVoice2-0.5B:anna';
  cfgTtsEnabled.checked = config.ttsEnabled !== false;
  cfgAutoAppSense.checked = config.autoAppSense !== false;
  cfgWindowPerch.checked = Boolean(config.windowPerch);
  cfgMorganOutfit.value = config.morganOutfit || 'stage2';
  cfgAvatarScale.value = String(config.avatarScale || 1.0);
  scaleVal.textContent = Number(cfgAvatarScale.value).toFixed(2);
  cfgPersona.value = config.persona || '';
  syncBackendFields();
  syncVoiceFields();
  settingsModal.classList.remove('hidden');
  window.aetherAPI.setIgnoreMouse(false);
  window.aetherAPI.setSettingsOpen(true);
}

cfgBackendMode.addEventListener('change', syncBackendFields);
cfgTtsVoice.addEventListener('change', syncVoiceFields);
btnTestFish.addEventListener('click', async () => {
  btnTestFish.disabled = true;
  btnTestFish.textContent = '合成试听中…';
  try {
    const res = await window.aetherAPI.testFishTTS({
      fishApiKey: cfgFishKey.value.trim(),
      fishReferenceId: cfgFishRefId.value.trim(),
      fishModel: cfgFishModel.value,
    });
    if (!res.ok || !res.base64) {
      showBubble(`Fish Audio 试听失败：${res.error || '未知错误'}`, true);
    } else {
      showBubble('🔊 Fish Audio 摩根声线试听成功！记得点击下方「保存设置」。');
      await playBase64Audio(res.base64, res.mimeType || 'audio/mpeg');
    }
  } finally {
    btnTestFish.disabled = false;
    btnTestFish.textContent = '🔊 试听 Fish Audio 声线';
  }
});
cfgAvatarScale.addEventListener('input', () => {
  // Keep settings window steady while sliding; apply new window size cleanly on Save!
  const next = Number(cfgAvatarScale.value);
  scaleVal.textContent = next.toFixed(2);
});
cfgTtsSpeed?.addEventListener('input', () => {
  if (ttsSpeedVal) ttsSpeedVal.textContent = Number(cfgTtsSpeed.value).toFixed(2);
});

btnSaveSettings.addEventListener('click', async () => {
  config = await window.aetherAPI.setConfig({
    backendMode: cfgBackendMode.value,
    agyModel: cfgAgyModel.value,
    geminiApiKey: cfgGeminiKey.value.trim(),
    geminiModel: cfgGeminiModel.value.trim() || 'gemini-2.5-flash',
    geminiBaseUrl: cfgGeminiBaseUrl.value.trim() || 'https://generativelanguage.googleapis.com',
    liveUseNativeAudio: cfgLiveUseNativeAudio ? cfgLiveUseNativeAudio.checked : true,
    liveVoiceName: cfgLiveVoiceName ? cfgLiveVoiceName.value : 'Aoede',
    ttsVoice: cfgTtsVoice.value,
    ttsSpeed: cfgTtsSpeed ? Number(cfgTtsSpeed.value) : 1.0,
    fishApiKey: cfgFishKey.value.trim(),
    fishReferenceId: cfgFishRefId.value.trim(),
    fishModel: cfgFishModel.value,
    minimaxApiKey: cfgMinimaxKey.value.trim(),
    minimaxGroupId: cfgMinimaxGroup.value.trim(),
    minimaxVoiceId: cfgMinimaxVoice.value.trim() || 'female-yujie',
    siliconflowApiKey: cfgSfKey.value.trim(),
    siliconflowVoice: cfgSfVoice.value.trim() || 'FunAudioLLM/CosyVoice2-0.5B:anna',
    ttsEnabled: cfgTtsEnabled.checked,
    autoAppSense: cfgAutoAppSense.checked,
    windowPerch: cfgWindowPerch.checked,
    morganOutfit: cfgMorganOutfit.value,
    avatarScale: Number(cfgAvatarScale.value),
    persona: cfgPersona.value.trim(),
  });
  if (config.avatarType === 'builtin') {
    await showBuiltinAvatar(config.morganOutfit);
  }
  updateModeBadge();
  syncTtsToggleBtn();
  settingsModal.classList.add('hidden');
  window.aetherAPI.setSettingsOpen(false);
  applyAvatarScale();
  updateMousePassthrough();
  showBubble('设置已保存');
});

btnCloseSettings.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
  window.aetherAPI.setSettingsOpen(false);
  updateMousePassthrough();
});
document.getElementById('btnQuitApp')?.addEventListener('click', () => {
  window.aetherAPI.quitApp();
});
btnSettings.addEventListener('click', openSettings);
bubble.addEventListener('click', () => bubble.classList.add('hidden'));
btnToggleTts.addEventListener('click', async () => {
  const next = config.ttsEnabled === false;
  config = await window.aetherAPI.setConfig({ ttsEnabled: next });
  cfgTtsEnabled.checked = next;
  syncTtsToggleBtn();
  if (!next) stopAudio();
});
btnStopAudio.addEventListener('click', () => stopAudio(true));
btnLive?.addEventListener('click', toggleLiveCall);
btnMic.addEventListener('click', toggleVoice);
btnSend.addEventListener('click', handleSendText);
textInput.addEventListener('mousedown', (e) => {
  e.stopPropagation();
  window.aetherAPI.setIgnoreMouse(false);
  textInput.focus();
});
textInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    handleSendText();
  }
});

async function pickCustomAvatar() {
  const res = await window.aetherAPI.pickAvatar();
  if (!res.canceled) {
    config.avatarType = res.avatarType;
    config.avatarPath = res.avatarPath;
    await applyConfiguredAvatar();
    settingsModal.classList.add('hidden');
    showBubble('已切换自定义桌面形象！');
  }
}

// --- Pomodoro Focus Timer & Web Audio Ambient Rain/Cafe Noise ---
let pomoTimer = null;
let pomoRemainingSec = 0;

function stopPomodoro(silent = false) {
  if (pomoTimer) {
    clearInterval(pomoTimer);
    pomoTimer = null;
  }
  pomoRemainingSec = 0;
  pomoBadge.classList.add('hidden');
  btnPomo.style.opacity = '1';
  if (!silent) showBubble('专注计时已结束。');
}

function togglePomodoro() {
  if (pomoTimer) {
    stopPomodoro();
    return;
  }
  pomoRemainingSec = 25 * 60;
  pomoBadge.textContent = '🍅 25:00';
  pomoBadge.classList.remove('hidden');
  btnPomo.style.opacity = '0.65';
  if (config.avatarType === 'builtin') {
    showBuiltinAvatar('daily:reading');
  }
  const startMsg = '御主，二十五分钟专注开始，我会安静陪着你的。';
  showBubble(startMsg);
  speakText(startMsg);
  pomoTimer = setInterval(() => {
    pomoRemainingSec--;
    if (pomoRemainingSec <= 0) {
      stopPomodoro(true);
      if (config.avatarType === 'builtin') {
        showBuiltinAvatar('daily:tea');
      }
      const doneMsg = '御主，专注时间结束了。起来喝杯热茶休息五分钟吧。';
      showBubble(doneMsg);
      speakText(doneMsg);
      return;
    }
    const mm = String(Math.floor(pomoRemainingSec / 60)).padStart(2, '0');
    const ss = String(pomoRemainingSec % 60).padStart(2, '0');
    pomoBadge.textContent = `🍅 ${mm}:${ss}`;
  }, 1000);
}

let ambientCtx = null;
let ambientNode = null;
let ambientGain = null;
let ambientOn = false;

function toggleAmbientNoise() {
  if (ambientOn) {
    ambientOn = false;
    try { ambientNode?.disconnect(); } catch {}
    try { ambientCtx?.close(); } catch {}
    ambientCtx = null;
    ambientNode = null;
    ambientGain = null;
    btnAmbient.style.opacity = '1';
    btnAmbient.setAttribute('data-tip', '雨声白噪音：已关闭');
    return;
  }
  try {
    ambientCtx = new AudioContext();
    const bufSize = ambientCtx.sampleRate * 3;
    const buf = ambientCtx.createBuffer(1, bufSize, ambientCtx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink/brown rain noise synthesis
    let last = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.2;
    }
    const src = ambientCtx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ambientCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
    ambientGain = ambientCtx.createGain();
    ambientGain.gain.value = 0.22;
    src.connect(filter);
    filter.connect(ambientGain);
    ambientGain.connect(ambientCtx.destination);
    src.start();
    ambientNode = src;
    ambientOn = true;
    btnAmbient.style.opacity = '0.6';
    btnAmbient.setAttribute('data-tip', '雨声白噪音：播放中（点击关闭）');
  } catch (err) {
    showBubble(`白噪音启动失败：${err.message}`, true);
  }
}

btnPomo.addEventListener('click', togglePomodoro);
pomoBadge.addEventListener('click', () => stopPomodoro());
btnAmbient.addEventListener('click', toggleAmbientNoise);
btnAction.addEventListener('click', () => {
  const act = FGO_SHOWCASE_ACTIONS[showcaseIdx % FGO_SHOWCASE_ACTIONS.length];
  showcaseIdx++;
  setEmotion(act.emotion, 7000);
  triggerAction(act.action, act.action === 'roadless' ? 1.5 : 1.15);
  showBubble(act.line);
  if (config.ttsEnabled !== false && act.audioUrl) {
    playAudioUrl(act.audioUrl);
  }
});
btnOutfit.addEventListener('click', async () => {
  if (currentVrm || glbRig) {
    // In 3D skeletal mode (true 3D Morgan GLB or VRM), cycle real localized 3D activities (Tea / Reading / Working / Idle)!
    const order = ['tea', 'reading', 'working', 'idle'];
    const labels = { tea: '3D 局部动作 · 优雅喝红茶', reading: '3D 局部动作 · 捧书阅读翻页', working: '3D 局部动作 · 托腮思考', idle: '3D 执枪待机' };
    const next = order[(order.indexOf(vrmActivity) + 1) % order.length];
    setVrmActivity(next);
    showBubble(labels[next]);
    return;
  }
  const cur = config.morganOutfit || 'stage2';
  const next = OUTFIT_ORDER[(OUTFIT_ORDER.indexOf(cur) + 1) % OUTFIT_ORDER.length];
  config = await window.aetherAPI.setConfig({ avatarType: 'builtin', avatarPath: '', morganOutfit: next });
  await showBuiltinAvatar(next);
  const label = DAILY_SCENES[next]?.label || morganManifest?.stages?.[next]?.label || next;
  setEmotion('smirk', 5000);
  triggerAction('regal', 0.9);
  showBubble(label);
});
btnPickVrm.addEventListener('click', pickCustomAvatar);

btnUse3dMorgan.addEventListener('click', async () => {
  config = await window.aetherAPI.setConfig({ avatarType: 'vrm', avatarPath: '' });
  await loadVrmAvatar('../assets/morgan_3d.vrm', false);
  settingsModal.classList.add('hidden');
  window.aetherAPI.setSettingsOpen(false);
  updateMousePassthrough();
  triggerAction('regal', 1.2);
  showBubble('已切换真 3D 分件精模摩根（VRM MToon 赛璐璐 + 58 维面部口型表情 + 银发/披风物理飘动）！点 👗 切换 3D 喝红茶/看书翻页/托腮/执枪，右键拖动 360° 旋转。');
});

btnUseBuiltin.addEventListener('click', async () => {
  config = await window.aetherAPI.setConfig({ avatarType: 'builtin', avatarPath: '' });
  showBuiltinAvatar();
  settingsModal.classList.add('hidden');
  showBubble('已切回 2D 摩根高精立绘');
});

btnResetChat.addEventListener('click', async () => {
  await window.aetherAPI.resetChat();
  config.agyConversationId = '';
  settingsModal.classList.add('hidden');
  showBubble('已开启全新对话！');
});

// IPC listeners from Main
window.aetherAPI.onCursorPos((pt) => {
  cursorTarget = pt;
});
window.aetherAPI.onToggleVoice(() => toggleVoice());
window.aetherAPI.onToggleLive(() => toggleLiveCall());
window.aetherAPI.onOpenSettings(() => openSettings());

// Foreground App Awareness (auto-switch to working pose when coding + 45m break reminder)
let workSessionStart = Date.now();
window.aetherAPI.onFrontAppChanged((appName) => {
  if (!config.autoAppSense || avatarMood !== 'idle' || isRecording || liveCallActive || pomoTimer) return;
  const isCodingApp = /(Code|Cursor|Xcode|Terminal|iTerm|Antigravity|PyCharm|IntelliJ|WebStorm)/i.test(appName);
  if (isCodingApp && config.avatarType === 'builtin' && !DAILY_SCENES[config.morganOutfit]) {
    autoDailyActive = true;
    showBuiltinAvatar('daily:working');
  }
  if (Date.now() - workSessionStart > 45 * 60 * 1000) {
    workSessionStart = Date.now();
    if (config.avatarType === 'builtin') showBuiltinAvatar('daily:coffee');
    const msg = '御主，你已经连续专注很久了，稍微喝口水活动一下吧。';
    showBubble(msg);
    speakText(msg);
  }
});

// --- Boot ---
(async function init() {
  config = await window.aetherAPI.getConfig();
  updateModeBadge();
  syncTtsToggleBtn();
  await applyConfiguredAvatar();
  showBubble('御主，我已降临于此。');
})();
