import * as THREE from 'three';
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

// --- Graphics Presets ---
let currentQuality = 'medium';
const qualityPresets = {
  low: { pixelRatio: 0.75, shadows: false, fogDensity: 0.0042, shadowSize: 512, chunkDist: 280, label: 'LOW' },
  medium: { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25), shadows: true, fogDensity: 0.0028, shadowSize: 1024, chunkDist: 420, label: 'MED' },
  high: { pixelRatio: Math.min(window.devicePixelRatio || 1, 2), shadows: true, fogDensity: 0.0020, shadowSize: 2048, label: 'HIGH', chunkDist: 620 }
};

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.FogExp2(0xc8e4f5, qualityPresets.medium.fogDensity);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 720);

const hemiLight = new THREE.HemisphereLight(0xffffff, 0x7d7468, 0.95);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.45);
sunLight.position.set(160, 260, 120);
sunLight.castShadow = true;
const sd = 220;
sunLight.shadow.camera.left = -sd;
sunLight.shadow.camera.right = sd;
sunLight.shadow.camera.top = sd;
sunLight.shadow.camera.bottom = -sd;
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 650;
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

// --- Texture Generators ---
function createRoadTexture(isVertical = false) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#383d44'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#eab308';
  if (isVertical) { ctx.fillRect(121, 0, 4, 256); ctx.fillRect(131, 0, 4, 256); }
  else { ctx.fillRect(0, 121, 256, 4); ctx.fillRect(0, 131, 256, 4); }
  ctx.fillStyle = '#e5e7eb';
  if (isVertical) { ctx.fillRect(8, 0, 4, 256); ctx.fillRect(244, 0, 4, 256); }
  else { ctx.fillRect(0, 8, 256, 4); ctx.fillRect(0, 244, 256, 4); }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(isVertical ? 1 : 50, isVertical ? 50 : 1);
  return tex;
}

function createSignTexture(text, bg, fg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = fg; ctx.font = 'bold 50px sans-serif';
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
      ctx.fillStyle = 'rgba(147,197,253,0.34)';
      ctx.fillRect(20 + col * 58, 22 + r * 46, 16, 24);
    }
  }
  ctx.fillStyle = accentColor; ctx.fillRect(0, 240, 256, 16);
  return new THREE.CanvasTexture(c);
}

// --- LARGE 5X EXPANDED OPEN WORLD (±700 = 1400 x 1400) ---
const WORLD_LIMIT = 670;
const ROAD_COORDS = [-420, -210, 0, 210, 420];
const colliders = [];
const chunks = new Map(); // Chunk-based visibility culling

function getChunk(cx, cz) {
  const key = `${cx},${cz}`;
  if (!chunks.has(key)) {
    const g = new THREE.Group();
    g.userData = { cx, cz, worldX: cx * 200, worldZ: cz * 200 };
    scene.add(g);
    chunks.set(key, g);
  }
  return chunks.get(key);
}
function chunkForPos(x, z) {
  return getChunk(Math.round(x / 200), Math.round(z / 200));
}

// Base Terrain
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1500, 1500),
  new THREE.MeshStandardMaterial({ color: 0xbeb59f, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Interconnected Highways across all 8 Districts
const roadMatH = new THREE.MeshStandardMaterial({ map: createRoadTexture(false), roughness: 0.85 });
const roadMatV = new THREE.MeshStandardMaterial({ map: createRoadTexture(true), roughness: 0.85 });
ROAD_COORDS.forEach((coord) => {
  const rH = new THREE.Mesh(new THREE.PlaneGeometry(1380, 18), roadMatH);
  rH.rotation.x = -Math.PI / 2; rH.position.set(0, 0.02, coord); rH.receiveShadow = true;
  scene.add(rH);

  const rV = new THREE.Mesh(new THREE.PlaneGeometry(18, 1380), roadMatV);
  rV.rotation.x = -Math.PI / 2; rV.position.set(coord, 0.03, 0); rV.receiveShadow = true;
  scene.add(rV);
});

// Railway Track (East-West at z = -105)
const railBed = new THREE.Mesh(new THREE.PlaneGeometry(1360, 8), new THREE.MeshStandardMaterial({ color: 0x52525b }));
railBed.rotation.x = -Math.PI / 2; railBed.position.set(0, 0.04, -105); scene.add(railBed);
const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7 });
[-2, 2].forEach((offset) => {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1360, 0.25, 0.3), railMat);
  rail.position.set(0, 0.14, -105 + offset); scene.add(rail);
});

