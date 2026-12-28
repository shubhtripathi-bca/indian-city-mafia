import * as THREE from 'three';
import { Vehicle } from './entities/Vehicle.js';
import { NPCManager } from './ai/NPCManager.js';
import { loadFrontSpriteTexture } from './utils/SpriteCropper.js';

// Simple EventBus for NPCs & Crime/Wanted level
const eventBus = {
  listeners: {},
  on(event, fn) {
    (this.listeners[event] ||= []).push(fn);
  },
  emit(event, data) {
    (this.listeners[event] || []).forEach((fn) => fn(data));
  }
};

// UI Elements
const canvas = document.getElementById('game-canvas');
const mainMenu = document.getElementById('main-menu');
const hud = document.getElementById('hud');
const playBtn = document.getElementById('play-btn');
const healthBar = document.getElementById('health-bar');
const wantedStars = document.getElementById('wanted-stars');
const moneyDisplay = document.getElementById('money-display');
const speedBox = document.getElementById('speed-box');
const speedValue = document.getElementById('speed-value');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');

// Renderer & Scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1020);
scene.fog = new THREE.Fog(0x0b1020, 45, 160);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);

// Lights
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e1b2e, 1.1);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffe4b5, 1.4);
dirLight.position.set(40, 80, 40);
scene.add(dirLight);

// Ground & Roads
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(220, 220),
  new THREE.MeshStandardMaterial({ color: 0x1f242d })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const roadMat = new THREE.MeshStandardMaterial({ color: 0x111318 });
const roadH = new THREE.Mesh(new THREE.PlaneGeometry(220, 14), roadMat);
roadH.rotation.x = -Math.PI / 2;
roadH.position.y = 0.02;
scene.add(roadH);

const roadV = new THREE.Mesh(new THREE.PlaneGeometry(14, 220), roadMat);
roadV.rotation.x = -Math.PI / 2;
roadV.position.y = 0.02;
scene.add(roadV);

// Buildings & Colliders
const colliders = [];
const buildingColors = [0x334155, 0x475569, 0x3b2f2f, 0x2d3a4b, 0x4a3b32];
const buildingSpots = [
  [-28, -28, 16, 18, 16], [28, -28, 18, 24, 16],
  [-28, 28, 16, 14, 18], [28, 28, 18, 22, 18],
  [-60, -28, 18, 16, 14], [60, -28, 18, 20, 14],
  [-60, 28, 16, 26, 16], [60, 28, 16, 14, 16]
];

buildingSpots.forEach(([x, z, w, h, d], i) => {
  const mat = new THREE.MeshStandardMaterial({ color: buildingColors[i % buildingColors.length] });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, h / 2, z);
  scene.add(mesh);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
});

// Player (procedural 3D character until Mixamo GLB is added)
const playerGroup = new THREE.Group();
const bodyMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.7, 1.1, 0.45),
  new THREE.MeshStandardMaterial({ color: 0x1e293b })
);
bodyMesh.position.y = 1.05;
const headMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.45, 0.45, 0.45),
  new THREE.MeshStandardMaterial({ color: 0xd9a077 })
);
headMesh.position.y = 1.85;
playerGroup.add(bodyMesh, headMesh);
playerGroup.position.set(0, 0, 8);
scene.add(playerGroup);

// Vehicles
const playerCar = new Vehicle(scene, './assets/models/car.glb');
playerCar.group.position.set(6, 0, 0);

const trafficCar1 = new Vehicle(scene, null);
trafficCar1.group.position.set(-14, 0, 3);
const trafficCar2 = new Vehicle(scene, null);
trafficCar2.group.position.set(18, 0, -3);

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

// NPCs
const npcManager = new NPCManager(scene, eventBus, colliders);

// Game State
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

// Input State
const input = { forward: false, backward: false, left: false, right: false, sprint: false };

