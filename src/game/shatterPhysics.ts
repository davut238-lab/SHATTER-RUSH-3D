import * as THREE from 'three';

interface DebrisParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  maxScale: number;
}

const _dummy = new THREE.Object3D();

/**
 * Pooled 3D destruction physics & particle engine (zero per-frame allocations).
 * Handles glass shards (30+ per wall), wooden planks, metallic sparks,
 * explosive barrel shockwaves, and the chrome sphere's cyan plasma trail.
 */
export class ShatterPhysicsSystem {
  private group = new THREE.Group();

  // Instanced pools
  private glassMesh: THREE.InstancedMesh;
  private glassPool: DebrisParticle[] = [];

  private woodMesh: THREE.InstancedMesh;
  private woodPool: DebrisParticle[] = [];

  private sparkMesh: THREE.InstancedMesh;
  private sparkPool: DebrisParticle[] = [];

  private trailMesh: THREE.InstancedMesh;
  private trailPool: DebrisParticle[] = [];

  private shockwaves: ShockwaveRing[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private trailSpawnAccum = 0;

  constructor(scene: THREE.Scene) {
    // 1. Irregular jagged glass shard geometry (extruded triangular shard)
    const shardShape = new THREE.Shape();
    shardShape.moveTo(0, 0.34);
    shardShape.lineTo(0.24, -0.18);
    shardShape.lineTo(-0.04, -0.32);
    shardShape.lineTo(-0.26, 0.04);
    shardShape.closePath();

    const glassGeo = new THREE.ExtrudeGeometry(shardShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 1,
    });
    glassGeo.center();

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xa5f3fc,
      metalness: 0.15,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 2.0,
    });

    this.glassMesh = this.createPool(glassGeo, glassMat, 220, this.glassPool);

    // 2. Wooden plank geometry
    const woodGeo = new THREE.BoxGeometry(0.95, 0.14, 0.24);
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xb0753f,
      roughness: 0.84,
      metalness: 0.05,
    });
    this.woodMesh = this.createPool(woodGeo, woodMat, 140, this.woodPool);

    // 3. Bright impact sparks / embers
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.sparkMesh = this.createPool(sparkGeo, sparkMat, 220, this.sparkPool);

    // 4. Cyan plasma trail orbs/streaks
    const trailGeo = new THREE.OctahedronGeometry(0.24, 1);
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.trailMesh = this.createPool(trailGeo, trailMat, 90, this.trailPool);

    // 5. Shockwave rings for explosive barrels
    const ringGeo = new THREE.RingGeometry(0.8, 1.35, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.geometries.push(ringGeo);

    for (let i = 0; i < 6; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      this.materials.push(ringMat);
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shockwaves.push({
        mesh,
        active: false,
        age: 0,
        maxAge: 0.48,
        maxScale: 12,
      });
    }

    scene.add(this.group);
  }

  private createPool(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    pool: DebrisParticle[]
  ): THREE.InstancedMesh {
    this.geometries.push(geo);
    this.materials.push(mat);

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    _dummy.position.set(0, -500, 0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();

    const defaultColor = new THREE.Color(0xffffff);
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, _dummy.matrix);
      mesh.setColorAt(i, defaultColor);
      pool.push({
        active: false,
        pos: new THREE.Vector3(0, -500, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        life: 0,
        maxLife: 1,
        gravity: 34,
        bounce: 0.4,
      });
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    return mesh;
  }

  private acquire(pool: DebrisParticle[]): { item: DebrisParticle; index: number } | null {
    let oldestIdx = 0;
    let oldestRatio = -1;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) return { item: p, index: i };
      const ratio = p.life / p.maxLife;
      if (ratio > oldestRatio) {
        oldestRatio = ratio;
        oldestIdx = i;
      }
    }
    return { item: pool[oldestIdx], index: oldestIdx };
  }

  public spawnGlassShatter(
    origin: THREE.Vector3,
    width: number,
    height: number,
    impactSpeedZ: number,
    tintHex = 0x7dd3fc
  ): void {
    const shardCount = 34;
    const tint = new THREE.Color(tintHex);
    const bright = new THREE.Color(0xe0faff);

    for (let i = 0; i < shardCount; i++) {
      const slot = this.acquire(this.glassPool);
      if (!slot) break;
      const { item, index } = slot;

      const rx = (Math.random() - 0.5) * width;
      const ry = Math.random() * height;
      item.active = true;
      item.pos.set(origin.x + rx, origin.y + ry, origin.z + (Math.random() - 0.5) * 0.35);

      // Blast outward along forward velocity + lateral fan
      const forwardBoost = Math.min(Math.abs(impactSpeedZ) * (0.65 + Math.random() * 0.75), 68);
      item.vel.set(
        rx * (2.8 + Math.random() * 4.2) + (Math.random() - 0.5) * 8,
        3.5 + Math.random() * 11.5,
        -forwardBoost - Math.random() * 14
      );
      item.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      item.angVel.set(
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 18
      );
      const s = 0.65 + Math.random() * 1.15;
      item.scale.set(s * (0.7 + Math.random() * 0.7), s, 1);
      item.life = 0;
      item.maxLife = 1.4 + Math.random() * 0.9;
      item.gravity = 32;
      item.bounce = 0.42;

      this.glassMesh.setColorAt(index, i % 3 === 0 ? bright : tint);
    }
    if (this.glassMesh.instanceColor) this.glassMesh.instanceColor.needsUpdate = true;

    // Companion metallic / crystal sparks
    this.spawnSparks(origin, 26, impactSpeedZ, 0x38bdf8, 0xffffff);
  }

  public spawnWoodShatter(origin: THREE.Vector3, impactSpeedZ: number): void {
    const plankCount = 18;
    const baseWood = new THREE.Color(0xc28144);
    const darkWood = new THREE.Color(0x7c4a1f);

    for (let i = 0; i < plankCount; i++) {
      const slot = this.acquire(this.woodPool);
      if (!slot) break;
      const { item, index } = slot;

      item.active = true;
      item.pos.set(
        origin.x + (Math.random() - 0.5) * 1.4,
        origin.y + 0.3 + Math.random() * 1.5,
        origin.z + (Math.random() - 0.5) * 1.0
      );
      const fwd = Math.min(Math.abs(impactSpeedZ) * (0.45 + Math.random() * 0.6), 54);
      item.vel.set(
        (Math.random() - 0.5) * 16,
        5 + Math.random() * 11,
        -fwd - Math.random() * 10
      );
      item.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      item.angVel.set(
        (Math.random() - 0.5) * 15,
        (Math.random() - 0.5) * 15,
        (Math.random() - 0.5) * 15
      );
      item.scale.set(0.7 + Math.random() * 0.85, 0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.5);
      item.life = 0;
      item.maxLife = 1.45 + Math.random() * 0.7;
      item.gravity = 34;
      item.bounce = 0.35;

      this.woodMesh.setColorAt(index, i % 2 === 0 ? baseWood : darkWood);
    }
    if (this.woodMesh.instanceColor) this.woodMesh.instanceColor.needsUpdate = true;

    this.spawnSparks(origin, 14, impactSpeedZ, 0xfbbf24, 0xffe4b5);
  }

  public spawnExplosion(origin: THREE.Vector3, impactSpeedZ: number): void {
    // Trigger shockwave ring
    const ring = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    ring.active = true;
    ring.age = 0;
    ring.maxAge = 0.52;
    ring.maxScale = 14;
    ring.mesh.visible = true;
    ring.mesh.position.set(origin.x, origin.y + 0.22, origin.z);
    ring.mesh.scale.set(0.4, 0.4, 0.4);
    (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.95;

    // Fiery burst of sparks
    this.spawnSparks(origin, 48, impactSpeedZ * 0.5, 0xf97316, 0xfef08a, 24);
  }

  public spawnSparks(
    origin: THREE.Vector3,
    count: number,
    impactSpeedZ: number,
    colorA: number,
    colorB: number,
    spread = 15
  ): void {
    const colA = new THREE.Color(colorA);
    const colB = new THREE.Color(colorB);

    for (let i = 0; i < count; i++) {
      const slot = this.acquire(this.sparkPool);
      if (!slot) break;
      const { item, index } = slot;

      item.active = true;
      item.pos.set(
        origin.x + (Math.random() - 0.5) * 1.1,
        origin.y + 0.4 + Math.random() * 1.2,
        origin.z + (Math.random() - 0.5) * 0.6
      );
      item.vel.set(
        (Math.random() - 0.5) * spread * 1.4,
        3 + Math.random() * spread * 0.85,
        -Math.abs(impactSpeedZ) * 0.35 + (Math.random() - 0.5) * spread
      );
      item.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      item.angVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, 0);
      const s = 0.7 + Math.random() * 1.4;
      item.scale.set(s, s, s * (1.2 + Math.random() * 1.5));
      item.life = 0;
      item.maxLife = 0.42 + Math.random() * 0.45;
      item.gravity = 24;
      item.bounce = 0.55;

      this.sparkMesh.setColorAt(index, i % 2 === 0 ? colA : colB);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  public emitPlasmaTrail(
    spherePos: THREE.Vector3,
    speedKmh: number,
    isBoosting: boolean,
    dt: number
  ): void {
    if (speedKmh < 115 && !isBoosting) return;

    const spawnRate = isBoosting ? 85 : THREE.MathUtils.mapLinear(speedKmh, 115, 240, 22, 60);
    this.trailSpawnAccum += dt * spawnRate;

    const cyan = new THREE.Color(0x22d3ee);
    const whiteHot = new THREE.Color(0xe0faff);
    const boostAmber = new THREE.Color(0x38bdf8);

    while (this.trailSpawnAccum >= 1) {
      this.trailSpawnAccum -= 1;
      const slot = this.acquire(this.trailPool);
      if (!slot) break;
      const { item, index } = slot;

      item.active = true;
      const jitter = isBoosting ? 0.52 : 0.32;
      item.pos.set(
        spherePos.x + (Math.random() - 0.5) * jitter,
        spherePos.y + (Math.random() - 0.5) * jitter * 0.65,
        spherePos.z + 0.55 + Math.random() * 0.4
      );
      item.vel.set(
        (Math.random() - 0.5) * (isBoosting ? 2.8 : 1.2),
        0.5 + Math.random() * 1.4,
        4 + Math.random() * 5
      );
      item.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      item.angVel.set(3, 5, 2);
      const s = isBoosting ? 1.1 + Math.random() * 0.9 : 0.6 + Math.random() * 0.6;
      item.scale.set(s * 0.65, s * 0.65, s * (isBoosting ? 3.2 : 2.1));
      item.life = 0;
      item.maxLife = isBoosting ? 0.36 : 0.25;
      item.gravity = 0;
      item.bounce = 0;

      this.trailMesh.setColorAt(
        index,
        isBoosting ? (Math.random() > 0.35 ? whiteHot : boostAmber) : cyan
      );
    }
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;
  }

  public update(dt: number, deckY: number): void {
    this.stepPool(this.glassPool, this.glassMesh, dt, deckY, true);
    this.stepPool(this.woodPool, this.woodMesh, dt, deckY, true);
    this.stepPool(this.sparkPool, this.sparkMesh, dt, deckY, false);
    this.stepPool(this.trailPool, this.trailMesh, dt, -999, false);

    // Update shockwaves
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.age += dt;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        sw.active = false;
        sw.mesh.visible = false;
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        const s = 0.5 + ease * sw.maxScale;
        sw.mesh.scale.set(s, s, s);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.88;
      }
    }
  }

  private stepPool(
    pool: DebrisParticle[],
    mesh: THREE.InstancedMesh,
    dt: number,
    deckY: number,
    fadeAtEnd: boolean
  ): void {
    let dirty = false;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;

      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -500, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      // Bounce off deck surface if within bridge width
      if (p.bounce > 0 && p.pos.y < deckY + 0.08 && Math.abs(p.pos.x) < 6.5) {
        p.pos.y = deckY + 0.08;
        p.vel.y = Math.abs(p.vel.y) * p.bounce;
        p.vel.x *= 0.82;
        p.vel.z *= 0.86;
      }

      p.rot.x += p.angVel.x * dt;
      p.rot.y += p.angVel.y * dt;
      p.rot.z += p.angVel.z * dt;

      const t = p.life / p.maxLife;
      const shrink = fadeAtEnd ? (t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1) : 1 - t;

      _dummy.position.copy(p.pos);
      _dummy.rotation.copy(p.rot);
      _dummy.scale.set(p.scale.x * shrink, p.scale.y * shrink, p.scale.z * shrink);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public clearAll(): void {
    const clearOne = (pool: DebrisParticle[], mesh: THREE.InstancedMesh) => {
      _dummy.position.set(0, -500, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      for (let i = 0; i < pool.length; i++) {
        pool[i].active = false;
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    clearOne(this.glassPool, this.glassMesh);
    clearOne(this.woodPool, this.woodMesh);
    clearOne(this.sparkPool, this.sparkMesh);
    clearOne(this.trailPool, this.trailMesh);
    for (const sw of this.shockwaves) {
      sw.active = false;
      sw.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
