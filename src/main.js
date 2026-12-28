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
  low: { pixelRatio: 0.75, shadows: false, fogDensity: 0.006, shadowSize: 512, label: 'LOW' },
  medium: { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25), shadows: true, fogDensity: 0.0042, shadowSize: 1024, label: 'MED' },
  high: { pixelRatio: Math.min(window.devicePixelRatio || 1, 2), shadows: true, fogDensity: 0.0032, shadowSize: 2048, label: 'HIGH' }
};

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.FogExp2(0xc8e4f5, qualityPresets.medium.fogDensity);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 360);

const hemiLight = new THREE.HemisphereLight(0xffffff, 0x7d7468, 0.95);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.45);
sunLight.position.set(80, 130, 60);
sunLight.castShadow = true;
const d = 130;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 320;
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

// --- Toast Helper ---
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

// --- Canvas Texture Generators ---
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
  tex.repeat.set(isVertical ? 1 : 16, isVertical ? 16 : 1);
  return tex;
}

function createSignTexture(text, bg, fg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = fg; ctx.font = 'bold 54px sans-serif';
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
      ctx.fillStyle = 'rgba(147,197,253,0.32)';
      ctx.fillRect(20 + col * 58, 22 + r * 46, 16, 24);
    }
  }
  ctx.fillStyle = accentColor; ctx.fillRect(0, 240, 256, 16);
  return new THREE.CanvasTexture(c);
}

// --- Open World City Grid ---
const WORLD_LIMIT = 140;
const ROAD_COORDS = [-60, 0, 60];
const colliders = [];

// Ground
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(320, 320),
  new THREE.MeshStandardMaterial({ color: 0xbfb7a4, roughness: 0.94 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Interconnected Roads & Highway
const roadMatH = new THREE.MeshStandardMaterial({ map: createRoadTexture(false), roughness: 0.85 });
const roadMatV = new THREE.MeshStandardMaterial({ map: createRoadTexture(true), roughness: 0.85 });
ROAD_COORDS.forEach((coord) => {
  const rH = new THREE.Mesh(new THREE.PlaneGeometry(290, 14), roadMatH);
  rH.rotation.x = -Math.PI / 2;
  rH.position.set(0, 0.02, coord);
  rH.receiveShadow = true;
  scene.add(rH);

  const rV = new THREE.Mesh(new THREE.PlaneGeometry(14, 290), roadMatV);
  rV.rotation.x = -Math.PI / 2;
  rV.position.set(coord, 0.03, 0);
  rV.receiveShadow = true;
  scene.add(rV);
});

// Overpass Bridge Visual along North Highway (z = -112)
const bridgeDeck = new THREE.Mesh(
  new THREE.BoxGeometry(260, 1.4, 16),
  new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 })
);
bridgeDeck.position.set(0, 6.5, -112);
scene.add(bridgeDeck);
[-90, -30, 30, 90].forEach((px) => {
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(3, 6.5, 12), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
  pillar.position.set(px, 3.25, -112);
  scene.add(pillar);
});

// Locations for Map & Respawn
const LOCATIONS = {
  hospital: { name: 'HOSPITAL', x: 30, z: -30, color: '#ef4444' },
  police: { name: 'POLICE', x: -30, z: 30, color: '#3b82f6' },
  petrol: { name: 'PETROL PUMP', x: -30, z: -30, color: '#f59e0b' },
  garage: { name: 'GARAGE', x: 30, z: 30, color: '#22c55e' }
};

function addBox(x, y, z, w, h, d, color, collide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
  if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}

function addSignBoard(x, y, z, w, h, text, bg) {
  const mat = new THREE.MeshBasicMaterial({ map: createSignTexture(text, bg) });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  sign.position.set(x, y, z);
  scene.add(sign);
  const back = sign.clone();
  back.rotation.y = Math.PI;
  scene.add(back);
}

