import * as THREE from 'three';
import { BIOME_CONFIGS } from './environments';
import { ProceduralTextureLibrary } from './proceduralTextures';
import { EnvironmentId, VisualBiomeId } from './types';

export interface DeckSegment {
  zStart: number; // closer to 0 (less negative)
  zEnd: number;   // further forward (more negative, zEnd < zStart)
  width: number;
  y: number;
  mesh: THREE.Group;
}

export type ObstacleKind =
  | 'glass_wall'
  | 'wood_crate'
  | 'explosive_barrel'
  | 'swinging_hammer'
  | 'moving_pillar'
  | 'boost_pad'
  | 'sky_ramp';

export interface CourseObstacle {
  id: number;
  kind: ObstacleKind;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  halfW: number;
  halfH: number;
  halfD: number;
  destroyed: boolean;
  triggered: boolean;
  // Kinematic parameters for hammers / moving pillars
  phase: number;
  speed: number;
  amplitude: number;
  pivotGroup?: THREE.Object3D;
  armLength?: number;
  baseX?: number;
}

/**
 * Deterministic pseudo-random generator so each named track feels crafted & repeatable,
 * while Endless Mode streams fresh high-intensity obstacle gauntlets indefinitely.
 */
class SeededRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s * 1664525 + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

export class CourseManager {
  public root = new THREE.Group();
  public segments: DeckSegment[] = [];
  public obstacles: CourseObstacle[] = [];
  public finishZ: number | null = null;
  public finishArch: THREE.Group | null = null;

  private textures: ProceduralTextureLibrary;
  private isSoftwareGl: boolean;
  private activeBiome: VisualBiomeId = 'sky_bridge';
  private activeEnvId: EnvironmentId = 'sky_bridge';
  private rng = new SeededRng(1337);
  private nextObsId = 1;
  private generatedUntilZ = 0;

  // Shared per-course materials & geometries for low draw-call overhead
  private deckMat!: THREE.MeshStandardMaterial;
  private girderMat!: THREE.MeshStandardMaterial;
  private edgeMat!: THREE.MeshBasicMaterial;
  private edgeMatAlt!: THREE.MeshBasicMaterial;
  private glassMat!: THREE.MeshPhysicalMaterial;
  private frameMat!: THREE.MeshStandardMaterial;
  private woodMat!: THREE.MeshStandardMaterial;
  private ironMat!: THREE.MeshStandardMaterial;
  private barrelMat!: THREE.MeshStandardMaterial;
  private hazardMat!: THREE.MeshStandardMaterial;
  private boostMat!: THREE.MeshBasicMaterial;
  private rampMat!: THREE.MeshStandardMaterial;
  private amberGlowMat!: THREE.MeshBasicMaterial;
  private redGlowMat!: THREE.MeshBasicMaterial;

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  // Reusable primitive geometries
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private cylGeo = new THREE.CylinderGeometry(1, 1, 1, 18);

  constructor(scene: THREE.Scene, textures: ProceduralTextureLibrary, isSoftwareGl: boolean) {
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;
    this.sharedGeos.push(this.boxGeo, this.cylGeo);
    scene.add(this.root);
  }

  private initBiomeMaterials(biome: VisualBiomeId): void {
    this.sharedMats.forEach((m) => m.dispose());
    this.sharedMats = [];
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.sharedMats.push(m);
      return m;
    };

    const cfg = BIOME_CONFIGS[biome];
    const deckSet =
      biome === 'sky_bridge'
        ? this.textures.skyDeck
        : biome === 'cyber_city'
        ? this.textures.cyberDeck
        : this.textures.lavaDeck;

