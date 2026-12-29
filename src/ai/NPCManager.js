import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const NPC_MODELS = [
  './assets/models/npc_male.glb',
  './assets/models/npc_female.glb',
  './assets/models/npc_casual.glb',
  './assets/models/npc_old.glb',
  './assets/models/npc_suit.glb',
  './assets/models/npc_guard.glb',
  './assets/models/police.glb'
];

export class NPCManager {
  constructor(scene, eventBus, colliders = []) {
    this.scene = scene;
    this.eventBus = eventBus;
    this.colliders = colliders;
    this.npcs = [];
    this.loader = new GLTFLoader();

    // 14 NPCs poore city mein spawn karo
    for (let i = 0; i < 14; i++) {
      const modelPath = NPC_MODELS[i % NPC_MODELS.length];
      const group = new THREE.Group();
      group.userData.isNPC = true;

      // Placeholder box (jab tak 3D model load na ho)
      const placeholder = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 1.7, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8 })
      );
      placeholder.position.y = 0.85;
      group.add(placeholder);

      const angle = (i / 14) * Math.PI * 2;
      const radius = 18 + (i % 3) * 16;
      group.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

      this.scene.add(group);

      const npc = {
        group,
        modelPath,
        isPolice: modelPath.includes('police'),
        hp: 50,
        state: 'walk', // 'walk' | 'flee' | 'knockdown' | 'down'
        dir: Math.random() * Math.PI * 2,
        timer: 2 + Math.random() * 4,
        vel: new THREE.Vector3(0, 0, 0)
      };
      this.npcs.push(npc);

      // Asli 3D GLB model load karke auto-scale & ground karo
      this.loader.load(modelPath, (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        if (size.y > 0) {
          const scale = 1.78 / size.y;
          model.scale.set(scale, scale, scale);
        }
        model.updateMatrixWorld(true);
        const newBox = new THREE.Box3().setFromObject(model);
        model.position.y -= newBox.min.y;

        model.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = false;
            node.receiveShadow = true;
          }
        });

        group.clear();
        group.add(model);
      });
    }
  }

  damageNPC(npc, amount, attackerPos) {
    if (npc.state === 'down') return;
    npc.hp -= amount;
    if (npc.hp <= 0) {
      npc.state = 'down';
      npc.group.rotation.x = Math.PI / 2;
      npc.group.position.y = 0.25;
      this.eventBus.emit('crime_committed', { severity: 45, pos: npc.group.position });
    } else {
      npc.state = 'flee';
      const away = npc.group.position.clone().sub(attackerPos);
      npc.dir = Math.atan2(away.x, away.z);
      npc.timer = 6.0;
      this.eventBus.emit('crime_committed', { severity: 25, pos: npc.group.position });
    }
  }

  // Car se takkar lagne par hawa mein ud kar girna
  hitByCar(npc, carPos, carSpeed) {
    if (npc.state === 'down' || npc.state === 'knockdown') return;
    const push = npc.group.position.clone().sub(carPos).normalize();
    const force = Math.max(6, Math.min(18, Math.abs(carSpeed) * 0.8));
    npc.vel.set(push.x * force, 5.5 + Math.random() * 2, push.z * force);
    npc.state = 'knockdown';
    npc.hp -= 40;
    this.eventBus.emit('crime_committed', { severity: 35, pos: npc.group.position });
  }

  update(dt, playerPos, dangerNearby = false, activeCar = null, carSpeed = 0) {
    for (const npc of this.npcs) {
      if (npc.state === 'down') continue;

      // 1. Knockdown physics (takkar ke baad hawa mein udna + girna)
      if (npc.state === 'knockdown') {
        npc.vel.y -= 16 * dt; // Gravity
        npc.group.position.addScaledVector(npc.vel, dt);
        npc.group.rotation.x += 6 * dt;
        npc.group.rotation.z += 3 * dt;

        if (npc.group.position.y <= 0.25) {
          npc.group.position.y = 0.25;
          npc.vel.set(0, 0, 0);
          npc.group.rotation.x = Math.PI / 2;
          npc.group.rotation.z = 0;
          npc.state = npc.hp <= 0 ? 'down' : 'flee';
          if (npc.state === 'flee') {
            npc.group.position.y = 0;
            npc.group.rotation.x = 0;
            npc.timer = 5.0;
          }
        }
        continue;
      }

      // 2. Car collision check (takkar maarna)
      if (activeCar && Math.abs(carSpeed) > 3.5) {
        const distCar = npc.group.position.distanceTo(activeCar.position);
        if (distCar < 2.6) {
          this.hitByCar(npc, activeCar.position, carSpeed);
          continue;
        }
      }

      // 3. Danger (goli) hone par darr kar bhaagna
      if (dangerNearby && npc.group.position.distanceTo(playerPos) < 16) {
        npc.state = 'flee';
        const away = npc.group.position.clone().sub(playerPos);
        npc.dir = Math.atan2(away.x, away.z);
        npc.timer = 5.0;
      }

      npc.timer -= dt;
      if (npc.timer <= 0) {
        if (npc.state === 'flee') {
          npc.state = 'walk';
        }
        npc.dir += (Math.random() - 0.5) * 1.6;
        npc.timer = 2 + Math.random() * 4;
      }

      const speed = npc.state === 'flee' ? 5.8 : 1.7;
      const nx = THREE.MathUtils.clamp(
        npc.group.position.x + Math.sin(npc.dir) * speed * dt,
        -120,
        120
      );
      const nz = THREE.MathUtils.clamp(
        npc.group.position.z + Math.cos(npc.dir) * speed * dt,
        -120,
        120
      );

      npc.group.position.x = nx;
      npc.group.position.z = nz;
      npc.group.rotation.y = npc.dir;
    }
  }
}