// 1. TRUE 3D HOSPITAL (with Emergency Porch, Red Cross, Ambulance)
addBox(30, 8, -30, 22, 16, 16, 0xf1f5f9);
addBox(30, 2.5, -19.5, 10, 5, 5, 0xe2e8f0, false); // Emergency canopy
addBox(26, 2.5, -17.5, 0.8, 5, 0.8, 0x94a3b8);
addBox(34, 2.5, -17.5, 0.8, 5, 0.8, 0x94a3b8);
addBox(30, 12, -21.8, 1.4, 4.8, 0.6, 0xef4444, false); // Red Cross vertical
addBox(30, 12, -21.8, 4.8, 1.4, 0.6, 0xef4444, false); // Red Cross horizontal
addSignBoard(30, 17.5, -22, 14, 3, 'CITY HOSPITAL', '#dc2626');
// Ambulance parked outside
const ambulance = addBox(30, 1.2, -14, 2.4, 2.2, 5.2, 0xffffff, false);
addBox(30, 2.45, -13, 1.2, 0.35, 0.4, 0xef4444, false);

// 2. TRUE 3D POLICE STATION (with Pillars, Sign, Police Car)
addBox(-30, 6.5, 30, 22, 13, 16, 0xfef3c7);
addBox(-30, 14, 30, 23, 2, 17, 0x1e3a8a, false);
addBox(-24, 3, 21, 1.2, 6, 1.2, 0xcbd5e1);
addBox(-36, 3, 21, 1.2, 6, 1.2, 0xcbd5e1);
addSignBoard(-30, 15.8, 22, 14, 3, 'POLICE STATION', '#1d4ed8');

// 3. TRUE 3D PETROL PUMP (Canopy, Pillars, Pumps)
addBox(-30, 5.5, -30, 18, 1.2, 12, 0xf97316, false);
addBox(-37, 2.75, -34, 0.8, 5.5, 0.8, 0xe2e8f0);
addBox(-23, 2.75, -34, 0.8, 5.5, 0.8, 0xe2e8f0);
addBox(-37, 2.75, -26, 0.8, 5.5, 0.8, 0xe2e8f0);
addBox(-23, 2.75, -26, 0.8, 5.5, 0.8, 0xe2e8f0);
addBox(-33, 1.1, -30, 1.2, 2.2, 0.9, 0xef4444);
addBox(-27, 1.1, -30, 1.2, 2.2, 0.9, 0x2563eb);
addSignBoard(-30, 7.2, -24, 13, 2.4, 'PETROL PUMP', '#ea580c');

// 4. TRUE 3D GARAGE
addBox(30, 4.5, 30, 18, 9, 14, 0x475569);
addBox(30, 2.2, 22.8, 10, 4.4, 0.4, 0x0f172a, false); // Garage door bay
addSignBoard(30, 10.6, 23, 12, 2.4, 'CAR GARAGE', '#15803d');

// Residential Apartments & Shops filling city blocks
const palettes = [
  { base: '#e8dcc8', accent: '#16a34a' },
  { base: '#d6c5b3', accent: '#dc2626' },
  { base: '#cbd5e1', accent: '#2563eb' },
  { base: '#f0e5d3', accent: '#ea580c' }
];
const cityBlocks = [
  [-90, -30, 20, 22, 18], [90, -30, 20, 26, 18],
  [-90, 30, 20, 18, 18], [90, 30, 20, 24, 18],
  [-30, -90, 20, 20, 18], [30, -90, 20, 28, 18],
  [-30, 90, 20, 16, 18], [30, 90, 20, 22, 18],
  [-90, -90, 18, 24, 18], [90, -90, 18, 20, 18],
  [-90, 90, 18, 18, 18], [90, 90, 18, 26, 18]
];
cityBlocks.forEach(([x, z, w, h, d], i) => {
  const pal = palettes[i % palettes.length];
  const sideMat = new THREE.MeshStandardMaterial({ map: createBuildingTexture(pal.base, pal.accent), roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat]);
  b.position.set(x, h / 2, z);
  b.castShadow = true;
  b.receiveShadow = true;
  scene.add(b);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
});

// Palm Trees & Streetlights
function addPalmTree(x, z) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 6.5, 6), new THREE.MeshStandardMaterial({ color: 0x7c5c3e }));
  trunk.position.y = 3.25; tree.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(1.0, 3.6, 4), leafMat);
    leaf.position.y = 6.6; leaf.rotation.z = Math.PI / 2.6; leaf.rotation.y = (i / 5) * Math.PI * 2; leaf.translateY(1.1);
    tree.add(leaf);
  }
  tree.position.set(x, 0, z);
  scene.add(tree);
}
[[-12,-12],[12,-12],[-12,12],[12,12],[-48,-12],[48,-12],[-48,12],[48,12],[-12,-48],[12,-48],[-12,48],[12,48]].forEach(([x,z]) => addPalmTree(x,z));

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
playerGroup.position.set(0, 0, 10);
scene.add(playerGroup);