// Elevated Highway Bridge (North at z = -260)
const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(520, 1.8, 20), new THREE.MeshStandardMaterial({ color: 0x475569 }));
bridgeDeck.position.set(0, 8.5, -260); scene.add(bridgeDeck);
[-200, -100, 0, 100, 200].forEach((px) => {
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(4, 8.5, 14), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
  pillar.position.set(px, 4.25, -260); scene.add(pillar);
});

// Beach & Ocean (South side z > 510)
const beach = new THREE.Mesh(new THREE.PlaneGeometry(1500, 120), new THREE.MeshStandardMaterial({ color: 0xe7c894, roughness: 1 }));
beach.rotation.x = -Math.PI / 2; beach.position.set(0, 0.05, 530); scene.add(beach);
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1800, 420), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.2 }));
ocean.rotation.x = -Math.PI / 2; ocean.position.set(0, -0.3, 760); scene.add(ocean);

// Map & Respawn Locations
const LOCATIONS = {
  hospital: { name: 'HOSPITAL', x: 40, z: -40, color: '#ef4444' },
  police: { name: 'POLICE', x: -40, z: 40, color: '#3b82f6' },
  petrol1: { name: 'PETROL', x: -40, z: -40, color: '#f59e0b' },
  garage: { name: 'GARAGE', x: 40, z: 40, color: '#22c55e' },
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

// 1. CENTRAL SERVICES (Hospital, Police, Petrol Pump, Garage)
addBox(40, 8, -40, 24, 16, 18, 0xf1f5f9);
addBox(40, 2.5, -28, 12, 5, 6, 0xe2e8f0, false);
addBox(40, 12, -30.5, 1.5, 5, 0.7, 0xef4444, false);
addBox(40, 12, -30.5, 5, 1.5, 0.7, 0xef4444, false);
addSignBoard(40, 18, -30, 15, 3, 'CITY HOSPITAL', '#dc2626');
addBox(40, 1.2, -20, 2.6, 2.3, 5.5, 0xffffff, false);

addBox(-40, 6.5, 40, 24, 13, 18, 0xfef3c7);
addBox(-40, 14, 40, 25, 2, 19, 0x1e3a8a, false);
addSignBoard(-40, 16.2, 30, 15, 3, 'POLICE STATION', '#1d4ed8');

addBox(-40, 5.5, -40, 20, 1.2, 14, 0xf97316, false);
addBox(-48, 2.75, -45, 0.9, 5.5, 0.9, 0xe2e8f0);
addBox(-32, 2.75, -45, 0.9, 5.5, 0.9, 0xe2e8f0);
addBox(-43, 1.1, -40, 1.2, 2.2, 1, 0xef4444);
addBox(-37, 1.1, -40, 1.2, 2.2, 1, 0x2563eb);
addSignBoard(-40, 7.3, -32, 14, 2.5, 'PETROL PUMP', '#ea580c');

addBox(40, 4.5, 40, 20, 9, 16, 0x475569);
addBox(40, 2.2, 31.8, 12, 4.4, 0.4, 0x0f172a, false);
addSignBoard(40, 10.8, 32, 14, 2.5, 'CAR GARAGE', '#15803d');

// 2. DOWNTOWN SKYSCRAPERS
const glassPalette = ['#334155', '#1e3a8a', '#0f766e', '#475569'];
[[110, -130, 26, 58, 24], [-110, -130, 26, 68, 24], [110, 130, 28, 46, 24], [-110, 130, 26, 54, 24],
 [165, -45, 24, 42, 22], [-165, -45, 24, 48, 22]].forEach(([x, z, w, h, d], i) => {
  const mat = new THREE.MeshStandardMaterial({ map: createBuildingTexture(glassPalette[i % glassPalette.length], '#38bdf8'), roughness: 0.4 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x1e293b });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [mat, mat, roof, roof, mat, mat]);
  b.position.set(x, h / 2, z); b.castShadow = true; b.receiveShadow = true;
  chunkForPos(x, z).add(b);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
});

