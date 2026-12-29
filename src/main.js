import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Vehicle } from './entities/Vehicle.js';
import { NPCManager } from './ai/NPCManager.js';
import { loadFrontSpriteTexture } from './utils/SpriteCropper.js';

// --- EventBus ---
const eventBus = {
  listeners: {},
  on(event, fn) { (this.listeners[event] ||= []).push(fn); },
  emit(event, data) { (this.listeners[event] || []).forEach((fn) => fn(data)); }
};

// --- DOM References ---
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingPercent = document.getElementById('loading-percent');
const mainMenu = document.getElementById('main-menu');
const pauseMenu = document.getElementById('pause-menu');
const mapOverlay = document.getElementById('map-overlay');
const hud = document.getElementById('hud');
const walkingControls = document.getElementById('walking-controls');
const drivingControls = document.getElementById('driving-controls');
const enterCarBtn = document.getElementById('btn-enter-car');
const carHealthWrap = document.getElementById('car-health-wrap');
const carHealthBar = document.getElementById('car-health-bar');
const healthBar = document.getElementById('health-bar');
const moneyDisplay = document.getElementById('money-display');
const wantedStars = document.getElementById('wanted-stars');
const speedValue = document.getElementById('speed-value');
const statusToast = document.getElementById('status-toast');
const rotateOverlay = document.getElementById('rotate-overlay');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');
const fullMapCanvas = document.getElementById('full-map');
const fullMapCtx = fullMapCanvas.getContext('2d');

// --- Graphics Presets (Mobile Optimized) ---
let currentQuality = 'medium';
const qualityPresets = {
  low: { pixelRatio: 0.75, shadows: false, fogDensity: 0.0028, shadowSize: 512, chunkDist: 520, label: 'LOW' },
  medium: { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25), shadows: true, fogDensity: 0.0019, shadowSize: 1024, chunkDist: 650, label: 'MED' },
  high: { pixelRatio: Math.min(window.devicePixelRatio || 1, 2), shadows: true, fogDensity: 0.0014, shadowSize: 2048, chunkDist: 900, label: 'HIGH' }
};

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ac9f5);
scene.fog = new THREE.FogExp2(0xd6ecfa, qualityPresets.medium.fogDensity);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 900);

// Natural Sunny Daylight (Los Santos / GTA 5 style)
const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x8b8378, 1.1);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xfff5dc, 1.65);
sunLight.position.set(180, 290, 140);
sunLight.castShadow = true;
const sd = 260;
sunLight.shadow.camera.left = -sd;
sunLight.shadow.camera.right = sd;
sunLight.shadow.camera.top = sd;
sunLight.shadow.camera.bottom = -sd;
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 750;
scene.add(sunLight);

function applyGraphicsQuality(level) {
  currentQuality = level;
  const cfg = qualityPresets[level];
  renderer.setPixelRatio(cfg.pixelRatio);
  renderer.shadowMap.enabled = cfg.shadows;
  sunLight.castShadow = cfg.shadows;
  sunLight.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
  scene.fog.density = cfg.fogDensity;
  const cycleBtn = document.getElementById('gfx-cycle-btn');
  if (cycleBtn) cycleBtn.textContent = `GFX: ${cfg.label}`;
  document.querySelectorAll('.gfx-btn[data-quality]').forEach((b) => {
    b.classList.toggle('active', b.dataset.quality === level);
  });
}
applyGraphicsQuality('medium');

document.querySelectorAll('.gfx-btn[data-quality]').forEach((b) => {
  b.addEventListener('click', () => applyGraphicsQuality(b.dataset.quality));
});
document.getElementById('gfx-cycle-btn')?.addEventListener('click', () => {
  const order = ['low', 'medium', 'high'];
  applyGraphicsQuality(order[(order.indexOf(currentQuality) + 1) % 3]);
});

// --- Toast ---
let toastTimer = null;
function showToast(msg) {
  statusToast.textContent = msg;
  statusToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => statusToast.classList.add('hidden'), 2400);
}

// --- Fullscreen & Orientation ---
let ignoreRotateWarning = false;
function checkOrientation() {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  rotateOverlay.classList.toggle('show', isMobile && window.innerHeight > window.innerWidth && gameStarted && !ignoreRotateWarning);
}
async function enterFullscreenAndLandscape() {
  try { await document.documentElement.requestFullscreen?.(); } catch (_) {}
  try { await screen.orientation?.lock?.('landscape'); } catch (_) {}
  checkOrientation();
}
document.getElementById('fullscreen-btn')?.addEventListener('click', () => {
  if (!document.fullscreenElement) enterFullscreenAndLandscape();
  else document.exitFullscreen?.();
});
document.getElementById('dismiss-rotate-btn')?.addEventListener('click', () => {
  ignoreRotateWarning = true;
  rotateOverlay.classList.remove('show');
});

