import * as THREE from 'three';
import { Vehicle } from './entities/Vehicle.js';
import { NPCManager } from './ai/NPCManager.js';
import { loadFrontSpriteTexture } from './utils/SpriteCropper.js';

// --- Simple EventBus ---
const eventBus = {
  listeners: {},
  on(event, fn) {
    (this.listeners[event] ||= []).push(fn);
  },
  emit(event, data) {
    (this.listeners[event] || []).forEach((fn) => fn(data));
  }
};

// --- UI Elements ---
const canvas = document.getElementById('game-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingPercent = document.getElementById('loading-percent');
const mainMenu = document.getElementById('main-menu');
const hud = document.getElementById('hud');
const playBtn = document.getElementById('play-btn');
const rotateOverlay = document.getElementById('rotate-overlay');
const dismissRotateBtn = document.getElementById('dismiss-rotate-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const gfxCycleBtn = document.getElementById('gfx-cycle-btn');
const healthBar = document.getElementById('health-bar');
const wantedStars = document.getElementById('wanted-stars');
const moneyDisplay = document.getElementById('money-display');
const speedBox = document.getElementById('speed-box');
const speedValue = document.getElementById('speed-value');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');

// --- Graphics Settings (Low / Medium / High) ---
let currentQuality = 'medium';
const qualityPresets = {
  low: { pixelRatio: 0.75, shadows: false, fogDensity: 0.007, shadowSize: 512, label: 'LOW' },
  medium: { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25), shadows: true, fogDensity: 0.0048, shadowSize: 1024, label: 'MED' },
  high: { pixelRatio: Math.min(window.devicePixelRatio || 1, 2), shadows: true, fogDensity: 0.0038, shadowSize: 2048, label: 'HIGH' }
};

// --- Renderer & Bright Daylight Scene ---
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.FogExp2(0xc8e4f5, qualityPresets.medium.fogDensity);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 320);

// --- Lights ---
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8a7f70, 0.95);
hemiLight.position.set(0, 100, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.45);
sunLight.position.set(60, 110, 50);
sunLight.castShadow = true;
const d = 95;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 260;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);

function applyGraphicsQuality(level) {
  currentQuality = level;
  const cfg = qualityPresets[level];
  renderer.setPixelRatio(cfg.pixelRatio);
  renderer.shadowMap.enabled = cfg.shadows;
  sunLight.castShadow = cfg.shadows;
  sunLight.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
  scene.fog.density = cfg.fogDensity;
  if (gfxCycleBtn) gfxCycleBtn.textContent = `GFX: ${cfg.label}`;
  document.querySelectorAll('.gfx-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.quality === level);
  });
}
applyGraphicsQuality('medium');

document.querySelectorAll('.gfx-btn').forEach((btn) => {
  btn.addEventListener('click', () => applyGraphicsQuality(btn.dataset.quality));
});
gfxCycleBtn?.addEventListener('click', () => {
  const order = ['low', 'medium', 'high'];
  const next = order[(order.indexOf(currentQuality) + 1) % order.length];
  applyGraphicsQuality(next);
});

// --- Fullscreen & Landscape Orientation ---
let ignoreRotateWarning = false;

function checkOrientation() {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isPortrait = window.innerHeight > window.innerWidth;
  if (isMobile && isPortrait && gameStarted && !ignoreRotateWarning) {
    rotateOverlay.classList.add('show');
  } else {
    rotateOverlay.classList.remove('show');
  }
}

async function enterFullscreenAndLandscape() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch (_) {}
  try {
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (_) {}
  checkOrientation();
}

fullscreenBtn?.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    enterFullscreenAndLandscape();
  } else {
    document.exitFullscreen?.();
  }
});

dismissRotateBtn?.addEventListener('click', () => {
  ignoreRotateWarning = true;
  rotateOverlay.classList.remove('show');
});

// --- Road Texture ---
function createRoadTexture(isVertical = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3b3f45';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 450; i++) {
    const shade = 52 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.fillStyle = '#eab308';
  if (isVertical) {
    ctx.fillRect(121, 0, 4, 256);
    ctx.fillRect(131, 0, 4, 256);
  } else {
    ctx.fillRect(0, 121, 256, 4);
    ctx.fillRect(0, 131, 256, 4);
  }

  ctx.fillStyle = '#e5e7eb';
  if (isVertical) {
    ctx.fillRect(10, 0, 4, 256);
    ctx.fillRect(242, 0, 4, 256);
  } else {
    ctx.fillRect(0, 10, 256, 4);
    ctx.fillRect(0, 242, 256, 4);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(isVertical ? 1 : 12, isVertical ? 12 : 1);
  return tex;
}

// --- Building Window Texture ---
function createBuildingTexture(baseColor, accentColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 4; col++) {
      const wx = 18 + col * 58;
      const wy = 20 + r * 46;
      ctx.fillStyle = '#243447';
      ctx.fillRect(wx, wy, 38, 28);
      ctx.fillStyle = 'rgba(135, 206, 235, 0.35)';
      ctx.fillRect(wx + 2, wy + 2, 16, 24);
    }
  }
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 240, 256, 16);

  const tex = new THREE.CanvasTexture(c);
  return tex;
}

