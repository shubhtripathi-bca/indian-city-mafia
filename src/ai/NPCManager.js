import * as THREE from 'three';
import { loadFrontSpriteTexture } from '../utils/SpriteCropper.js';

const NPC_SPRITES = [
  './assets/sprites/student.png',
  './assets/sprites/vendor.png',
  './assets/sprites/delivery.png',
  './assets/sprites/elderly.png',
  './assets/sprites/commuter.png'
];

export class NPCManager {
  constructor(scene, eventBus, colliders = []) {
    this.scene = scene;
    this.eventBus = eventBus;
    this.colliders = colliders;
    this.npcs = [];

    const textures = NPC_SPRITES.map((url) => loadFrontSpriteTexture(url, 0, 1 / 3));

    for (let i = 0; i < 12; i++) {
      const tex = textures[i % textures.length];
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(1.6, 2.3, 1);
      sprite.position.y = 1.15;

      const group = new THREE.Group();
      group.add(sprite);

      const angle = (i / 12) * Math.PI * 2;
      const radius = 18 + (i % 3) * 14;
      group.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

      this.scene.add(group);
      this.npcs.push({
        group,
        sprite,
        hp: 50,
        state: 'walk',
        dir: Math.random() * Math.PI * 2,
        timer: 2 + Math.random() * 4
      });
    }
  }

  damageNPC(npc, amount, attackerPos) {
    npc.hp -= amount;
    if (npc.hp <= 0) {
      npc.state = 'down';
      npc.group.rotation.z = Math.PI / 2;
      npc.group.position.y = 0.25;
      this.eventBus.emit('crime_committed', { severity: 45, pos: npc.group.position });
    } else {
      npc.state = 'flee';
      const away = npc.group.position.clone().sub(attackerPos);
      npc.dir = Math.atan2(away.x, away.z);
      this.eventBus.emit('crime_committed', { severity: 25, pos: npc.group.position });
    }
  }

  update(dt, playerPos, dangerNearby = false) {
    for (const npc of this.npcs) {
      if (npc.state === 'down') continue;

      if (dangerNearby && npc.group.position.distanceTo(playerPos) < 12) {
        npc.state = 'flee';
        const away = npc.group.position.clone().sub(playerPos);
        npc.dir = Math.atan2(away.x, away.z);
      }

      npc.timer -= dt;
      if (npc.timer <= 0 && npc.state === 'walk') {
        npc.dir += (Math.random() - 0.5) * 1.6;
        npc.timer = 2 + Math.random() * 4;
      }

      const speed = npc.state === 'flee' ? 5.5 : 1.6;
      const nx = THREE.MathUtils.clamp(npc.group.position.x + Math.sin(npc.dir) * speed * dt, -90, 90);
      const nz = THREE.MathUtils.clamp(npc.group.position.z + Math.cos(npc.dir) * speed * dt, -90, 90);

      npc.group.position.x = nx;
      npc.group.position.z = nz;
    }
  }
}