// --- REALISTIC GTA-STYLE PROCEDURAL TEXTURES ---
function createAsphaltRoadTexture(isVertical = false) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  // Base weathered asphalt
  ctx.fillStyle = '#3b3e42';
  ctx.fillRect(0, 0, 512, 512);
  // Subtle aggregate grain + tire wear strips
  for (let i = 0; i < 6500; i++) {
    const shade = 48 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 2})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  ctx.fillStyle = 'rgba(20,20,22,0.18)';
  if (isVertical) {
    ctx.fillRect(96, 0, 72, 512); ctx.fillRect(344, 0, 72, 512);
    // Double yellow center line
    ctx.fillStyle = '#eab308';
    ctx.fillRect(248, 0, 6, 512); ctx.fillRect(258, 0, 6, 512);
    // Dashed white lane lines
    ctx.fillStyle = '#f1f5f9';
    for (let y = 16; y < 512; y += 72) {
      ctx.fillRect(128, y, 5, 36);
      ctx.fillRect(379, y, 5, 36);
    }
    // Outer white shoulder lines
    ctx.fillRect(18, 0, 6, 512);
    ctx.fillRect(488, 0, 6, 512);
  } else {
    ctx.fillRect(0, 96, 512, 72); ctx.fillRect(0, 344, 512, 72);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 248, 512, 6); ctx.fillRect(0, 258, 512, 6);
    ctx.fillStyle = '#f1f5f9';
    for (let x = 16; x < 512; x += 72) {
      ctx.fillRect(x, 128, 36, 5);
      ctx.fillRect(x, 379, 36, 5);
    }
    ctx.fillRect(0, 18, 512, 6);
    ctx.fillRect(0, 488, 512, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(isVertical ? 1 : 48, isVertical ? 48 : 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createZebraTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3b3e42'; ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#f8fafc';
  for (let x = 10; x < 246; x += 28) ctx.fillRect(x, 18, 16, 92);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5a7d43'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? '#668b4d' : '#4b6b37';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(text, bg, fg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = fg; ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingTexture(baseColor, accentColor) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseColor; ctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(18 + col * 58, 20 + r * 46, 38, 28);
      ctx.fillStyle = 'rgba(186,230,253,0.45)';
      ctx.fillRect(20 + col * 58, 22 + r * 46, 16, 24);
    }
  }
  ctx.fillStyle = accentColor; ctx.fillRect(0, 240, 256, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- 1400 x 1400 OPEN WORLD (PERMANENT ROADS, NO INVISIBLE WALLS) ---
const WORLD_LIMIT = 675;
const ROAD_COORDS = [-420, -210, 0, 210, 420];
const ROAD_WIDTH = 20;
const colliders = [];
const chunks = new Map();

function getChunk(cx, cz) {
  const key = `${cx},${cz}`;
  if (!chunks.has(key)) {
    const g = new THREE.Group();
    g.userData = { cx, cz, worldX: cx * 220, worldZ: cz * 220 };
    scene.add(g);
    chunks.set(key, g);
  }
  return chunks.get(key);
}
function chunkForPos(x, z) {
  return getChunk(Math.round(x / 220), Math.round(z / 220));
}

// Lush Textured Terrain
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1560, 1560),
  new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 0.96 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Interconnected Asphalt Roads + Sidewalks + Zebra Crossings (Always Loaded)
const roadMatH = new THREE.MeshStandardMaterial({ map: createAsphaltRoadTexture(false), roughness: 0.88 });
const roadMatV = new THREE.MeshStandardMaterial({ map: createAsphaltRoadTexture(true), roughness: 0.88 });
const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.9 });
const zebraMat = new THREE.MeshBasicMaterial({ map: createZebraTexture() });

ROAD_COORDS.forEach((coord) => {
  // Horizontal Road + Sidewalks
  const swH = new THREE.Mesh(new THREE.PlaneGeometry(1400, ROAD_WIDTH + 9), sidewalkMat);
  swH.rotation.x = -Math.PI / 2; swH.position.set(0, 0.015, coord); swH.receiveShadow = true;
  scene.add(swH);
  const rH = new THREE.Mesh(new THREE.PlaneGeometry(1400, ROAD_WIDTH), roadMatH);
  rH.rotation.x = -Math.PI / 2; rH.position.set(0, 0.03, coord); rH.receiveShadow = true;
  scene.add(rH);

  // Vertical Road + Sidewalks
  const swV = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH + 9, 1400), sidewalkMat);
  swV.rotation.x = -Math.PI / 2; swV.position.set(coord, 0.02, 0); swV.receiveShadow = true;
  scene.add(swV);
  const rV = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 1400), roadMatV);
  rV.rotation.x = -Math.PI / 2; rV.position.set(coord, 0.04, 0); rV.receiveShadow = true;
  scene.add(rV);
});

// Traffic Signals & Zebra Crossings at Every Intersection
const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 });
function addTrafficLight(x, z, rotY) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.2, 6), poleMat);
  pole.position.y = 3.1; g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 0.22), poleMat);
  arm.position.set(2.0, 6.0, 0); g.add(arm);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.35), new THREE.MeshStandardMaterial({ color: 0x111827 }));
  box.position.set(3.6, 5.5, 0); g.add(box);
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  red.position.set(3.6, 5.85, 0.18); g.add(red);
  const green = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  green.position.set(3.6, 5.15, 0.18); g.add(green);
  g.position.set(x, 0, z); g.rotation.y = rotY;
  scene.add(g);
}

ROAD_COORDS.forEach((rx) => {
  ROAD_COORDS.forEach((rz) => {
    const z1 = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 4.5), zebraMat);
    z1.rotation.x = -Math.PI / 2; z1.position.set(rx, 0.05, rz + 12); scene.add(z1);
    const z2 = z1.clone(); z2.position.set(rx, 0.05, rz - 12); scene.add(z2);
    // Signals on corners (outside driving lane!)
    addTrafficLight(rx + 12.5, rz + 12.5, Math.PI);
    addTrafficLight(rx - 12.5, rz - 12.5, 0);
  });
});

// Railway Track (East-West at z = -105)
const railBed = new THREE.Mesh(new THREE.PlaneGeometry(1380, 7), new THREE.MeshStandardMaterial({ color: 0x52525b }));
railBed.rotation.x = -Math.PI / 2; railBed.position.set(0, 0.05, -105); scene.add(railBed);
const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7 });
[-2, 2].forEach((offset) => {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1380, 0.2, 0.3), railMat);
  rail.position.set(0, 0.12, -105 + offset); scene.add(rail);
});