// --- World Ground & Roads ---
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 240),
  new THREE.MeshStandardMaterial({ color: 0xc2baa8, roughness: 0.92 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const roadH = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 16),
  new THREE.MeshStandardMaterial({ map: createRoadTexture(false), roughness: 0.85 })
);
roadH.rotation.x = -Math.PI / 2;
roadH.position.y = 0.02;
roadH.receiveShadow = true;
scene.add(roadH);

const roadV = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 240),
  new THREE.MeshStandardMaterial({ map: createRoadTexture(true), roughness: 0.85 })
);
roadV.rotation.x = -Math.PI / 2;
roadV.position.y = 0.03;
roadV.receiveShadow = true;
scene.add(roadV);

// --- Colliders & Buildings ---
const colliders = [];
const texLoader = new THREE.TextureLoader();

const buildingPalettes = [
  { base: '#e8dcc8', accent: '#16a34a' },
  { base: '#d6c5b3', accent: '#dc2626' },
  { base: '#cbd5e1', accent: '#2563eb' },
  { base: '#f0e5d3', accent: '#ea580c' },
  { base: '#dfd3c3', accent: '#475569' }
];

const genericBuildings = [
  [-62, -28, 20, 16, 16], [62, -28, 20, 24, 16],
  [-62, 28, 18, 26, 18], [62, 28, 18, 15, 16],
  [-28, -62, 20, 22, 18], [28, -62, 18, 16, 18],
  [-28, 62, 18, 20, 16], [28, 62, 22, 14, 18]
];

genericBuildings.forEach(([x, z, w, h, d], i) => {
  const pal = buildingPalettes[i % buildingPalettes.length];
  const wallTex = createBuildingTexture(pal.base, pal.accent);
  const sideMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat]
  );
  mesh.position.set(x, h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
});

// Landmark Buildings (City Hospital, Bharat Petrol Pump, Police Station)
function addLandmarkBuilding(x, z, w, h, d, imageUrl, rotY = 0) {
  const tex = texLoader.load(imageUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    [wallMat, wallMat, roofMat, roofMat, frontMat, wallMat]
  );
  mesh.position.set(x, h / 2, z);
  mesh.rotation.y = rotY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

addLandmarkBuilding(28, -28, 22, 16, 16, './assets/sprites/hospital.png', 0);
addLandmarkBuilding(-28, -28, 22, 11, 16, './assets/sprites/petrol-pump.png', 0);
addLandmarkBuilding(28, 28, 22, 14, 16, './assets/sprites/police-station.png', Math.PI);

// --- Palm Trees ---
function addPalmTree(x, z) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.3, 7, 6),
    new THREE.MeshStandardMaterial({ color: 0x7c5c3e })
  );
  trunk.position.y = 3.5;
  trunk.castShadow = true;
  tree.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3.8, 4), leafMat);
    leaf.position.y = 7.1;
    leaf.rotation.z = Math.PI / 2.6;
    leaf.rotation.y = (i / 6) * Math.PI * 2;
    leaf.translateY(1.2);
    tree.add(leaf);
  }
  tree.position.set(x, 0, z);
  scene.add(tree);
}

[
  [-12, -12], [12, -12], [-12, 12], [12, 12],
  [-46, -12], [46, -12], [-46, 12], [46, 12],
  [-12, -46], [12, -46], [-12, 46], [12, 46]
].forEach(([x, z]) => addPalmTree(x, z));

// --- Streetlights ---
function addStreetLight(x, z, rotY = 0) {
  const poleGroup = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.5, 6), poleMat);
  pole.position.y = 3.25;
  poleGroup.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), poleMat);
  arm.position.set(0.8, 6.4, 0);
  poleGroup.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.25), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  lamp.position.set(1.5, 6.3, 0);
  poleGroup.add(lamp);
  poleGroup.position.set(x, 0, z);
  poleGroup.rotation.y = rotY;
  scene.add(poleGroup);
}