    this.deckMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: deckSet.map,
        bumpMap: deckSet.bumpMap,
        bumpScale: biome === 'lava_canyon' ? 0.14 : 0.08,
        roughnessMap: deckSet.roughnessMap,
        roughness: biome === 'cyber_city' ? 0.42 : 0.72,
        metalness: biome === 'sky_bridge' ? 0.62 : biome === 'cyber_city' ? 0.45 : 0.28,
        emissive: deckSet.emissiveMap ? 0xffffff : 0x000000,
        emissiveMap: deckSet.emissiveMap ?? null,
        emissiveIntensity: biome === 'lava_canyon' ? 1.45 : biome === 'cyber_city' ? 1.1 : 0,
      })
    );

    this.girderMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: biome === 'sky_bridge' ? 0x475569 : biome === 'cyber_city' ? 0x1e293b : 0x3b231c,
        metalness: 0.78,
        roughness: 0.36,
      })
    );

    this.edgeMat = trackMat(
      new THREE.MeshBasicMaterial({ color: cfg.edgeStripColor, toneMapped: false })
    );
    this.edgeMatAlt = trackMat(
      new THREE.MeshBasicMaterial({ color: cfg.secondaryEdgeColor, toneMapped: false })
    );

    // Tempered glass panel: full physical sheen with software-WebGL transmission guard
    this.glassMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: cfg.glassTint,
        map: this.textures.glassPanel.map,
        roughnessMap: this.textures.glassPanel.roughnessMap,
        roughness: 0.06,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transmission: this.isSoftwareGl ? 0 : 0.72,
        ior: 1.52,
        thickness: 0.5,
        transparent: true,
        opacity: this.isSoftwareGl ? 0.54 : 0.92,
        envMapIntensity: 1.9,
      })
    );

    this.frameMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.88,
        roughness: 0.25,
      })
    );

    this.woodMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.woodCrate.map,
        bumpMap: this.textures.woodCrate.bumpMap,
        bumpScale: 0.09,
        roughnessMap: this.textures.woodCrate.roughnessMap,
        roughness: 0.85,
        metalness: 0.04,
      })
    );

    this.ironMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e242c,
        metalness: 0.85,
        roughness: 0.38,
      })
    );

    this.barrelMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.barrel.map,
        bumpMap: this.textures.barrel.bumpMap,
        bumpScale: 0.08,
        roughnessMap: this.textures.barrel.roughnessMap,
        roughness: 0.42,
        metalness: 0.58,
      })
    );

    this.hazardMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.hazardMetal.map,
        bumpMap: this.textures.hazardMetal.bumpMap,
        bumpScale: 0.08,
        roughnessMap: this.textures.hazardMetal.roughnessMap,
        roughness: 0.4,
        metalness: 0.76,
      })
    );

    this.boostMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.boostChevron,
        color: 0xffffff,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        toneMapped: false,
      })
    );

    this.rampMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.72,
        roughness: 0.32,
      })
    );

    this.amberGlowMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, toneMapped: false })
    );
    this.redGlowMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false })
    );
  }

  public buildCourse(envId: EnvironmentId, biome: VisualBiomeId, courseLength: number): void {
    this.clearCourse();
    this.activeEnvId = envId;
    this.activeBiome = biome;
    this.initBiomeMaterials(biome);

    const seedMap: Record<EnvironmentId, number> = {
      sky_bridge: 104729,
      cyber_city: 208493,
      lava_canyon: 391847,
      endless: Math.floor(Date.now() % 1000000) + 777,
    };
    this.rng = new SeededRng(seedMap[envId]);
    this.nextObsId = 1;
    this.generatedUntilZ = 24;

    // Opening runway deck (safe acceleration zone from +24 down to -110)
    this.addDeckSegment(24, -110, 12.2, 0);
    // Welcoming opening boost pad so player hits shatter velocity early
    this.spawnBoostPad(0, -42);
    // First dramatic tempered glass showcase wall right down the centerline
    this.spawnGlassWall(0, -86, 6.2, 3.6);
    this.generatedUntilZ = -110;

    if (courseLength > 0) {
      this.finishZ = -courseLength;
      while (this.generatedUntilZ > this.finishZ + 85) {
        this.appendSector(Math.abs(this.generatedUntilZ) / courseLength);
      }
      // Final turbo sprint runway + illuminated finish archway
      this.addDeckSegment(this.generatedUntilZ, this.finishZ - 75, 12.4, 0);
      this.spawnBoostPad(0, this.finishZ + 52);
      this.spawnGlassWall(0, this.finishZ + 18, 8.8, 4.0);
      this.finishArch = this.buildFinishArch(this.finishZ);
      this.root.add(this.finishArch);
      this.generatedUntilZ = this.finishZ - 75;
    } else {
      // Endless Mode: generate first 460 meters ahead
      this.finishZ = null;
      this.streamEndlessAhead(0);
    }
  }

  public streamEndlessAhead(playerZ: number): void {
    if (this.activeEnvId !== 'endless') return;

    while (this.generatedUntilZ > playerZ - 380) {
      const distProgress = Math.min(Math.abs(this.generatedUntilZ) / 2800, 1.35);
      this.appendSector(distProgress);
    }

    // Prune passed segments & obstacles far behind camera
    const cullZ = playerZ + 55;
    while (this.segments.length > 0 && this.segments[0].zEnd > cullZ) {
      const seg = this.segments.shift()!;
      this.root.remove(seg.mesh);
    }
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      if (this.obstacles[i].z > cullZ) {
        this.root.remove(this.obstacles[i].mesh);
        this.obstacles.splice(i, 1);
      }
    }
  }

  private appendSector(difficulty: number): void {
    const roll = this.rng.next();
    const z0 = this.generatedUntilZ;

    if (roll < 0.22) {
      // SECTOR A: Glass Shatter Gauntlet + Boost Strip
      const len = 105;
      this.addDeckSegment(z0, z0 - len, 12.2, 0);
      this.spawnBoostPad(this.rng.range(-2.2, 2.2), z0 - 16);
      this.spawnGlassWall(-2.5, z0 - 42, 4.8, 3.5);
      this.spawnGlassWall(2.5, z0 - 66, 4.8, 3.5);
      this.spawnGlassWall(0, z0 - 92, 7.2, 3.8);
      this.generatedUntilZ = z0 - len;
    } else if (roll < 0.42) {
      // SECTOR B: Sky Ramp Launch over Wide Chasm Gap
      const rampDeckLen = 50;
      const gapLen = 22 + Math.min(difficulty * 8, 9);
      const landingLen = 65;

      this.addDeckSegment(z0, z0 - rampDeckLen, 12.0, 0);
      this.spawnBoostPad(0, z0 - 16);
      this.spawnSkyRamp(0, z0 - rampDeckLen + 5.5, 7.6);
      // Optional glass wall positioned at landing for epic mid-air/touchdown shatter!
      this.addDeckSegment(z0 - rampDeckLen - gapLen, z0 - rampDeckLen - gapLen - landingLen, 12.6, 0);
      this.spawnGlassWall(0, z0 - rampDeckLen - gapLen - 22, 6.8, 3.6);
      this.spawnWoodCrateCluster(this.rng.next() > 0.5 ? -3.0 : 3.0, z0 - rampDeckLen - gapLen - 46);
      this.generatedUntilZ = z0 - rampDeckLen - gapLen - landingLen;
    } else if (roll < 0.62) {
      // SECTOR C: Explosive Barrel Chain-Reaction Arena
      const len = 100;
      this.addDeckSegment(z0, z0 - len, 12.2, 0);
      const side = this.rng.next() > 0.5 ? 1 : -1;
      this.spawnWoodCrateCluster(-side * 2.6, z0 - 24);
      this.spawnExplosiveBarrel(side * 1.4, z0 - 46);
      this.spawnGlassWall(side * 1.6, z0 - 52, 5.4, 3.5);
      this.spawnWoodCrateCluster(-side * 2.0, z0 - 50);
      this.spawnExplosiveBarrel(0, z0 - 78);
      this.spawnWoodCrateCluster(-2.8, z0 - 82);
      this.spawnWoodCrateCluster(2.8, z0 - 82);
      this.generatedUntilZ = z0 - len;
    } else if (roll < 0.82) {
      // SECTOR D: Heavy Swinging Hammers & Moving Piston Slalom
      const len = 115;
      this.addDeckSegment(z0, z0 - len, 11.6, 0);
      const speedScale = 1 + Math.min(difficulty * 0.45, 0.65);
      this.spawnSwingingHammer(z0 - 26, 2.0 * speedScale, 0);
      this.spawnMovingPillar(z0 - 58, 2.2 * speedScale, Math.PI * 0.5);
      this.spawnSwingingHammer(z0 - 90, 2.35 * speedScale, Math.PI);
      this.spawnBoostPad(0, z0 - 104);
      this.generatedUntilZ = z0 - len;
    } else {
      // SECTOR E: Narrow Balance Beam + Precision Crates
      const leadLen = 28;
      const narrowLen = 68;
      const exitLen = 36;
      const narrowW = Math.max(5.6, 6.8 - difficulty * 0.8);

      this.addDeckSegment(z0, z0 - leadLen, 11.8, 0);
      this.addDeckSegment(z0 - leadLen, z0 - leadLen - narrowLen, narrowW, 0);
      this.spawnBoostPad(0, z0 - leadLen - 12);
      this.spawnGlassWall(0, z0 - leadLen - 34, narrowW - 0.8, 3.2);
      this.spawnExplosiveBarrel(this.rng.range(-1.1, 1.1), z0 - leadLen - 54);
      this.addDeckSegment(z0 - leadLen - narrowLen, z0 - leadLen - narrowLen - exitLen, 12.2, 0);
      this.spawnMovingPillar(z0 - leadLen - narrowLen - 20, 2.1, 0);
      this.generatedUntilZ = z0 - leadLen - narrowLen - exitLen;
    }
  }

  private addDeckSegment(zStart: number, zEnd: number, width: number, y: number): void {
    const length = zStart - zEnd;
    const zMid = (zStart + zEnd) * 0.5;
    const group = new THREE.Group();

    // 1. Primary deck surface (top sits strictly at y)
    const deckThickness = 0.85;
    const deck = new THREE.Mesh(this.boxGeo, this.deckMat);
    deck.scale.set(width, deckThickness, length);
    deck.position.set(0, y - deckThickness * 0.5, zMid);
    deck.receiveShadow = !this.isSoftwareGl;
    group.add(deck);

    // 2. Under-bridge structural steel spine girder
    const spine = new THREE.Mesh(this.boxGeo, this.girderMat);
    spine.scale.set(width * 0.72, 1.35, length);
    spine.position.set(0, y - deckThickness - 0.65, zMid);
    group.add(spine);

    // 3. Left & right structural edge curbs + glowing neon edge strips
    const sideOffset = width * 0.5 + 0.16;
    for (const dir of [-1, 1]) {
      const curb = new THREE.Mesh(this.boxGeo, this.girderMat);
      curb.scale.set(0.36, 0.42, length);
      curb.position.set(dir * sideOffset, y - 0.08, zMid);
      group.add(curb);

      const neonStrip = new THREE.Mesh(
        this.boxGeo,
        dir < 0 ? this.edgeMat : this.edgeMatAlt
      );
      neonStrip.scale.set(0.14, 0.14, length);
      neonStrip.position.set(dir * (width * 0.5 + 0.05), y + 0.14, zMid);
      group.add(neonStrip);
    }

    // 4. Periodic architectural overhead ribs (Cyber City holo gates / Sky Bridge trusses)
    const ribStep = 36;
    for (let z = zStart - 18; z > zEnd + 10; z -= ribStep) {
      if (this.activeBiome === 'cyber_city') {
        const postL = new THREE.Mesh(this.boxGeo, this.girderMat);
        postL.scale.set(0.32, 4.6, 0.32);
        postL.position.set(-sideOffset - 0.1, y + 2.3, z);
        const postR = new THREE.Mesh(this.boxGeo, this.girderMat);
        postR.scale.set(0.32, 4.6, 0.32);
        postR.position.set(sideOffset + 0.1, y + 2.3, z);
        const bar = new THREE.Mesh(this.boxGeo, this.edgeMatAlt);
        bar.scale.set(width + 0.9, 0.18, 0.18);
        bar.position.set(0, y + 4.55, z);
        group.add(postL, postR, bar);
      } else if (this.activeBiome === 'lava_canyon') {
        for (const dir of [-1, 1]) {
          const pylon = new THREE.Mesh(this.boxGeo, this.girderMat);
          pylon.scale.set(0.55, 2.2, 0.55);
          pylon.position.set(dir * (sideOffset + 0.25), y + 0.9, z);
          const cap = new THREE.Mesh(this.boxGeo, this.amberGlowMat);
          cap.scale.set(0.45, 0.22, 0.45);
          cap.position.set(dir * (sideOffset + 0.25), y + 2.08, z);
          group.add(pylon, cap);
        }
      }
    }

    this.root.add(group);
    this.segments.push({ zStart, zEnd, width, y, mesh: group });
  }

  private spawnGlassWall(x: number, z: number, width: number, height: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    // 1. Grounded steel mounting base track
    const base = new THREE.Mesh(this.boxGeo, this.frameMat);
    base.scale.set(width + 0.32, 0.22, 0.56);
    base.position.y = 0.11;
    group.add(base);

    // 2. Side vertical steel clamps
    for (const dir of [-1, 1]) {
      const clamp = new THREE.Mesh(this.boxGeo, this.frameMat);
      clamp.scale.set(0.24, height + 0.15, 0.38);
      clamp.position.set(dir * (width * 0.5 + 0.08), height * 0.5 + 0.1, 0);
      group.add(clamp);

      const led = new THREE.Mesh(this.boxGeo, this.edgeMat);
      led.scale.set(0.08, height * 0.85, 0.44);
      led.position.set(dir * (width * 0.5 + 0.08), height * 0.5 + 0.15, 0);
      group.add(led);
    }

    // 3. Thick tempered glass slab
    const pane = new THREE.Mesh(this.boxGeo, this.glassMat);
    pane.scale.set(width, height, 0.18);
    pane.position.y = height * 0.5 + 0.18;
    pane.renderOrder = 2;
    group.add(pane);

    this.root.add(group);
    this.obstacles.push({
      id: this.nextObsId++,
      kind: 'glass_wall',
      mesh: group,
      x,
      y: 0,
      z,
      halfW: width * 0.5,
      halfH: height * 0.5 + 0.2,
      halfD: 0.45,
      destroyed: false,
      triggered: false,
      phase: 0,
      speed: 0,
      amplitude: 0,
    });
  }

  private spawnWoodCrateCluster(centerX: number, z: number): void {
    // 2 stacked or side-by-side composite reinforced wooden crates
    const offsets = [
      { dx: -0.95, dy: 0 },
      { dx: 0.95, dy: 0 },
      { dx: 0, dy: 1.65 },
    ];
    for (const off of offsets) {
      const x = THREE.MathUtils.clamp(centerX + off.dx, -4.6, 4.6);
      const group = new THREE.Group();
      group.position.set(x, off.dy, z);

      const s = 1.62;
      const body = new THREE.Mesh(this.boxGeo, this.woodMat);
      body.scale.set(s, s, s);
      body.position.y = s * 0.5;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = !this.isSoftwareGl;
      group.add(body);

      // Composite dark iron corner straps (top & bottom rims)
      for (const ry of [0.14, s - 0.14]) {
        const band = new THREE.Mesh(this.boxGeo, this.ironMat);
        band.scale.set(s + 0.08, 0.16, s + 0.08);
        band.position.y = ry;
        group.add(band);
      }

      this.root.add(group);
      this.obstacles.push({
        id: this.nextObsId++,
        kind: 'wood_crate',
        mesh: group,
        x,
        y: off.dy,
        z,
        halfW: s * 0.52,
        halfH: s * 0.52,
        halfD: s * 0.52,
        destroyed: false,
        triggered: false,
        phase: 0,
        speed: 0,
        amplitude: 0,
      });
    }
  }

  private spawnExplosiveBarrel(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const h = 1.95;
    const r = 0.68;

    // 1. Main ribbed crimson drum
    const drum = new THREE.Mesh(this.cylGeo, this.barrelMat);
    drum.scale.set(r, h, r);
    drum.position.y = h * 0.5;
    drum.castShadow = !this.isSoftwareGl;
    group.add(drum);

    // 2. Top & bottom rolled dark steel rims
    for (const ry of [0.1, h - 0.08]) {
      const rim = new THREE.Mesh(this.cylGeo, this.ironMat);
      rim.scale.set(r * 1.06, 0.14, r * 1.06);
      rim.position.y = ry;
      group.add(rim);
    }

    // 3. Glowing red warning detonator beacon cap
    const cap = new THREE.Mesh(this.cylGeo, this.redGlowMat);
    cap.scale.set(0.24, 0.14, 0.24);
    cap.position.y = h + 0.06;
    group.add(cap);

    this.root.add(group);
    this.obstacles.push({
      id: this.nextObsId++,
      kind: 'explosive_barrel',
      mesh: group,
      x,
      y: 0,
      z,
      halfW: r * 1.25,
      halfH: h * 0.55,
      halfD: r * 1.25,
      destroyed: false,
      triggered: false,
      phase: 0,
      speed: 0,
      amplitude: 0,
    });
  }

  private spawnSwingingHammer(z: number, speed: number, phase: number): void {
    const group = new THREE.Group();
    group.position.set(0, 0, z);

    const gantryH = 8.4;
    const armLen = 6.7;

    // 1. Industrial steel gantry arch grounded outside the track
    for (const dir of [-1, 1]) {
      const col = new THREE.Mesh(this.boxGeo, this.girderMat);
      col.scale.set(0.75, gantryH, 0.85);
      col.position.set(dir * 6.4, gantryH * 0.5, 0);
      group.add(col);
    }
    const crossBeam = new THREE.Mesh(this.boxGeo, this.hazardMat);
    crossBeam.scale.set(13.6, 0.8, 0.95);
    crossBeam.position.set(0, gantryH, 0);
    group.add(crossBeam);

    // 2. Overhead pivot drum housing
    const hub = new THREE.Mesh(this.cylGeo, this.ironMat);
    hub.rotation.x = Math.PI * 0.5;
    hub.scale.set(0.62, 1.15, 0.62);
    hub.position.set(0, gantryH - 0.15, 0);
    group.add(hub);

    // 3. Swinging pendulum arm & chamfered heavy hammerhead
    const pivot = new THREE.Group();
    pivot.position.set(0, gantryH - 0.15, 0);

    const arm = new THREE.Mesh(this.boxGeo, this.ironMat);
    arm.scale.set(0.36, armLen, 0.36);
    arm.position.y = -armLen * 0.5;
    pivot.add(arm);

    const head = new THREE.Mesh(this.boxGeo, this.hazardMat);
    head.scale.set(2.55, 1.55, 1.45);
    head.position.y = -armLen;
    head.castShadow = !this.isSoftwareGl;
    pivot.add(head);

    // Warning light strips on hammerhead faces
    const warnStrip = new THREE.Mesh(this.boxGeo, this.amberGlowMat);
    warnStrip.scale.set(2.62, 0.22, 1.52);
    warnStrip.position.y = -armLen;
    pivot.add(warnStrip);

    group.add(pivot);
    this.root.add(group);

    this.obstacles.push({
      id: this.nextObsId++,
      kind: 'swinging_hammer',
      mesh: group,
      x: 0,
      y: gantryH - 0.15 - armLen,
      z,
      halfW: 1.32,
      halfH: 0.9,
      halfD: 0.85,
      destroyed: false,
      triggered: false,
      phase,
      speed,
      amplitude: 0.82, // radians (~47 deg sweep)
      pivotGroup: pivot,
      armLength: armLen,
    });
  }

  private spawnMovingPillar(z: number, speed: number, phase: number): void {
    const group = new THREE.Group();
    group.position.set(0, 0, z);

    // 1. Floor hydraulic slider rail across track
    const rail = new THREE.Mesh(this.boxGeo, this.ironMat);
    rail.scale.set(11.4, 0.14, 0.9);
    rail.position.y = 0.07;
    group.add(rail);

    // 2. Moving armored piston pillar group
    const slider = new THREE.Group();
    const pillarH = 4.2;

    const basePlate = new THREE.Mesh(this.boxGeo, this.ironMat);
    basePlate.scale.set(2.05, 0.36, 1.65);
    basePlate.position.y = 0.24;
    slider.add(basePlate);

    const body = new THREE.Mesh(this.boxGeo, this.hazardMat);
    body.scale.set(1.65, pillarH, 1.35);
    body.position.y = pillarH * 0.5 + 0.3;
    body.castShadow = !this.isSoftwareGl;
    slider.add(body);

    const topCap = new THREE.Mesh(this.boxGeo, this.amberGlowMat);
    topCap.scale.set(1.75, 0.24, 1.45);
    topCap.position.y = pillarH + 0.4;
    slider.add(topCap);

    group.add(slider);
    this.root.add(group);

    this.obstacles.push({
      id: this.nextObsId++,
      kind: 'moving_pillar',
      mesh: group,
      x: 0,
      y: 0,
      z,
      halfW: 0.95,
      halfH: pillarH * 0.5 + 0.3,
      halfD: 0.82,
      destroyed: false,
      triggered: false,
      phase,
      speed,
      amplitude: 4.1,
      pivotGroup: slider,
      baseX: 0,
    });
  }

  private spawnBoostPad(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const w = 3.2;
    const len = 8.2;

    // 1. Metallic housing frame
    const frame = new THREE.Mesh(this.boxGeo, this.frameMat);
    frame.scale.set(w + 0.4, 0.09, len + 0.4);
    frame.position.y = 0.045;
    group.add(frame);

    // 2. Glowing animated chevron strip
    const pad = new THREE.Mesh(this.boxGeo, this.boostMat);
    pad.scale.set(w, 0.05, len);
    pad.position.y = 0.095;
    group.add(pad);

    // 3. Side cyan guide strips
    for (const dir of [-1, 1]) {
      const rail = new THREE.Mesh(this.boxGeo, this.edgeMat);
      rail.scale.set(0.14, 0.16, len + 0.2);
      rail.position.set(dir * (w * 0.5 + 0.16), 0.11, 0);
      group.add(rail);
    }

    this.root.add(group);
    this.obstacles.push({
      id: this.nextObsId++,
      kind: 'boost_pad',
      mesh: group,
      x,
      y: 0,
      z,
      halfW: w * 0.55,
      halfH: 0.6,
      halfD: len * 0.5,
      destroyed: false,
      triggered: false,
      phase: 0,
      speed: 0,
      amplitude: 0,
    });
  }

  private spawnSkyRamp(x: number, z: number, width: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const len = 9.5;
    const angle = 0.23; // ~13 degrees upward launch
    const rise = Math.sin(angle) * len;

    // 1. Sloped steel deck ramp
    const deck = new THREE.Mesh(this.boxGeo, this.rampMat);
    deck.scale.set(width, 0.36, len);
    deck.position.set(0, rise * 0.5, 0);
    deck.rotation.x = angle;
    group.add(deck);

    // 2. Glowing boost chevron surface on top of ramp
    const chev = new THREE.Mesh(this.boxGeo, this.boostMat);
    chev.scale.set(width - 0.9, 0.06, len - 0.4);
    chev.position.set(0, rise * 0.5 + 0.21, 0);
    chev.rotation.x = angle;
    group.add(chev);

    // 3. Support struts at launch lip
    for (const dir of [-1, 1]) {
      const strut = new THREE.Mesh(this.boxGeo, this.girderMat);
      strut.scale.set(0.45, rise + 0.2, 0.55);
      strut.position.set(dir * (width * 0.44), rise * 0.5, -len * 0.46);
      group.add(strut);

      const rail = new THREE.Mesh(this.boxGeo, this.edgeMat);
      rail.scale.set(0.18, 0.24, len);
      rail.position.set(dir * (width * 0.5 + 0.08), rise * 0.5 + 0.24, 0);
      rail.rotation.x = angle;
      group.add(rail);
    }

    this.root.add(group);
    this.obstacles.push({
      id: this.nextObsId++,
      kind: 'sky_ramp',
      mesh: group,
      x,
      y: 0,
      z,
      halfW: width * 0.52,
      halfH: rise + 0.5,
      halfD: len * 0.5,
      destroyed: false,
      triggered: false,
      phase: 0,
      speed: 0,
      amplitude: rise,
    });
  }

  private buildFinishArch(z: number): THREE.Group {
    const arch = new THREE.Group();
    arch.position.set(0, 0, z);

    const h = 8.6;
    for (const dir of [-1, 1]) {
      const pillar = new THREE.Mesh(this.boxGeo, this.frameMat);
      pillar.scale.set(1.1, h, 1.3);
      pillar.position.set(dir * 6.4, h * 0.5, 0);
      arch.add(pillar);

      const glow = new THREE.Mesh(this.boxGeo, this.edgeMat);
      glow.scale.set(0.28, h - 0.6, 1.42);
      glow.position.set(dir * 5.85, h * 0.5, 0);
      arch.add(glow);
    }

    const banner = new THREE.Mesh(this.boxGeo, this.frameMat);
    banner.scale.set(14.2, 1.5, 1.4);
    banner.position.set(0, h, 0);
    arch.add(banner);

    const lightBar = new THREE.Mesh(this.boxGeo, this.amberGlowMat);
    lightBar.scale.set(13.2, 0.42, 1.5);
    lightBar.position.set(0, h - 0.65, 0);
    arch.add(lightBar);

    return arch;
  }

  public update(elapsedSec: number, dt: number): void {
    // Scroll glowing boost chevrons forward
    this.textures.boostChevron.offset.y -= dt * 2.8;

    // Update swinging hammers & sliding pistons
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;

      if (obs.kind === 'swinging_hammer' && obs.pivotGroup && obs.armLength) {
        const theta = Math.sin(elapsedSec * obs.speed + obs.phase) * obs.amplitude;
        obs.pivotGroup.rotation.z = theta;
        // Compute world position of hammerhead for exact sphere collision
        const pivotY = obs.pivotGroup.position.y;
        obs.x = Math.sin(theta) * obs.armLength;
        obs.y = pivotY - Math.cos(theta) * obs.armLength;
      } else if (obs.kind === 'moving_pillar' && obs.pivotGroup) {
        const x = Math.sin(elapsedSec * obs.speed + obs.phase) * obs.amplitude;
        obs.pivotGroup.position.x = x;
        obs.x = x;
      }
    }
  }

  public getDeckAt(x: number, z: number): DeckSegment | null {
    for (const seg of this.segments) {
      if (z <= seg.zStart + 0.5 && z >= seg.zEnd - 0.5) {
        if (Math.abs(x) <= seg.width * 0.5 + 0.42) {
          return seg;
        }
      }
    }
    return null;
  }

  public clearCourse(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.segments = [];
    this.obstacles = [];
    this.finishArch = null;
    this.finishZ = null;
  }

  public dispose(): void {
    this.clearCourse();
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