// Elevated Highway Bridge (North at z = -260)
const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(520, 1.8, 22), new THREE.MeshStandardMaterial({ color: 0x475569 }));
bridgeDeck.position.set(0, 9.5, -260); scene.add(bridgeDeck);
[-200, -100, 0, 100, 200].forEach((px) => {
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(4, 9.5, 14), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
  pillar.position.set(px, 4.75, -260); scene.add(pillar);
});

// Beach & Ocean (South side z > 520)
const beach = new THREE.Mesh(new THREE.PlaneGeometry(1560, 120), new THREE.MeshStandardMaterial({ color: 0xe7c894, roughness: 1 }));
beach.rotation.x = -Math.PI / 2; beach.position.set(0, 0.05, 530); scene.add(beach);
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1800, 420), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, metalness: 0.25 }));
ocean.rotation.x = -Math.PI / 2; ocean.position.set(0, -0.3, 760); scene.add(ocean);

// Locations
const LOCATIONS = {
  hospital: { name: 'HOSPITAL', x: 55, z: -55, color: '#ef4444' },
  police: { name: 'POLICE', x: -55, z: 55, color: '#3b82f6' },
  petrol1: { name: 'PETROL', x: -55, z: -55, color: '#f59e0b' },
  garage: { name: 'GARAGE', x: 55, z: 55, color: '#22c55e' },
  airport: { name: 'AIRPORT', x: -340, z: -340, color: '#06b6d4' },
  beach: { name: 'BEACH', x: 0, z: 500, color: '#eab308' },
  industrial: { name: 'INDUSTRIAL', x: 320, z: 0, color: '#f97316' },
  mountains: { name: 'MOUNTAINS', x: 360, z: -360, color: '#10b981' },
  residential: { name: 'HOMES', x: -320, z: 120, color: '#a855f7' }
};

function addBox(x, y, z, w, h, d, color, collide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  chunkForPos(x, z).add(m);
  if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}
function addSignBoard(x, y, z, w, h, text, bg) {
  const mat = new THREE.MeshBasicMaterial({ map: createSignTexture(text, bg) });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  sign.position.set(x, y, z);
  const back = sign.clone(); back.rotation.y = Math.PI;
  const g = chunkForPos(x, z); g.add(sign, back);
}

// 1. CENTRAL SERVICES (Safely set back from roads so car never hits them!)
addBox(55, 8, -55, 26, 16, 20, 0xf8fafc);
addBox(55, 2.5, -42, 12, 5, 6, 0xe2e8f0, false);
addBox(55, 12, -44.5, 1.5, 5, 0.7, 0xef4444, false);
addBox(55, 12, -44.5, 5, 1.5, 0.7, 0xef4444, false);
addSignBoard(55, 18.2, -43, 16, 3.2, 'CITY HOSPITAL', '#dc2626');

addBox(-55, 6.5, 55, 26, 13, 20, 0xfef3c7);
addBox(-55, 14, 55, 27, 2, 21, 0x1e3a8a, false);
addSignBoard(-55, 16.5, 43, 16, 3.2, 'POLICE STATION', '#1d4ed8');

addBox(-55, 5.5, -55, 20, 1.2, 14, 0xf97316, false);
addBox(-63, 2.75, -60, 0.9, 5.5, 0.9, 0xe2e8f0);
addBox(-47, 2.75, -60, 0.9, 5.5, 0.9, 0xe2e8f0);
addSignBoard(-55, 7.5, -46, 15, 2.6, 'PETROL PUMP', '#ea580c');

addBox(55, 4.5, 55, 22, 9, 18, 0x475569);
addBox(55, 2.2, 45.8, 12, 4.4, 0.4, 0x0f172a, false);
addSignBoard(55, 11, 45, 14, 2.6, 'CAR GARAGE', '#15803d');

// 2. DOWNTOWN SKYSCRAPERS
const glassPalette = ['#334155', '#1e3a8a', '#0f766e', '#475569', '#52525b'];
[[115, -135, 28, 62, 24], [-115, -135, 28, 72, 24], [115, 135, 28, 48, 24], [-115, 135, 28, 56, 24],
 [165, -55, 26, 44, 22], [-165, -55, 26, 50, 22]].forEach(([x, z, w, h, d], i) => {
  const mat = new THREE.MeshStandardMaterial({ map: createBuildingTexture(glassPalette[i % glassPalette.length], '#38bdf8'), roughness: 0.35 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x1e293b });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [mat, mat, roof, roof, mat, mat]);
  b.position.set(x, h / 2, z); b.castShadow = true; b.receiveShadow = true;
  chunkForPos(x, z).add(b);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
});

// 3. RESIDENTIAL HOMES (West District)
const homeColors = [0xfef3c7, 0xdbeafe, 0xfce7f3, 0xdcfce7];
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 3; col++) {
    const x = -360 + col * 52;
    const z = 70 + row * 58;
    addBox(x, 6, z, 22, 12, 18, homeColors[(row + col) % homeColors.length]);
    addBox(x, 12.6, z, 24, 1.4, 20, 0x991b1b, false);
  }
}

// 4. INDUSTRIAL FACTORIES (East District)
for (let i = 0; i < 4; i++) {
  const x = 285 + (i % 2) * 85;
  const z = -65 + Math.floor(i / 2) * 125;
  addBox(x, 7.5, z, 46, 15, 28, 0x64748b);
  addBox(x - 14, 18, z - 8, 4, 10, 4, 0x334155, false);
}
addSignBoard(325, 17, -45, 20, 3.5, 'INDUSTRIAL ZONE', '#ea580c');