// 3. RESIDENTIAL HOMES & APARTMENTS (West District)
const homeColors = [0xfef3c7, 0xdbeafe, 0xfce7f3, 0xdcfce7];
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 3; col++) {
    const x = -360 + col * 52;
    const z = 70 + row * 58;
    addBox(x, 6, z, 22, 12, 18, homeColors[(row + col) % homeColors.length]);
    addBox(x, 12.6, z, 24, 1.4, 20, 0x991b1b, false);
  }
}

// 4. INDUSTRIAL FACTORIES & WAREHOUSES (East District)
for (let i = 0; i < 4; i++) {
  const x = 280 + (i % 2) * 85;
  const z = -60 + Math.floor(i / 2) * 120;
  addBox(x, 7.5, z, 46, 15, 28, 0x64748b);
  addBox(x - 14, 18, z - 8, 4, 10, 4, 0x334155, false); // Chimney
}
addSignBoard(320, 17, -45, 20, 3.5, 'INDUSTRIAL ZONE', '#ea580c');

// 5. AIRPORT (North-West District)
const runway = new THREE.Mesh(new THREE.PlaneGeometry(340, 36), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
runway.rotation.x = -Math.PI / 2; runway.position.set(-340, 0.06, -340); scene.add(runway);
for (let i = -140; i <= 140; i += 35) {
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  stripe.rotation.x = -Math.PI / 2; stripe.position.set(-340 + i, 0.07, -340); scene.add(stripe);
}
addBox(-340, 9, -400, 68, 18, 24, 0xe2e8f0);
addBox(-290, 22, -400, 10, 44, 10, 0xcbd5e1); // Control tower
addSignBoard(-340, 20, -386, 26, 4, 'CITY AIRPORT', '#0284c7');

// 6. MOUNTAINS & FOREST (North-East District)
const mtMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.96 });
const grassMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.95 });
[[340, -340, 75, 110], [450, -390, 85, 135], [270, -450, 65, 95], [510, -290, 70, 105]].forEach(([x, z, r, h]) => {
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtMat);
  cone.position.set(x, h / 2, z);
  chunkForPos(x, z).add(cone);
});
const forestZone = new THREE.Mesh(new THREE.PlaneGeometry(360, 320), grassMat);
forestZone.rotation.x = -Math.PI / 2; forestZone.position.set(360, 0.04, -360); scene.add(forestZone);

// Trees (Instanced-feel lightweight palms across Beach & Forest)
function addPalmTree(x, z) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 7, 5), new THREE.MeshStandardMaterial({ color: 0x7c5c3e }));
  trunk.position.y = 3.5; tree.add(trunk);
  const top = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.2, 5), new THREE.MeshStandardMaterial({ color: 0x16a34a }));
  top.position.y = 7.6; tree.add(top);
  tree.position.set(x, 0, z);
  chunkForPos(x, z).add(tree);
}
for (let x = -480; x <= 480; x += 75) addPalmTree(x, 485);
for (let i = 0; i < 18; i++) addPalmTree(260 + (i % 6) * 42, -260 - Math.floor(i / 6) * 48);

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
playerCar.group.position.set(8, 0, 0);

