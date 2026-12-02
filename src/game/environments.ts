import * as THREE from 'three';
import { ProceduralTextureLibrary } from './proceduralTextures';
import { VisualBiomeId } from './types';

export interface BiomeVisualConfig {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: number;
  fogDensity: number;
  keyLightColor: number;
  keyLightIntensity: number;
  keyLightOffset: [number, number, number];
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  rimLightColor: number;
  rimLightIntensity: number;
  underLightColor: number;
  underLightIntensity: number;
  edgeStripColor: number;
  secondaryEdgeColor: number;
  glassTint: number;
  exposure: number;
}

export const BIOME_CONFIGS: Record<VisualBiomeId, BiomeVisualConfig> = {
  sky_bridge: {
    skyTop: '#1d4ed8',
    skyHorizon: '#93c5fd',
    skyBottom: '#e0f2fe',
    fogColor: 0xbfe2fc,
    fogDensity: 0.0036,
    keyLightColor: 0xfff3d1,
    keyLightIntensity: 2.8,
    keyLightOffset: [28, 52, 22],
    hemiSkyColor: 0x93c5fd,
    hemiGroundColor: 0x64748b,
    hemiIntensity: 1.15,
    rimLightColor: 0x38bdf8,
    rimLightIntensity: 1.0,
    underLightColor: 0xe0f2fe,
    underLightIntensity: 0.3,
    edgeStripColor: 0x06b6d4,
    secondaryEdgeColor: 0x38bdf8,
    glassTint: 0x7dd3fc,
    exposure: 1.12,
  },
  cyber_city: {
    skyTop: '#050816',
    skyHorizon: '#171333',
    skyBottom: '#070914',
    fogColor: 0x101028,
    fogDensity: 0.0044,
    keyLightColor: 0x67e8f9,
    keyLightIntensity: 2.1,
    keyLightOffset: [-24, 46, 18],
    hemiSkyColor: 0x312e81,
    hemiGroundColor: 0x4c1d95,
    hemiIntensity: 0.95,
    rimLightColor: 0xec4899,
    rimLightIntensity: 2.2,
    underLightColor: 0x06b6d4,
    underLightIntensity: 0.85,
    edgeStripColor: 0x06b6d4,
    secondaryEdgeColor: 0xec4899,
    glassTint: 0x67e8f9,
    exposure: 1.18,
  },
  lava_canyon: {
    skyTop: '#140708',
    skyHorizon: '#5c1908',
    skyBottom: '#b43207',
    fogColor: 0x3d1208,
    fogDensity: 0.0048,
    keyLightColor: 0xffb36b,
    keyLightIntensity: 2.3,
    keyLightOffset: [22, 42, 16],
    hemiSkyColor: 0x7c2d12,
    hemiGroundColor: 0xf97316,
    hemiIntensity: 1.1,
    rimLightColor: 0xff5500,
    rimLightIntensity: 2.0,
    underLightColor: 0xff4500,
    underLightIntensity: 2.4,
    edgeStripColor: 0xf97316,
    secondaryEdgeColor: 0xef4444,
    glassTint: 0xfdba74,
    exposure: 1.14,
  },
};