// 5. AIRPORT (North-West District)
const runway = new THREE.Mesh(new THREE.PlaneGeometry(340, 36), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
runway.rotation.x = -Math.PI / 2; runway.position.set(-340, 0.06, -340); scene.add(runway);
for (let i = -140; i <= 140; i += 35) {
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  stripe.rotation.x = -Math.PI / 2; stripe.position.set(-340 + i, 0.07, -340); scene.add(stripe);
}
addBox(-340, 9, -405, 68, 18, 24, 0xe2e8f0);
addBox(-290, 22, -405, 10, 44, 10, 0xcbd5e1);
addSignBoard(-340, 20, -390, 26, 4, 'CITY AIRPORT', '#0284c7');

// 6. MOUNTAINS & FOREST (North-East District)
const mtMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.96 });
[[340, -340, 75, 110], [450, -390, 85, 135], [270, -450, 65, 95], [510, -290, 70, 105]].forEach(([x, z, r, h]) => {
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtMat);
  cone.position.set(x, h / 2, z);
  chunkForPos(x, z).add(cone);
  solidColliders.push(new THREE.Box3().setFromObject(cone));
  
});

// GTA 5 Style Tall Palm Trees lining Main Roads & Beach
function addPalmTree(x, z) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 10.5, 6), new THREE.MeshStandardMaterial({ color: 0x7c5c3e }));
  trunk.position.y = 5.25; tree.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d6a2e, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.4, 4), leafMat);
    leaf.position.y = 10.5;
    leaf.rotation.z = Math.PI / 2.5;
    leaf.rotation.y = (i / 6) * Math.PI * 2;
    leaf.translateY(1.4);
    tree.add(leaf);
  }
  tree.position.set(x, 0, z);
  chunkForPos(x, z).add(tree);
}
for (let p = -360; p <= 360; p += 90) {
  if (Math.abs(p) % 210 > 20) {
    addPalmTree(p, 18); addPalmTree(p, -18);
    addPalmTree(18, p); addPalmTree(-18, p);
  }
}
for (let x = -480; x <= 480; x += 80) addPalmTree(x, 485);

// --- Player Character ---
const playerGroup = new THREE.Group();
const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.05, 0.42), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
bodyMesh.position.y = 1.05; bodyMesh.castShadow = true;
const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshStandardMaterial({ color: 0xd9a077 }));
headMesh.position.y = 1.82; headMesh.castShadow = true;
const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.55, 0.24), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
legL.position.set(-0.18, 0.28, 0);
const legR = legL.clone(); legR.position.x = 0.18;
playerGroup.add(bodyMesh, headMesh, legL, legR);
playerGroup.position.set(0, 0, 14);
scene.add(playerGroup);

// --- Vehicles ---
const playerCar = new Vehicle(scene, './assets/models/car.glb');
playerCar.group.position.set(0, 0, 4);

const policeCar = new THREE.Group();
const pBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 4.4), new THREE.MeshStandardMaterial({ color: 0x1e3a8a }));
pBody.position.y = 0.85; policeCar.add(pBody);
const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
sirenL.position.set(-0.4, 1.55, 0);
const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
sirenR.position.set(0.4, 1.55, 0);
policeCar.add(sirenL, sirenR);
policeCar.position.set(-90, 0, -4);
scene.add(policeCar);

const trafficCar1 = new Vehicle(scene, null); trafficCar1.group.position.set(-30, 0, 5);
const trafficCar2 = new Vehicle(scene, null); trafficCar2.group.position.set(55, 0, -5);
function attachVehicleSprite(vehicle, url) {
  const tex = loadFrontSpriteTexture(url, 0, 1 / 3);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(3.2, 2.5, 1); sprite.position.y = 1.25;
  if (vehicle.fallbackMesh) vehicle.group.remove(vehicle.fallbackMesh);
  vehicle.group.add(sprite);
}
attachVehicleSprite(trafficCar1, './assets/sprites/auto-rickshaw.png');
attachVehicleSprite(trafficCar2, './assets/sprites/hatchback.png');

const vehicleLoader = new GLTFLoader();
const trafficCars = [];
const solidColliders = []; // Pahad, Buildings, Traffic Lights ke liye


// Helper: Kisi bhi GLB model ko exact real-world size (targetLength) par auto-scale karne ke liye
function normalizeVehicle(model, targetLength = 4.6) {
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 0) {
    const s = targetLength / maxDim;
    model.scale.set(s, s, s);
  }

  // Zameen par bilkul sahi tikane ke liye (tyres road ko chhuein, hawa ya zameen mein na dhasein)
  model.updateMatrixWorld(true);
  const newBox = new THREE.Box3().setFromObject(model);
  model.position.y -= newBox.min.y;
}

// 1. Heavy VIP Cars (Sirf 1-1 spawn hongi)
const vipCars = [
  { path: './assets/models/bmw_e34_stance_style.glb', name: 'BMW E34', pos: [12, 0, 18], targetLength: 4.8, maxSpeed: 68 },
  { path: './assets/models/2020_audi_rs6_avant (1).glb', name: 'Audi RS6', pos: [-12, 0, 18], targetLength: 4.9, maxSpeed: 74 }
];

vipCars.forEach((vip) => {
  vehicleLoader.load(vip.path, (gltf) => {
    const car = gltf.scene;
    normalizeVehicle(car, vip.targetLength);
    car.position.x = vip.pos[0];
    car.position.z = vip.pos[2];

    car.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = false;
        node.receiveShadow = true;
      }
    });
    car.userData = {
      type: 'VIP',
      name: vip.name,
      speed: 0,
      maxSpeed: vip.maxSpeed,
      hijacked: false,
      isStatic: true
    };
    scene.add(car);
    trafficCars.push(car);
  });
});