// --- Vehicles (Player Car, Traffic, Police Patrol Car) ---
const playerCar = new Vehicle(scene, './assets/models/car.glb');
playerCar.group.position.set(6, 0, 0);

const policeCar = new THREE.Group();
policeCar.add(addBox(0, 0.85, 0, 2.2, 1.1, 4.4, 0x1e3a8a, false));
const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
sirenL.position.set(-0.4, 1.55, 0);
const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
sirenR.position.set(0.4, 1.55, 0);
policeCar.add(sirenL, sirenR);
policeCar.position.set(-60, 0, 0);
scene.add(policeCar);

const trafficCar1 = new Vehicle(scene, null);
trafficCar1.group.position.set(-18, 0, 3.5);
const trafficCar2 = new Vehicle(scene, null);
trafficCar2.group.position.set(22, 0, -3.5);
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
let camMode = 0; // 0 = chase, 1 = close, 2 = overhead
let steerMode = 'buttons';
let destination = null;

function updateWantedUI() {
  const stars = Math.floor(wantedLevel);
  wantedStars.innerHTML = Array.from({ length: 5 }, (_, i) =>
    i < stars ? '<span class="active-star">★</span>' : '★'
  ).join(' ');
}

function respawnAtHospital(msg = 'Respawned at City Hospital') {
  health = 100;
  carHealth = 100;
  wantedLevel = 0;
  updateWantedUI();
  inCar = false;
  playerGroup.visible = true;
  playerGroup.position.set(LOCATIONS.hospital.x, 0, LOCATIONS.hospital.z + 18);
  walkingControls.classList.remove('hidden');
  drivingControls.classList.add('hidden');
  carHealthWrap.classList.add('hidden');
  showToast(msg);
}

