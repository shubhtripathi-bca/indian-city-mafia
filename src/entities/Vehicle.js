import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class Vehicle {
  constructor(scene, modelUrl = './assets/models/car.glb') {
    this.scene = scene;
    this.group = new THREE.Group();
    this.speed = 0;
    this.maxSpeed = 28;
    this.acceleration = 22;
    this.braking = 30;
    this.turnSpeed = 2.2;
    this.isTraffic = false;

    // Temporary fallback box jab tak car.glb load ho
    const fallbackGeo = new THREE.BoxGeometry(2.1, 1.0, 4.4);
    const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xff6b1a });
    this.fallbackMesh = new THREE.Mesh(fallbackGeo, fallbackMat);
    this.fallbackMesh.position.y = 0.7;
    this.group.add(this.fallbackMesh);

    this.scene.add(this.group);

    // Load real 3D GLB model
    if (modelUrl) {
      this.loadModel(modelUrl);
    }
  }

  loadModel(url) {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const model = gltf.scene;

        // Auto-scale taaki car ki length ~4.4 units ho
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        if (maxDim > 0) {
          const scale = 4.4 / maxDim;
          model.scale.setScalar(scale);
        }

        // Car ko zameen (y = 0) par sahi se bithao
        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = scaledBox.getCenter(new THREE.Vector3());
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= scaledBox.min.y;

        // Fallback box hata kar real 3D car lagao
        if (this.fallbackMesh) {
          this.group.remove(this.fallbackMesh);
          this.fallbackMesh = null;
        }
        this.group.add(model);
      },
      undefined,
      (err) => {
        console.warn('car.glb load nahi hui, fallback use ho raha hai:', err);
      }
    );
  }

  getSpeedKMH() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  update(dt, input, colliders = []) {
    const forward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);

    if (forward > 0) {
      this.speed = Math.min(this.maxSpeed, this.speed + this.acceleration * dt);
    } else if (forward < 0) {
      this.speed = Math.max(-this.maxSpeed * 0.45, this.speed - this.braking * dt);
    } else {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - 14 * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + 14 * dt);
    }

    if (Math.abs(this.speed) > 0.2) {
      const dir = this.speed > 0 ? 1 : -1;
      this.group.rotation.y += turn * this.turnSpeed * dt * dir;
    }

    const move = new THREE.Vector3(0, 0, 1)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y)
      .multiplyScalar(this.speed * dt);

    const nextX = THREE.MathUtils.clamp(this.group.position.x + move.x, -94, 94);
    const nextZ = THREE.MathUtils.clamp(this.group.position.z + move.z, -94, 94);

    let hit = false;
    for (const c of colliders) {
      if (nextX + 1.2 > c.minX && nextX - 1.2 < c.maxX && nextZ + 1.2 > c.minZ && nextZ - 1.2 < c.maxZ) {
        hit = true;
        break;
      }
    }

    if (!hit) {
      this.group.position.x = nextX;
      this.group.position.z = nextZ;
    } else {
      this.speed *= -0.25;
    }
  }
}