// 2. Lightweight Traffic Cars (Poore city mein chalengi)
const trafficModels = [
  { path: './assets/models/police-car.glb', type: 'POLICE', count: 8, speed: 15, maxSpeed: 60, targetLength: 4.6 },
  { path: './assets/models/taxi.glb', type: 'TAXI', count: 10, speed: 12, maxSpeed: 50, targetLength: 4.5 },
  { path: './assets/models/suv.glb', type: 'SUV', count: 10, speed: 11, maxSpeed: 48, targetLength: 4.8 },
  { path: './assets/models/ambulance.glb', type: 'AMBULANCE', count: 4, speed: 14, maxSpeed: 55, targetLength: 5.5 },
  { path: './assets/models/bus.glb', type: 'BUS', count: 4, speed: 8, maxSpeed: 38, targetLength: 9.0 }
];

let spawnIndex = 0;
trafficModels.forEach((m) => {
  vehicleLoader.load(m.path, (gltf) => {
    const baseCar = gltf.scene;
    normalizeVehicle(baseCar, m.targetLength);
    const groundY = baseCar.position.y;

    for (let i = 0; i < m.count; i++) {
      const car = baseCar.clone(true);

      const roadCoord = ROAD_COORDS[spawnIndex % ROAD_COORDS.length];
      const isHorizontal = spawnIndex % 2 === 0;
      const laneOffset = i % 2 === 0 ? 5 : -5;
      const dir = i % 2 === 0 ? 1 : -1;

      if (isHorizontal) {
        car.position.set(-600 + ((spawnIndex * 95) % 1200), groundY, roadCoord + laneOffset);
        car.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        car.position.set(roadCoord + laneOffset, groundY, -600 + ((spawnIndex * 95) % 1200));
        car.rotation.y = dir === 1 ? 0 : Math.PI;
      }

      car.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = false;
        }
      });

      car.userData = {
        type: m.type,
        speed: m.speed + (i % 3) * 1.2,
        maxSpeed: m.maxSpeed,
        dir,
        axis: isHorizontal ? 'x' : 'z',
        hijacked: false,
        isStatic: false
      };

      scene.add(car);
      trafficCars.push(car);
      spawnIndex++;
    }
  });
});

const npcManager = new NPCManager(scene, eventBus, colliders);

// --- Game State ---
let gameStarted = false;
let isPaused = false;
let inCar = false;
let activeCar = playerCar.group;
// --- Driveable Hills (Off-road Terrain) ---
function getTerrainHeight(x, z) {
  // Sirf city ke bahar (radius > 430) smooth pahadiyan banengi, city flat rahegi
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter < 430) return 0;
  const blend = THREE.MathUtils.clamp((distFromCenter - 430) / 140, 0, 1);
  const wave =
    Math.sin(x * 0.012) * Math.cos(z * 0.012) * 14 +
    Math.sin((x + z) * 0.025) * 5 +
    8;
  return Math.max(0, wave * blend);
}

// 3D Off-road Hill Terrain Mesh (Halka aur smooth FPS)
const hillGeo = new THREE.PlaneGeometry(1400, 1400, 48, 48);
hillGeo.rotateX(-Math.PI / 2);
const hillPos = hillGeo.attributes.position;
for (let i = 0; i < hillPos.count; i++) {
  const vx = hillPos.getX(i);
  const vz = hillPos.getZ(i);
  hillPos.setY(i, getTerrainHeight(vx, vz) - 0.15); // road ke neeche seamless blend
}
hillGeo.computeVertexNormals();
const hillMat = new THREE.MeshStandardMaterial({
  color: 0x3f6212,
  roughness: 0.95,
  metalness: 0.05
});
const hillMesh = new THREE.Mesh(hillGeo, hillMat);
hillMesh.receiveShadow = true;
scene.add(hillMesh);

let health = 100;
let carHealth = 100;
let money = 500;
let wantedLevel = 0;
let playerVelY = 0;
let camMode = 0;
let destination = null;

function updateWantedUI() {
  const stars = Math.floor(wantedLevel);
  wantedStars.innerHTML = Array.from({ length: 5 }, (_, i) => i < stars ? '<span class="active-star">★</span>' : '★').join(' ');
}

function respawnAtHospital(msg = 'Respawned at City Hospital') {
  health = 100; carHealth = 100; wantedLevel = 0; updateWantedUI();
  setMode(false);
  playerGroup.position.set(LOCATIONS.hospital.x, 0, LOCATIONS.hospital.z + 24);
  showToast(msg);
}

eventBus.on('crime_committed', ({ severity }) => {
  wantedLevel = Math.min(5, wantedLevel + (severity >= 40 ? 1 : 0.5));
  money += 150; moneyDisplay.textContent = `₹ ${money}`;
  updateWantedUI(); showToast('Wanted level increased!');
});

// --- Controls ---
const input = { forward: false, backward: false, left: false, right: false, sprint: false, handbrake: false };
const joy = { x: 0, y: 0, active: false };