[-44, -22, 22, 44].forEach((pos) => {
  addStreetLight(pos, -9.5, Math.PI / 2);
  addStreetLight(pos, 9.5, -Math.PI / 2);
});

// --- Player Character ---
const playerGroup = new THREE.Group();
const bodyMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.7, 1.05, 0.42),
  new THREE.MeshStandardMaterial({ color: 0x1e293b })
);
bodyMesh.position.y = 1.05;
bodyMesh.castShadow = true;
const headMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.42, 0.42, 0.42),
  new THREE.MeshStandardMaterial({ color: 0xd9a077 })
);
headMesh.position.y = 1.82;
headMesh.castShadow = true;
const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.55, 0.24), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
legL.position.set(-0.18, 0.28, 0);
const legR = legL.clone();
legR.position.x = 0.18;
playerGroup.add(bodyMesh, headMesh, legL, legR);
playerGroup.position.set(0, 0, 8);
scene.add(playerGroup);

// --- Vehicles ---
const playerCar = new Vehicle(scene, './assets/models/car.glb');
playerCar.group.position.set(6, 0, 0);

const trafficCar1 = new Vehicle(scene, null);
trafficCar1.group.position.set(-18, 0, 3.5);
const trafficCar2 = new Vehicle(scene, null);
trafficCar2.group.position.set(22, 0, -3.5);

function attachVehicleSprite(vehicle, url) {
  const tex = loadFrontSpriteTexture(url, 0, 1 / 3);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 2.5, 1);
  sprite.position.y = 1.25;
  if (vehicle.fallbackMesh) vehicle.group.remove(vehicle.fallbackMesh);
  vehicle.group.add(sprite);
}
attachVehicleSprite(trafficCar1, './assets/sprites/auto-rickshaw.png');
attachVehicleSprite(trafficCar2, './assets/sprites/hatchback.png');

// --- NPCs ---
const npcManager = new NPCManager(scene, eventBus, colliders);

// --- Game State ---
let gameStarted = false;
let inCar = false;
let health = 100;
let money = 500;
let wantedLevel = 0;

eventBus.on('crime_committed', ({ severity }) => {
  wantedLevel = Math.min(5, wantedLevel + (severity >= 40 ? 1 : 0.5));
  money += 150;
  moneyDisplay.textContent = `₹ ${money}`;
  const stars = Math.floor(wantedLevel);
  wantedStars.innerHTML = Array.from({ length: 5 }, (_, i) =>
    i < stars ? '<span class="active-star">★</span>' : '★'
  ).join(' ');
});

// --- Input State (Keyboard + Analog Joystick) ---
const input = { forward: false, backward: false, left: false, right: false, sprint: false };
const joy = { x: 0, y: 0, active: false };

function toggleCar() {
  if (!inCar) {
    if (playerGroup.position.distanceTo(playerCar.group.position) < 5.5) {
      inCar = true;
      playerGroup.visible = false;
      speedBox.classList.remove('hidden');
    }
  } else {
    inCar = false;
    playerGroup.visible = true;
    playerGroup.position.copy(playerCar.group.position).add(new THREE.Vector3(2.8, 0, 0));
    speedBox.classList.add('hidden');
  }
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
  if (e.code === 'KeyE') toggleCar();
  if (e.code === 'KeyF') doFight();
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.forward = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.backward = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.right = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = false;
});

// On-screen Joystick Logic
const joyBase = document.getElementById('joystick-base');
const joyStick = document.getElementById('joystick-stick');

function handleJoystickMove(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxDist = rect.width * 0.36;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxDist) {
    dx = (dx / dist) * maxDist;
    dy = (dy / dist) * maxDist;
  }
  joyStick.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joy.x = dx / maxDist;
  joy.y = dy / maxDist;
}

function resetJoystick() {
  joy.active = false;
  joy.x = 0;
  joy.y = 0;
  joyStick.style.transform = 'translate(-50%, -50%)';
}

joyBase?.addEventListener('touchstart', (e) => {
  e.preventDefault();
  joy.active = true;
  handleJoystickMove(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: false });

joyBase?.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (joy.active) handleJoystickMove(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: false });

joyBase?.addEventListener('touchend', resetJoystick);
joyBase?.addEventListener('touchcancel', resetJoystick);

// Action Touch Buttons
document.getElementById('btn-car')?.addEventListener('click', toggleCar);
document.getElementById('btn-fight')?.addEventListener('click', doFight);
const sprintBtn = document.getElementById('btn-sprint');
sprintBtn?.addEventListener('touchstart', (e) => { e.preventDefault(); input.sprint = true; }, { passive: false });
sprintBtn?.addEventListener('touchend', (e) => { e.preventDefault(); input.sprint = false; }, { passive: false });
sprintBtn?.addEventListener('mousedown', () => { input.sprint = true; });
sprintBtn?.addEventListener('mouseup', () => { input.sprint = false; });