const policeCar = new THREE.Group();
const pBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 4.4), new THREE.MeshStandardMaterial({ color: 0x1e3a8a }));
pBody.position.y = 0.85; policeCar.add(pBody);
const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
sirenL.position.set(-0.4, 1.55, 0);
const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
sirenR.position.set(0.4, 1.55, 0);
policeCar.add(sirenL, sirenR);
policeCar.position.set(-80, 0, 0);
scene.add(policeCar);

const trafficCar1 = new Vehicle(scene, null); trafficCar1.group.position.set(-20, 0, 4);
const trafficCar2 = new Vehicle(scene, null); trafficCar2.group.position.set(45, 0, -4);
function attachVehicleSprite(vehicle, url) {
  const tex = loadFrontSpriteTexture(url, 0, 1 / 3);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(3.2, 2.5, 1); sprite.position.y = 1.25;
  if (vehicle.fallbackMesh) vehicle.group.remove(vehicle.fallbackMesh);
  vehicle.group.add(sprite);
}
attachVehicleSprite(trafficCar1, './assets/sprites/auto-rickshaw.png');
attachVehicleSprite(trafficCar2, './assets/sprites/hatchback.png');

const npcManager = new NPCManager(scene, eventBus, colliders);

// --- Game State ---
let gameStarted = false;
let isPaused = false;
let inCar = false;
let health = 100;
let carHealth = 100;
let money = 500;
let wantedLevel = 0;
let playerVelY = 0;
let camMode = 0;
let destination = null;
let mapZoom = 1;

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
    if (playerGroup.position.distanceTo(playerCar.group.position) < 6) setMode(true);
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

// Full Interactive Map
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

  // Beach & Ocean
  fullMapCtx.fillStyle = '#0284c7'; fullMapCtx.fillRect(0, toY(540), w, h - toY(540));
  fullMapCtx.fillStyle = '#e7c894'; fullMapCtx.fillRect(0, toY(470), w, toY(540) - toY(470));
  // Forest
  fullMapCtx.fillStyle = '#15803d'; fullMapCtx.fillRect(toX(200), toY(-520), toX(540) - toX(200), toY(-200) - toY(-520));
  // Roads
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

// --- Main Loop + Chunk Culling ---
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function updateChunks(pos) {
  const maxDist = qualityPresets[currentQuality].chunkDist;
  chunks.forEach((g) => {
    const dist = Math.hypot(g.userData.worldX - pos.x, g.userData.worldZ - pos.z);
    g.visible = dist < maxDist;
  });
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (gameStarted && !isPaused) {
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
      playerCar.update(dt, moveInput, colliders);
      playerCar.group.position.x = THREE.MathUtils.clamp(playerCar.group.position.x, -WORLD_LIMIT, WORLD_LIMIT);
      playerCar.group.position.z = THREE.MathUtils.clamp(playerCar.group.position.z, -WORLD_LIMIT, WORLD_LIMIT);
      speedValue.textContent = input.handbrake ? Math.max(0, playerCar.getSpeedKMH() - 4) : playerCar.getSpeedKMH();
      carHealthBar.style.width = `${carHealth}%`;
    } else {
      const turn = (moveInput.left ? 1 : 0) - (moveInput.right ? 1 : 0);
      const moveZ = (moveInput.forward ? 1 : 0) - (moveInput.backward ? 1 : 0);
      playerGroup.rotation.y += turn * 2.8 * dt;
      const speed = moveInput.sprint ? 12 : 7;
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
      playerGroup.position.x = THREE.MathUtils.clamp(playerGroup.position.x + dir.x * moveZ * speed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      playerGroup.position.z = THREE.MathUtils.clamp(playerGroup.position.z + dir.z * moveZ * speed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      playerVelY -= 20 * dt;
      playerGroup.position.y = Math.max(0, playerGroup.position.y + playerVelY * dt);
      if (playerGroup.position.y === 0) playerVelY = 0;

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