function createSkyDomeTexture(top: string, horizon: string, bottom: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, top);
  grad.addColorStop(0.46, horizon);
  grad.addColorStop(0.68, bottom);
  grad.addColorStop(1.0, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Manages environment lighting, procedural sky dome, horizon fog, and streaming
 * environmental scenery (volumetric clouds & pylons, midnight skyscrapers & rain,
 * volcanic basalt cliffs, molten lava river & rising embers).
 */
export class EnvironmentBackdropManager {
  private scene: THREE.Scene;
  private textures: ProceduralTextureLibrary;
  private isSoftwareGl: boolean;

  private root = new THREE.Group();
  private skyDome: THREE.Mesh;
  private skyTex: THREE.CanvasTexture | null = null;

  // Lighting rig (<= 3 shadow casters: only keyLight casts shadows)
  public keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private underLight: THREE.PointLight;

  // Active biome scenery group & animated elements
  private biomeGroup = new THREE.Group();
  private activeBiome: VisualBiomeId = 'sky_bridge';
  private sceneryGeos: THREE.BufferGeometry[] = [];
  private sceneryMats: THREE.Material[] = [];

  // Scrolling / looping scenery props
  private recyclingProps: { obj: THREE.Object3D; span: number }[] = [];
  private lavaPlane: THREE.Mesh | null = null;
  private ambientParticles: THREE.Points | null = null;
  private ambientParticleVel: Float32Array | null = null;

  constructor(scene: THREE.Scene, textures: ProceduralTextureLibrary, isSoftwareGl: boolean) {
    this.scene = scene;
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(380, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.root.add(this.skyDome);

    // 3-point + volcanic under-lighting rig
    this.keyLight = new THREE.DirectionalLight(0xfff3d1, 2.8);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 160;
    const d = 34;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.root.add(this.keyLight);
    this.root.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x64748b, 1.15);
    this.root.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
    this.rimLight.position.set(-22, 18, -32);
    this.root.add(this.rimLight);
    this.root.add(this.rimLight.target);

    this.underLight = new THREE.PointLight(0xff4500, 0.3, 65, 1.4);
    this.root.add(this.underLight);

    this.root.add(this.biomeGroup);
    this.scene.add(this.root);
  }

  public applyBiome(biome: VisualBiomeId, renderer: THREE.WebGLRenderer): void {
    this.activeBiome = biome;
    const cfg = BIOME_CONFIGS[biome];

    // Sky dome & horizon-matched fog
    if (this.skyTex) this.skyTex.dispose();
    this.skyTex = createSkyDomeTexture(cfg.skyTop, cfg.skyHorizon, cfg.skyBottom);
    const skyMat = this.skyDome.material as THREE.MeshBasicMaterial;
    skyMat.map = this.skyTex;
    skyMat.needsUpdate = true;

    this.scene.background = new THREE.Color(cfg.fogColor);
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    renderer.toneMappingExposure = cfg.exposure;

    // Update lights
    this.keyLight.color.setHex(cfg.keyLightColor);
    this.keyLight.intensity = cfg.keyLightIntensity;
    this.hemiLight.color.setHex(cfg.hemiSkyColor);
    this.hemiLight.groundColor.setHex(cfg.hemiGroundColor);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.rimLight.color.setHex(cfg.rimLightColor);
    this.rimLight.intensity = cfg.rimLightIntensity;
    this.underLight.color.setHex(cfg.underLightColor);
    this.underLight.intensity = cfg.underLightIntensity;

    // Rebuild biome scenery
    this.clearBiomeScenery();
    if (biome === 'sky_bridge') {
      this.buildSkyBridgeScenery();
    } else if (biome === 'cyber_city') {
      this.buildCyberCityScenery();
    } else {
      this.buildLavaCanyonScenery();
    }
  }

  private clearBiomeScenery(): void {
    while (this.biomeGroup.children.length > 0) {
      this.biomeGroup.remove(this.biomeGroup.children[0]);
    }
    this.sceneryGeos.forEach((g) => g.dispose());
    this.sceneryMats.forEach((m) => m.dispose());
    this.sceneryGeos = [];
    this.sceneryMats = [];
    this.recyclingProps = [];
    this.lavaPlane = null;
    this.ambientParticles = null;
    this.ambientParticleVel = null;
  }

  private buildSkyBridgeScenery(): void {
    // 1. Volumetric-style multi-puff white cloud banks floating below the bridge
    const puffGeo = new THREE.IcosahedronGeometry(1, 2);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.16,
    });
    this.sceneryGeos.push(puffGeo);
    this.sceneryMats.push(cloudMat);

    const span = 420;
    for (let i = 0; i < 34; i++) {
      const cluster = new THREE.Group();
      const puffs = 4 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const mesh = new THREE.Mesh(puffGeo, cloudMat);
        const rx = 5 + ((i * 7 + p * 3) % 7);
        const ry = 2.6 + ((i + p) % 3) * 0.9;
        const rz = 5 + ((i * 5 + p * 2) % 8);
        mesh.scale.set(rx, ry, rz);
        mesh.position.set((p - 1.5) * 4.5, (p % 2) * 1.4, ((p * 3) % 4 - 1.5) * 3.2);
        cluster.add(mesh);
      }
      const side = i % 2 === 0 ? -1 : 1;
      const xOff = i % 5 === 0 ? (Math.random() - 0.5) * 40 : side * (22 + Math.random() * 88);
      const yOff = -14 - Math.random() * 26;
      const zOff = 40 - (i / 34) * span;
      cluster.position.set(xOff, yOff, zOff);
      this.biomeGroup.add(cluster);
      this.recyclingProps.push({ obj: cluster, span });
    }

    // 2. Industrial Suspension Bridge Towers flanking the track
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.78,
      roughness: 0.34,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.82,
      roughness: 0.42,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4 });
    this.sceneryMats.push(steelMat, darkSteelMat, beaconMat);

    const legGeo = new THREE.BoxGeometry(1.4, 38, 1.8);
    const crossGeo = new THREE.BoxGeometry(18.5, 1.4, 1.4);
    const cableGeo = new THREE.CylinderGeometry(0.14, 0.14, 48, 8);
    const beaconGeo = new THREE.BoxGeometry(1.6, 0.5, 0.8);
    this.sceneryGeos.push(legGeo, crossGeo, cableGeo, beaconGeo);

    const towerSpan = 360;
    for (let i = 0; i < 6; i++) {
      const tower = new THREE.Group();
      const leftLeg = new THREE.Mesh(legGeo, steelMat);
      leftLeg.position.set(-8.6, 7, 0);
      const rightLeg = new THREE.Mesh(legGeo, steelMat);
      rightLeg.position.set(8.6, 7, 0);

      const topCross = new THREE.Mesh(crossGeo, darkSteelMat);
      topCross.position.set(0, 23, 0);
      const midCross = new THREE.Mesh(crossGeo, steelMat);
      midCross.position.set(0, 14.5, 0);

      const leftBeacon = new THREE.Mesh(beaconGeo, beaconMat);
      leftBeacon.position.set(-8.6, 26.3, 0);
      const rightBeacon = new THREE.Mesh(beaconGeo, beaconMat);
      rightBeacon.position.set(8.6, 26.3, 0);

      // Angled suspension cables
      for (const sx of [-8.6, 8.6]) {
        const cFwd = new THREE.Mesh(cableGeo, darkSteelMat);
        cFwd.position.set(sx, 12, -16);
        cFwd.rotation.x = 0.72;
        const cBack = new THREE.Mesh(cableGeo, darkSteelMat);
        cBack.position.set(sx, 12, 16);
        cBack.rotation.x = -0.72;
        tower.add(cFwd, cBack);
      }

      tower.add(leftLeg, rightLeg, topCross, midCross, leftBeacon, rightBeacon);
      tower.position.set(0, 0, 20 - i * (towerSpan / 6));
      this.biomeGroup.add(tower);
      this.recyclingProps.push({ obj: tower, span: towerSpan });
    }
  }

  private buildCyberCityScenery(): void {
    const bldgMat = new THREE.MeshStandardMaterial({
      map: this.textures.cyberBuilding.map,
      emissive: 0xffffff,
      emissiveMap: this.textures.cyberBuilding.emissiveMap,
      emissiveIntensity: 1.25,
      roughness: 0.35,
      metalness: 0.65,
    });
    const cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, toneMapped: false });
    const magentaNeonMat = new THREE.MeshBasicMaterial({ color: 0xec4899, toneMapped: false });
    const holoMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    this.sceneryMats.push(bldgMat, cyanNeonMat, magentaNeonMat, holoMat);

    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const stripGeo = new THREE.BoxGeometry(0.4, 1, 0.4);
    const signGeo = new THREE.PlaneGeometry(8, 3.2);
    this.sceneryGeos.push(bldgGeo, stripGeo, signGeo);

    const span = 420;
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const group = new THREE.Group();
      const w = 10 + ((i * 7) % 12);
      const h = 48 + ((i * 19) % 72);
      const d = 10 + ((i * 11) % 12);

      const tower = new THREE.Mesh(bldgGeo, bldgMat);
      tower.scale.set(w, h, d);
      tower.position.y = h * 0.5 - 38;
      group.add(tower);

      // Vertical neon edge accent on inner face
      const accentMat = i % 3 === 0 ? magentaNeonMat : cyanNeonMat;
      const strip = new THREE.Mesh(stripGeo, accentMat);
      strip.scale.set(1, h * 0.85, 1);
      strip.position.set(-side * (w * 0.5 + 0.15), h * 0.45 - 38, d * 0.42);
      group.add(strip);

      // Occasional holographic billboard projecting toward highway
      if (i % 4 === 0) {
        const sign = new THREE.Mesh(signGeo, holoMat);
        sign.position.set(-side * (w * 0.5 + 4.4), 7 + (i % 3) * 5, 0);
        sign.rotation.y = side > 0 ? -Math.PI * 0.12 : Math.PI * 0.12;
        group.add(sign);
      }

      const xPos = side * (16 + w * 0.5 + (i % 3) * 9);
      const zPos = 40 - (i / 36) * span;
      group.position.set(xPos, 0, zPos);
      this.biomeGroup.add(group);
      this.recyclingProps.push({ obj: group, span });
    }

    // Midnight rain streaks around the player
    this.createAmbientParticles(260, 0x7dd3fc, 0.18, -36);
  }

  private buildLavaCanyonScenery(): void {
    // 1. Flowing molten lava river beneath the bridge
    const lavaGeo = new THREE.PlaneGeometry(240, 480);
    lavaGeo.rotateX(-Math.PI / 2);
    const lavaMat = new THREE.MeshStandardMaterial({
      map: this.textures.lavaFlow.map,
      emissive: 0xff6a00,
      emissiveMap: this.textures.lavaFlow.emissiveMap,
      emissiveIntensity: 1.85,
      roughness: 0.45,
      metalness: 0.1,
    });
    this.sceneryGeos.push(lavaGeo);
    this.sceneryMats.push(lavaMat);

    this.lavaPlane = new THREE.Mesh(lavaGeo, lavaMat);
    this.lavaPlane.position.set(0, -16, -120);
    this.biomeGroup.add(this.lavaPlane);

    // 2. Jagged volcanic basalt canyon cliffs & obsidian spires flanking the chasm
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x261a18,
      roughness: 0.9,
      metalness: 0.12,
      flatShading: true,
    });
    const magmaVeinMat = new THREE.MeshBasicMaterial({ color: 0xf97316, toneMapped: false });
    this.sceneryGeos.push(rockGeo);
    this.sceneryMats.push(rockMat, magmaVeinMat);

    const span = 420;
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cliff = new THREE.Group();
      const baseW = 14 + ((i * 5) % 12);
      const baseH = 26 + ((i * 13) % 34);

      const mainRock = new THREE.Mesh(rockGeo, rockMat);
      mainRock.scale.set(baseW, baseH, 12 + (i % 7) * 2);
      mainRock.rotation.set(0.2 * i, 0.5 * i, 0.1);
      mainRock.position.y = baseH * 0.32 - 18;
      cliff.add(mainRock);

      const spire = new THREE.Mesh(rockGeo, rockMat);
      spire.scale.set(baseW * 0.48, baseH * 0.85, baseW * 0.45);
      spire.position.set(-side * 4.5, baseH * 0.4 - 16, 4);
      cliff.add(spire);

      // Glowing lava crack at cliff base
      if (i % 3 === 0) {
        const glow = new THREE.Mesh(rockGeo, magmaVeinMat);
        glow.scale.set(2.5, 0.8, 6);
        glow.position.set(-side * (baseW * 0.55), -14.8, 0);
        cliff.add(glow);
      }

      cliff.position.set(side * (20 + baseW * 0.45 + (i % 3) * 6), 0, 40 - (i / 36) * span);
      this.biomeGroup.add(cliff);
      this.recyclingProps.push({ obj: cliff, span });
    }

    // Rising glowing ember particles
    this.createAmbientParticles(220, 0xfb923c, 0.32, 9.5);
  }

  private createAmbientParticles(count: number, colorHex: number, size: number, speedY: number): void {
    const positions = new Float32Array(count * 3);
    const vels = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = -12 + Math.random() * 34;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
      vels[i] = speedY * (0.75 + Math.random() * 0.5);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: colorHex,
      size,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sceneryGeos.push(geo);
    this.sceneryMats.push(mat);

    this.ambientParticles = new THREE.Points(geo, mat);
    this.ambientParticles.frustumCulled = false;
    this.ambientParticleVel = vels;
    this.biomeGroup.add(this.ambientParticles);
  }

  public update(dt: number, playerPos: THREE.Vector3): void {
    const cfg = BIOME_CONFIGS[this.activeBiome];

    // Keep sky dome & directional shadow frustum centered on player
    this.skyDome.position.set(playerPos.x, 0, playerPos.z);

    this.keyLight.position.set(
      playerPos.x + cfg.keyLightOffset[0],
      cfg.keyLightOffset[1],
      playerPos.z + cfg.keyLightOffset[2]
    );
    this.keyLight.target.position.set(playerPos.x, 0, playerPos.z - 16);
    this.keyLight.target.updateMatrixWorld();

    this.rimLight.position.set(playerPos.x - 22, 18, playerPos.z - 36);
    this.rimLight.target.position.set(playerPos.x, 0, playerPos.z - 8);
    this.rimLight.target.updateMatrixWorld();

    this.underLight.position.set(playerPos.x, -5.5, playerPos.z - 10);

    // Recycle flanking scenery infinitely ahead of player
    for (const item of this.recyclingProps) {
      if (item.obj.position.z > playerPos.z + 55) {
        item.obj.position.z -= item.span;
      } else if (item.obj.position.z < playerPos.z - item.span + 55) {
        item.obj.position.z += item.span;
      }
    }

    // Scroll molten lava river beneath player
    if (this.lavaPlane) {
      this.lavaPlane.position.z = playerPos.z - 120;
      this.textures.lavaFlow.map.offset.y -= dt * 0.16;
      this.textures.lavaFlow.emissiveMap.offset.y -= dt * 0.16;
    }

    // Animate rain streaks or rising volcanic embers around player
    if (this.ambientParticles && this.ambientParticleVel) {
      this.ambientParticles.position.set(0, 0, playerPos.z - 25);
      const attr = this.ambientParticles.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const count = this.ambientParticleVel.length;
      for (let i = 0; i < count; i++) {
        const vy = this.ambientParticleVel[i];
        arr[i * 3 + 1] += vy * dt;
        if (vy < 0 && arr[i * 3 + 1] < -10) {
          arr[i * 3 + 1] = 24;
        } else if (vy > 0 && arr[i * 3 + 1] > 22) {
          arr[i * 3 + 1] = -12;
        }
      }
      attr.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.clearBiomeScenery();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.skyTex?.dispose();
  }
}