// --- Loading Screen Simulation -> Main Menu ---
let loadPct = 0;
const loadTimer = setInterval(() => {
  loadPct = Math.min(100, loadPct + 12);
  loadingBar.style.width = `${loadPct}%`;
  loadingPercent.textContent = `${loadPct}%`;
  if (loadPct >= 100) {
    clearInterval(loadTimer);
    setTimeout(() => {
      loadingScreen.classList.remove('active');
      mainMenu.classList.add('active');
    }, 250);
  }
}, 80);

// --- Start Game ---
playBtn.addEventListener('click', () => {
  mainMenu.classList.remove('active');
  hud.classList.remove('hidden');
  gameStarted = true;
  enterFullscreenAndLandscape();
});

// --- Minimap ---
function drawMinimap(targetPos) {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.fillStyle = '#1e293b';
  minimapCtx.fillRect(0, 0, w, h);

  const scale = 0.55;
  const cx = w / 2;
  const cy = h / 2;

  minimapCtx.fillStyle = '#64748b';
  minimapCtx.fillRect(0, cy - 5, w, 10);
  minimapCtx.fillRect(cx - 5, 0, 10, h);

  const px = THREE.MathUtils.clamp(cx + targetPos.x * scale, 6, w - 6);
  const py = THREE.MathUtils.clamp(cy + targetPos.z * scale, 6, h - 6);
  minimapCtx.fillStyle = '#ff6b1a';
  minimapCtx.beginPath();
  minimapCtx.arc(px, py, 4, 0, Math.PI * 2);
  minimapCtx.fill();
}

// --- Smooth Third-Person Camera ---
const camTarget = new THREE.Vector3();
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // Combine Keyboard + Joystick Input
  const moveInput = {
    forward: input.forward || joy.y < -0.2,
    backward: input.backward || joy.y > 0.2,
    left: input.left || joy.x < -0.25,
    right: input.right || joy.x > 0.25,
    sprint: input.sprint
  };

  if (gameStarted) {
    // Simple moving traffic on road
    trafficCar1.group.position.x += 6.5 * dt;
    if (trafficCar1.group.position.x > 95) trafficCar1.group.position.x = -95;
    trafficCar2.group.position.x -= 8.0 * dt;
    if (trafficCar2.group.position.x < -95) trafficCar2.group.position.x = 95;

    if (inCar) {
      playerCar.update(dt, moveInput, colliders);
      speedValue.textContent = playerCar.getSpeedKMH();
    } else {
      const turn = (moveInput.left ? 1 : 0) - (moveInput.right ? 1 : 0);
      const moveZ = (moveInput.forward ? 1 : 0) - (moveInput.backward ? 1 : 0);
      playerGroup.rotation.y += turn * 2.8 * dt;
            const speed = moveInput.sprint ? 10.5 : 6.2;
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
      playerGroup.position.x = THREE.MathUtils.clamp(playerGroup.position.x + dir.x * moveZ * speed * dt, -95, 95);
      playerGroup.position.z = THREE.MathUtils.clamp(playerGroup.position.z + dir.z * moveZ * speed * dt, -95, 95);
    }

    const activeObj = inCar ? playerCar.group : playerGroup;
    npcManager.update(dt, activeObj.position, wantedLevel > 0);
    healthBar.style.width = `${health}%`;
    drawMinimap(activeObj.position);

    // Dynamic camera follow (pulls back smoothly with car speed)
    const speedFactor = inCar ? Math.min(playerCar.getSpeedKMH() / 80, 1) * 2.8 : 0;
    const camOffset = new THREE.Vector3(0, inCar ? 5.2 + speedFactor * 0.4 : 4.0, inCar ? -10.5 - speedFactor : -7.8)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), activeObj.rotation.y);
    const desiredCamPos = activeObj.position.clone().add(camOffset);
    camera.position.lerp(desiredCamPos, inCar ? 0.12 : 0.1);

    camTarget.lerp(new THREE.Vector3(activeObj.position.x, activeObj.position.y + 1.6, activeObj.position.z), 0.15);
    camera.lookAt(camTarget);
  } else {
    // Cinematic idle orbit camera on menu screen
    const t = now * 0.00025;
    camera.position.set(Math.cos(t) * 28, 12, Math.sin(t) * 28);
    camera.lookAt(0, 2, 0);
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