function toggleCar() {
  if (!inCar) {
    if (playerGroup.position.distanceTo(playerCar.group.position) < 5) {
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
    if (npc.group.position.distanceTo(playerGroup.position) < 3.2) {
      npcManager.damageNPC(npc, 25, playerGroup.position);
      break;
    }
  }
}

// Keyboard Controls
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

// Mobile Touch Bindings
function bindHold(id, key) {
  const btn = document.getElementById(id);
  if (!btn) return;
  const on = (e) => { e.preventDefault(); input[key] = true; };
  const off = (e) => { e.preventDefault(); input[key] = false; };
  btn.addEventListener('touchstart', on, { passive: false });
  btn.addEventListener('touchend', off, { passive: false });
  btn.addEventListener('mousedown', on);
  btn.addEventListener('mouseup', off);
  btn.addEventListener('mouseleave', off);
}
bindHold('btn-up', 'forward');
bindHold('btn-down', 'backward');
bindHold('btn-left', 'left');
bindHold('btn-right', 'right');
bindHold('btn-sprint', 'sprint');
document.getElementById('btn-car')?.addEventListener('click', toggleCar);
document.getElementById('btn-fight')?.addEventListener('click', doFight);

// Start Game
playBtn.addEventListener('click', () => {
  mainMenu.classList.remove('active');
  hud.classList.remove('hidden');
  gameStarted = true;
});

// Minimap Draw
function drawMinimap(targetPos) {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.fillStyle = '#0f172a';
  minimapCtx.fillRect(0, 0, w, h);

  const scale = 0.55;
  const cx = w / 2;
  const cy = h / 2;

  // Roads
  minimapCtx.fillStyle = '#334155';
  minimapCtx.fillRect(0, cy - 4, w, 8);
  minimapCtx.fillRect(cx - 4, 0, 8, h);

  // Player dot
  const px = THREE.MathUtils.clamp(cx + targetPos.x * scale, 6, w - 6);
  const py = THREE.MathUtils.clamp(cy + targetPos.z * scale, 6, h - 6);
  minimapCtx.fillStyle = '#ff6b1a';
  minimapCtx.beginPath();
  minimapCtx.arc(px, py, 4, 0, Math.PI * 2);
  minimapCtx.fill();
}

// Game Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (gameStarted) {
    if (inCar) {
      playerCar.update(dt, input, colliders);
      speedValue.textContent = playerCar.getSpeedKMH();
    } else {
      const turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      const moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
      playerGroup.rotation.y += turn * 2.8 * dt;
      const speed = input.sprint ? 10 : 6;
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
      playerGroup.position.x = THREE.MathUtils.clamp(playerGroup.position.x + dir.x * moveZ * speed * dt, -95, 95);
      playerGroup.position.z = THREE.MathUtils.clamp(playerGroup.position.z + dir.z * moveZ * speed * dt, -95, 95);
    }

    const activeObj = inCar ? playerCar.group : playerGroup;
    npcManager.update(dt, activeObj.position, wantedLevel > 0);
    healthBar.style.width = `${health}%`;
    drawMinimap(activeObj.position);

    // Smooth third-person camera
    const offset = new THREE.Vector3(0, inCar ? 5.5 : 4.2, inCar ? -11 : -8)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), activeObj.rotation.y);
    const desiredPos = activeObj.position.clone().add(offset);
    camera.position.lerp(desiredPos, 0.1);
    camera.lookAt(activeObj.position.x, activeObj.position.y + 1.5, activeObj.position.z);
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
// --- Landmark Buildings (Real Photos on Front Wall) ---
const texLoader = new THREE.TextureLoader();

function addLandmarkBuilding(x, z, w, h, d, imageUrl, rotY = 0) {
  const tex = texLoader.load(imageUrl);
  tex.colorSpace = THREE.SRGBColorSpace;
  const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.9 });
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

// 1. City Hospital (Right-front side)
addLandmarkBuilding(28, -28, 22, 16, 16, './assets/sprites/hospital.png', 0);

// 2. Bharat Petrol Pump & Garage (Left-front side)
addLandmarkBuilding(-28, -28, 22, 11, 16, './assets/sprites/petrol-pump.png', 0);

// 3. Police Station (Road ke doosri taraf)
addLandmarkBuilding(28, 28, 22, 14, 16, './assets/sprites/police-station.png', Math.PI);