eventBus.on('crime_committed', ({ severity }) => {
  wantedLevel = Math.min(5, wantedLevel + (severity >= 40 ? 1 : 0.5));
  money += 150;
  moneyDisplay.textContent = `₹ ${money}`;
  updateWantedUI();
  showToast('Wanted level increased!');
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

function doJump() {
  if (!inCar && playerGroup.position.y <= 0.05) playerVelY = 7.8;
}

function doFight() {
  if (inCar) return;
  for (const npc of npcManager.npcs) {
    if (npc.state === 'down') continue;
    if (npc.group.position.distanceTo(playerGroup.position) < 3.4) {
      npcManager.damageNPC(npc, 25, playerGroup.position);
      break;
    }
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
  if (e.code === 'KeyM') mapOverlay.classList.toggle('active');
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
  const el = document.getElementById(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); input[key] = true; };
  const off = (e) => { e.preventDefault(); input[key] = false; };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
bindHold('btn-sprint', 'sprint');
bindHold('btn-gas', 'forward');
bindHold('btn-brake', 'backward');
bindHold('btn-steer-left', 'left');
bindHold('btn-steer-right', 'right');
bindHold('btn-handbrake', 'handbrake');
document.getElementById('btn-jump')?.addEventListener('click', doJump);
document.getElementById('btn-fight')?.addEventListener('click', doFight);
document.getElementById('btn-exit-car')?.addEventListener('click', toggleCar);
enterCarBtn?.addEventListener('click', toggleCar);
document.getElementById('btn-cam')?.addEventListener('click', () => { camMode = (camMode + 1) % 3; });

// Pause, Steering Mode & Map Buttons
document.getElementById('pause-btn')?.addEventListener('click', () => { isPaused = true; pauseMenu.clas
document.getElementById('pause-btn')?.addEventListener('click', () => { isPaused = true; pauseMenu.classList.add('active'); });
document.getElementById('resume-btn')?.addEventListener('click', () => { isPaused = false; pauseMenu.classList.remove('active'); });
document.getElementById('respawn-btn')?.addEventListener('click', () => { isPaused = false; pauseMenu.classList.remove('active'); respawnAtHospital(); });
document.getElementById('steer-mode-btn')?.addEventListener('click', () => {
  steerMode = 'buttons';
  document.getElementById('steer-buttons').classList.remove('hidden');
  document.getElementById('steer-wheel-wrap').classList.add('hidden');
});
document.getElementById('steer-mode-wheel')?.addEventListener('click', () => {
  steerMode = 'wheel';
  document.getElementById('steer-buttons').classList.add('hidden');
  document.getElementById('steer-wheel-wrap').classList.remove('hidden');
});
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
  let dx = cx - (r.left + r.width / 2);
  let dy = cy - (r.top + r.height / 2);
  const dist = Math.hypot(dx, dy);
  if (dist > mx) { dx = (dx / dist) * mx; dy = (dy / dist) * mx; }
  joyStick.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joy.x = dx / mx; joy.y = dy / mx;
}
joyBase?.addEventListener('touchstart', (e) => { e.preventDefault(); joy.active = true; moveJoy(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
joyBase?.addEventListener('touchmove', (e) => { e.preventDefault(); if (joy.active) moveJoy(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
joyBase?.addEventListener('touchend', () => { joy.active = false; joy.x = 0; joy.y = 0; joyStick.style.transform = 'translate(-50%, -50%)'; });

// Full Map Click -> Set Navigation Destination
fullMapCanvas?.addEventListener('click', (e) => {
  const rect = fullMapCanvas.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width;
  const ny = (e.clientY - rect.top) / rect.height;
  destination = { x: (nx - 0.5) * 280, z: (ny - 0.5) * 280 };
  drawFullMap();
  showToast('Navigation route set!');
});

function drawFullMap() {
  const w = fullMapCanvas.width;
  const h = fullMapCanvas.height;
  fullMapCtx.fillStyle = '#1e293b';
  fullMapCtx.fillRect(0, 0, w, h);
  const toX = (x) => ((x + 140) / 280) * w;
  const toY = (z) => ((z + 140) / 280) * h;

  fullMapCtx.fillStyle = '#64748b';
  ROAD_COORDS.forEach((c) => {
    fullMapCtx.fillRect(0, toY(c) - 6, w, 12);
    fullMapCtx.fillRect(toX(c) - 6, 0, 12, h);
  });

  Object.values(LOCATIONS).forEach((loc) => {
    fullMapCtx.fillStyle = loc.color;
    fullMapCtx.beginPath(); fullMapCtx.arc(toX(loc.x), toY(loc.z), 7, 0, Math.PI * 2); fullMapCtx.fill();
    fullMapCtx.fillStyle = '#fff'; fullMapCtx.font = 'bold 11px sans-serif';
    fullMapCtx.fillText(loc.name, toX(loc.x) + 10, toY(loc.z) + 4);
  });

  const activePos = inCar ? playerCar.group.position : playerGroup.position;
  if (destination) {
    fullMapCtx.strokeStyle = '#facc15'; fullMapCtx.lineWidth = 3; fullMapCtx.setLineDash([6, 4]);
    fullMapCtx.beginPath(); fullMapCtx.moveTo(toX(activePos.x), toY(activePos.z)); fullMapCtx.lineTo(toX(destination.x), toY(destination.z)); fullMapCtx.stroke();
    fullMapCtx.setLineDash([]);
  }
  fullMapCtx.fillStyle = '#ff6b1a';
  fullMapCtx.beginPath(); fullMapCtx.arc(toX(activePos.x), toY(activePos.z), 6, 0, Math.PI * 2); fullMapCtx.fill();
}

function drawMinimap(pos) {
  const w = minimapCanvas.width; const h = minimapCanvas.height;
  minimapCtx.fillStyle = '#0f172a'; minimapCtx.fillRect(0, 0, w, h);
  const scale = 0.42; const cx = w / 2; const cy = h / 2;
  minimapCtx.fillStyle = '#64748b';
  ROAD_COORDS.forEach((c) => {
    minimapCtx.fillRect(0, cy + (c - pos.z) * scale - 4, w, 8);
    minimapCtx.fillRect(cx + (c - pos.x) * scale - 4, 0, 8, h);
  });
  Object.values(LOCATIONS).forEach((loc) => {
    minimapCtx.fillStyle = loc.color;
    minimapCtx.beginPath(); minimapCtx.arc(cx + (loc.x - pos.x) * scale, cy + (loc.z - pos.z) * scale, 3.5, 0, Math.PI * 2); minimapCtx.fill();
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
  mainMenu.classList.remove('active');
  hud.classList.remove('hidden');
  gameStarted = true;
  enterFullscreenAndLandscape();
});

// --- Main Loop ---
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (gameStarted && !isPaused) {
    // Traffic patrol
    trafficCar1.group.position.x += 7 * dt;
    if (trafficCar1.group.position.x > 130) trafficCar1.group.position.x = -130;
    trafficCar2.group.position.x -= 8.5 * dt;
    if (trafficCar2.group.position.x < -130) trafficCar2.group.position.x = 130;

    const moveInput = {
      forward: input.forward || (!inCar && joy.y < -0.2),
      backward: input.backward || (!inCar && joy.y > 0.2),
      left: input.left || (!inCar && joy.x < -0.25),
      right: input.right || (!inCar && joy.x > 0.25),
      sprint: input.sprint
    };

    if (inCar) {
      playerCar.update(dt, moveInput, colliders);
      speedValue.textContent = playerCar.getSpeedKMH();
      if (input.handbrake) speedValue.textContent = Math.max(0, playerCar.getSpeedKMH() - 3);
      carHealthBar.style.width = `${carHealth}%`;
    } else {
      const turn = (moveInput.left ? 1 : 0) - (moveInput.right ? 1 : 0);
      const moveZ = (moveInput.forward ? 1 : 0) - (moveInput.backward ? 1 : 0);
      playerGroup.rotation.y += turn * 2.8 * dt;
      const speed = moveInput.sprint ? 10.5 : 6.2;
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
      playerGroup.position.x = THREE.MathUtils.clamp(playerGroup.position.x + dir.x * moveZ * speed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      playerGroup.position.z = THREE.MathUtils.clamp(playerGroup.position.z + dir.z * moveZ * speed * dt, -WORLD_LIMIT, WORLD_LIMIT);
      playerVelY -= 20 * dt;
      playerGroup.position.y = Math.max(0, playerGroup.position.y + playerVelY * dt);
      if (playerGroup.position.y === 0) playerVelY = 0;

      // Show ENTER CAR button when near
      const nearCar = playerGroup.position.distanceTo(playerCar.group.position) < 6;
      enterCarBtn.classList.toggle('hidden', !nearCar);
    }

    const activeObj = inCar ? playerCar.group : playerGroup;

    // Police Patrol & Pursuit AI
    if (wantedLevel > 0) {
      const toPlayer = activeObj.position.clone().sub(policeCar.position);
      const dist = toPlayer.length();
      toPlayer.normalize();
      policeCar.position.addScaledVector(toPlayer, 11 * dt);
      policeCar.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
      if (dist < 4) {
        health -= 18 * dt;
        if (health <= 0) respawnAtHospital('BUSTED! Respawned at Hospital');
      }
      wantedLevel = Math.max(0, wantedLevel - 0.03 * dt);
      updateWantedUI();
    } else {
      policeCar.position.x += 5.5 * dt;
      if (policeCar.position.x > 120) policeCar.position.x = -120;
      policeCar.rotation.y = Math.PI / 2;
    }

    npcManager.update(dt, activeObj.position, wantedLevel > 0);
    healthBar.style.width = `${Math.max(0, health)}%`;
    drawMinimap(activeObj.position);

    // Smooth Third-Person Camera
    const camDist = inCar ? (camMode === 0 ? 11 : camMode === 1 ? 7 : 18) : 7.8;
    const camHeight = inCar ? (camMode === 2 ? 15 : 5.2) : 4.0;
    const camOffset = new THREE.Vector3(0, camHeight, -camDist).applyAxisAngle(new THREE.Vector3(0, 1, 0), activeObj.rotation.y);
    camera.position.lerp(activeObj.position.clone().add(camOffset), 0.12);
    camTarget.lerp(new THREE.Vector3(activeObj.position.x, activeObj.position.y + 1.5, activeObj.position.z), 0.15);
    camera.lookAt(camTarget);
  } else if (!gameStarted) {
    const t = now * 0.00025;
    camera.position.set(Math.cos(t) * 42, 16, Math.sin(t) * 42);
    camera.lookAt(0, 3, 0);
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
                                                                        