function setMode(driving) {
  inCar = driving;
  playerGroup.visible = !driving;
  walkingControls.classList.toggle('hidden', driving);
  drivingControls.classList.toggle('hidden', !driving);
  carHealthWrap.classList.toggle('hidden', !driving);
  enterCarBtn.classList.add('hidden');
}
function toggleCar() {
  if (!inCar) {
    if (playerGroup.position.distanceTo(playerCar.group.position) < 6.5) setMode(true);
  } else {
    playerGroup.position.copy(playerCar.group.position).add(new THREE.Vector3(2.8, 0, 0));
    setMode(false);
  }
}
function doJump() { if (!inCar && playerGroup.position.y <= 0.05) playerVelY = 7.8; }
function doFight() {
  if (inCar) return;
  for (const npc of npcManager.npcs) {
    if (npc.state === 'down') continue;
    if (npc.group.position.distanceTo(playerGroup.position) < 3.4) { npcManager.damageNPC(npc, 25, playerGroup.position); break; }
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.forward = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.backward = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.right = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = true;
  if (e.code === 'Space') { if (inCar) input.handbrake = true; else doJump(); }
  if (e.code === 'KeyE') toggleCar();
  if (e.code === 'KeyF') doFight();
  if (e.code === 'KeyM') { mapOverlay.classList.toggle('active'); drawFullMap(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.forward = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.backward = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.right = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = false;
  if (e.code === 'Space') input.handbrake = false;
});

function bindHold(id, key) {
  const el = document.getElementById(id); if (!el) return;
  const on = (e) => { e.preventDefault(); input[key] = true; };
  const off = (e) => { e.preventDefault(); input[key] = false; };
  el.addEventListener('touchstart', on, { passive: false }); el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('mousedown', on); el.addEventListener('mouseup', off); el.addEventListener('mouseleave', off);
}
bindHold('btn-sprint', 'sprint'); bindHold('btn-gas', 'forward'); bindHold('btn-brake', 'backward');
bindHold('btn-steer-left', 'left'); bindHold('btn-steer-right', 'right'); bindHold('btn-handbrake', 'handbrake');
document.getElementById('btn-jump')?.addEventListener('click', doJump);
document.getElementById('btn-fight')?.addEventListener('click', doFight);
document.getElementById('btn-exit-car')?.addEventListener('click', toggleCar);
enterCarBtn?.addEventListener('click', toggleCar);
document.getElementById('btn-cam')?.addEventListener('click', () => { camMode = (camMode + 1) % 3; });

document.getElementById('pause-btn')?.addEventListener('click', () => { isPaused = true; pauseMenu.classList.add('active'); });
document.getElementById('resume-btn')?.addEventListener('click', () => { isPaused = false; pauseMenu.classList.remove('active'); });
document.getElementById('respawn-btn')?.addEventListener('click', () => { isPaused = false; pauseMenu.classList.remove('active'); respawnAtHospital(); });
const openMap = () => { mapOverlay.classList.add('active'); drawFullMap(); };
document.getElementById('map-btn')?.addEventListener('click', openMap);
document.getElementById('minimap-tap')?.addEventListener('click', openMap);
document.getElementById('close-map-btn')?.addEventListener('click', () => mapOverlay.classList.remove('active'));
document.getElementById('clear-route-btn')?.addEventListener('click', () => { destination = null; drawFullMap(); });

// Joystick
const joyBase = document.getElementById('joystick-base');
const joyStick = document.getElementById('joystick-stick');
function moveJoy(cx, cy) {
  const r = joyBase.getBoundingClientRect();
  const mx = r.width * 0.36;
  let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
  const dist = Math.hypot(dx, dy);
  if (dist > mx) { dx = (dx / dist) * mx; dy = (dy / dist) * mx; }
  joyStick.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joy.x = dx / mx; joy.y = dy / mx;
}
joyBase?.addEventListener('touchstart', (e) => { e.preventDefault(); joy.active = true; moveJoy(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
joyBase?.addEventListener('touchmove', (e) => { e.preventDefault(); if (joy.active) moveJoy(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
joyBase?.addEventListener('touchend', () => { joy.active = false; joy.x = 0; joy.y = 0; joyStick.style.transform = 'translate(-50%, -50%)'; });

// Full Map
fullMapCanvas?.addEventListener('click', (e) => {
  const rect = fullMapCanvas.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width;
  const ny = (e.clientY - rect.top) / rect.height;
  destination = { x: (nx - 0.5) * 1400, z: (ny - 0.5) * 1400 };
  drawFullMap(); showToast('Route set on map!');
});

function drawFullMap() {
  const w = fullMapCanvas.width, h = fullMapCanvas.height;
  fullMapCtx.fillStyle = '#0f172a'; fullMapCtx.fillRect(0, 0, w, h);
  const toX = (x) => ((x + 700) / 1400) * w;
  const toY = (z) => ((z + 700) / 1400) * h;

  fullMapCtx.fillStyle = '#0284c7'; fullMapCtx.fillRect(0, toY(540), w, h - toY(540));
  fullMapCtx.fillStyle = '#e7c894'; fullMapCtx.fillRect(0, toY(470), w, toY(540) - toY(470));
  fullMapCtx.fillStyle = '#15803d'; fullMapCtx.fillRect(toX(200), toY(-520), toX(540) - toX(200), toY(-200) - toY(-520));
  fullMapCtx.fillStyle = '#64748b';
  ROAD_COORDS.forEach((c) => {
    fullMapCtx.fillRect(0, toY(c) - 3, w, 6);
    fullMapCtx.fillRect(toX(c) - 3, 0, 6, h);
  });
  Object.values(LOCATIONS).forEach((loc) => {
    fullMapCtx.fillStyle = loc.color;
    fullMapCtx.beginPath(); fullMapCtx.arc(toX(loc.x), toY(loc.z), 5, 0, Math.PI * 2); fullMapCtx.fill();
    fullMapCtx.fillStyle = '#fff'; fullMapCtx.font = 'bold 9px sans-serif';
    fullMapCtx.fillText(loc.name, toX(loc.x) + 7, toY(loc.z) + 3);
  });
  const activePos = inCar ? playerCar.group.position : playerGroup.position;
  if (destination) {
    fullMapCtx.strokeStyle = '#facc15'; fullMapCtx.lineWidth = 2.5; fullMapCtx.setLineDash([6, 4]);
    fullMapCtx.beginPath(); fullMapCtx.moveTo(toX(activePos.x), toY(activePos.z)); fullMapCtx.lineTo(toX(destination.x), toY(destination.z)); fullMapCtx.stroke();
    fullMapCtx.setLineDash([]);
  }
    minimapCtx.fillStyle = '#ff6b1a';
  minimapCtx.beginPath(); minimapCtx.arc(cx, cy, 4, 0, Math.PI * 2); minimapCtx.fill();
  
  fullMapCtx.fillStyle = '#ff6b1a';
  fullMapCtx.beginPath(); fullMapCtx.arc(toX(activePos.x), toY(activePos.z), 5.5, 0, Math.PI * 2); fullMapCtx.fill();
}

function drawMinimap(pos) {
  const w = minimapCanvas.width, h = minimapCanvas.height;
  minimapCtx.fillStyle = '#0f172a'; minimapCtx.fillRect(0, 0, w, h);
  const scale = 0.19; const cx = w / 2, cy = h / 2;
  minimapCtx.fillStyle = '#64748b';
  ROAD_COORDS.forEach((c) => {
    minimapCtx.fillRect(0, cy + (c - pos.z) * scale - 3, w, 6);
    minimapCtx.fillRect(cx + (c - pos.x) * scale - 3, 0, 6, h);
  });
  Object.values(LOCATIONS).forEach((loc) => {
    minimapCtx.fillStyle = loc.color;
    minimapCtx.beginPath(); minimapCtx.arc(cx + (loc.x - pos.x) * scale, cy + (loc.z - pos.z) * scale, 3, 0, Math.PI * 2); minimapCtx.fill();
  });
  if (destination) {
    minimapCtx.strokeStyle = '#facc15'; minimapCtx.lineWidth = 2;
    minimapCtx.beginPath(); minimapCtx.moveTo(cx, cy); minimapCtx.lineTo(cx + (destination.x - pos.x) * scale, cy + (destination.z - pos.z) * scale); minimapCtx.stroke();
  }
      
  minimapCtx.fillStyle = '#ff6b1a';
  minimapCtx.beginPath(); minimapCtx.arc(cx, cy, 4, 0, Math.PI * 2); minimapCtx.fill();
}

// --- Loading -> Menu ---
let loadPct = 0;
const loadTimer = setInterval(() => {
  loadPct = Math.min(100, loadPct + 14);
  loadingBar.style.width = `${loadPct}%`;
  loadingPercent.textContent = `${loadPct}%`;
  if (loadPct >= 100) {
    clearInterval(loadTimer);
    setTimeout(() => { loadingScreen.classList.remove('active'); mainMenu.classList.add('active'); }, 220);
  }
}, 75);

document.getElementById('play-btn').addEventListener('click', () => {
  mainMenu.classList.remove('active'); hud.classList.remove('hidden');
  gameStarted = true; enterFullscreenAndLandscape();
});

// --- Main Loop + SMOOTH FREE-ROAM CAR PHYSICS ---
const camTarget = new THREE.Vector3();
let lastTime = performance.now();
let carSpeed = 0;

function updateChunks(pos) {
  const maxDist = qualityPresets[currentQuality].chunkDist;
  chunks.forEach((g) => {
    const dist = Math.hypot(g.userData.worldX - pos.x, g.userData.worldZ - pos.z);
    g.visible = dist < maxDist;
  });
}

function resolveBuildingCollision(pos, radius) {
  for (const box of colliders) {
    const cx = THREE.MathUtils.clamp(pos.x, box.minX, box.maxX);
    const cz = THREE.MathUtils.clamp(pos.z, box.minZ, box.maxZ);
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const push = radius - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    }
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

    if (gameStarted && !isPaused) {
        const focusPos = inCar ? activeCar.position : playerGroup.position;
    trafficCars.forEach((car) => {
      if (car.userData.hijacked) { car.visible = true; return; }
      if (car.userData.axis === 'z') {
        car.position.z += car.userData.dir * car.userData.speed * dt;
        if (car.position.z > 640) car.position.z = -640;
        if (car.position.z < -640) car.position.z = 640;
      } else {
        car.position.x += car.userData.dir * car.userData.speed * dt;
        if (car.position.x > 640) car.position.x = -640;
        if (car.position.x < -640) car.position.x = 640;
      }
      // 260m se door wali cars hide (smooth FPS ke liye)
      const distSq = car.position.distanceToSquared(focusPos);
      car.visible = distSq < 67600; // 260 * 260
    });


                                  
    trafficCar1.group.position.x += 12 * dt;
    if (trafficCar1.group.position.x > 640) trafficCar1.group.position.x = -640;
    trafficCar2.group.position.x -= 14 * dt;
    if (trafficCar2.group.position.x < -640) trafficCar2.group.position.x = 640;

    const moveInput = {
      forward: input.forward || (!inCar && joy.y < -0.2),
      backward: input.backward || (!inCar && joy.y > 0.2),
      left: input.left || (!inCar && joy.x < -0.25),
      right: input.right || (!inCar && joy.x > 0.25),
      sprint: input.sprint
    };

    if (inCar) {
      const maxSpeed = 48;
      if (moveInput.forward) carSpeed = Math.min(maxSpeed, carSpeed + 26 * dt);
      else if (moveInput.backward) carSpeed = Math.max(-18, carSpeed - 28 * dt);
      else carSpeed *= Math.pow(0.28, dt);

      if (input.handbrake) carSpeed *= Math.pow(0.06, dt);

      if (Math.abs(carSpeed) > 0.5) {
        const steerDir = carSpeed >= 0 ? 1 : -1;
        const steerAmt = ((moveInput.left ? 1 : 0) - (moveInput.right ? 1 : 0)) * 1.65 * steerDir;
        playerCar.group.rotation.y += steerAmt * dt;
      }

      const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerCar.group.rotation.y);
      playerCar.group.position.x = THREE.MathUtils.clamp(playerCar.group.position.x + fwd.x * carSpeed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      playerCar.group.position.z = THREE.MathUtils.clamp(playerCar.group.position.z + fwd.z * carSpeed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      resolveBuildingCollision(playerCar.group.position, 2.2);
      // 1. Traffic Cars & Bus se collision (aar-paar na nikle)
for (let i = 0; i < trafficCars.length; i++) {
  const other = trafficCars[i];
  const dx = playerCar.group.position.x - other.position.x;
  const dz = playerCar.group.position.z - other.position.z;
  const dist = Math.hypot(dx, dz);
  const minDist = other.userData?.type === 'BUS' ? 5.8 : 4.0;
  if (dist > 0.001 && dist < minDist) {
    const push = minDist - dist;
    playerCar.group.position.x += (dx / dist) * push * 0.7;
    playerCar.group.position.z += (dz / dist) * push * 0.7;
    carSpeed *= 0.25;
  }
}

// 2. Pahad (solidColliders) se collision
const pCarBox = new THREE.Box3().setFromObject(playerCar.group).expandByScalar(-0.2);
for (let i = 0; i < solidColliders.length; i++) {
  if (pCarBox.intersectsBox(solidColliders[i])) {
    if (playerCar.group.userData.lastSafePos) {
      playerCar.group.position.copy(playerCar.group.userData.lastSafePos);
    }
    carSpeed *= -0.2;
    break;
  }
}
playerCar.group.userData.lastSafePos = playerCar.group.position.clone();

      const groundY = getTerrainHeight(playerCar.group.position.x, playerCar.group.position.z);
playerCar.group.position.y = THREE.MathUtils.lerp(playerCar.group.position.y, groundY, 0.2);
      

      speedValue.textContent = Math.round(Math.abs(carSpeed) * 2.8);
      carHealthBar.style.width = `${carHealth}%`;
    } else {
      const turn = (moveInput.left ? 1 : 0) - (moveInput.right ? 1 : 0);
      const moveZ = (moveInput.forward ? 1 : 0) - (moveInput.backward ? 1 : 0);
      playerGroup.rotation.y += turn * 2.8 * dt;
      const speed = moveInput.sprint ? 12 : 7;
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
      playerGroup.position.x = THREE.MathUtils.clamp(playerGroup.position.x + dir.x * moveZ * speed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      playerGroup.position.z = THREE.MathUtils.clamp(playerGroup.position.z + dir.z * moveZ * speed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      resolveBuildingCollision(playerGroup.position, 0.8);
      playerVelY -= 20 * dt;
      const pGroundY = getTerrainHeight(playerGroup.position.x, playerGroup.position.z);
playerGroup.position.y = Math.max(pGroundY, playerGroup.position.y + playerVelY * dt);
if (playerGroup.position.y === pGroundY) playerVelY = 0;
      

      const nearCar = playerGroup.position.distanceTo(playerCar.group.position) < 6.5;
      enterCarBtn.classList.toggle('hidden', !nearCar);
    }

    const activeObj = inCar ? playerCar.group : playerGroup;
    updateChunks(activeObj.position);

    if (wantedLevel > 0) {
      const toPlayer = activeObj.position.clone().sub(policeCar.position);
      const dist = toPlayer.length();
      toPlayer.normalize();
      policeCar.position.addScaledVector(toPlayer, 13 * dt);
      policeCar.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
      if (dist < 4.2) {
        health -= 16 * dt;
        if (health <= 0) respawnAtHospital('BUSTED! Respawned at Hospital');
      }
      wantedLevel = Math.max(0, wantedLevel - 0.03 * dt);
      updateWantedUI();
    } else {
      policeCar.position.x += 8 * dt;
      if (policeCar.position.x > 420) policeCar.position.x = -420;
      policeCar.rotation.y = Math.PI / 2;
    }

    npcManager.update(dt, activeObj.position, wantedLevel > 0);
    healthBar.style.width = `${Math.max(0, health)}%`;
    drawMinimap(activeObj.position);

    const camDist = inCar ? (camMode === 0 ? 11.5 : camMode === 1 ? 7.2 : 20) : 8.2;
    const camHeight = inCar ? (camMode === 2 ? 16 : 5.4) : 4.2;
    const camOffset = new THREE.Vector3(0, camHeight, -camDist).applyAxisAngle(new THREE.Vector3(0, 1, 0), activeObj.rotation.y);
    camera.position.lerp(activeObj.position.clone().add(camOffset), 0.12);
    camTarget.lerp(new THREE.Vector3(activeObj.position.x, activeObj.position.y + 1.5, activeObj.position.z), 0.15);
    camera.lookAt(camTarget);
  } else if (!gameStarted) {
    const t = now * 0.00022;
    camera.position.set(Math.cos(t) * 58, 22, Math.sin(t) * 58);
    camera.lookAt(0, 4, 0);
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  checkOrientation();
});
window.addEventListener('orientationchange', checkOrientation);
