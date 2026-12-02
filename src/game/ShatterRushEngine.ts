import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ProceduralAudioEngine } from './audioEngine';
import { CourseManager, CourseObstacle } from './courseBuilder';
import { BIOME_CONFIGS, EnvironmentBackdropManager } from './environments';
import { createProceduralTextureLibrary, ProceduralTextureLibrary } from './proceduralTextures';
import { ShatterPhysicsSystem } from './shatterPhysics';
import {
  ENVIRONMENTS,
  EnvironmentId,
  FailReason,
  GamePhase,
  HudTelemetry,
  ImpactCallout,
  VisualBiomeId,
} from './types';

export interface EngineCallbacks {
  onTelemetry: (telemetry: HudTelemetry) => void;
  onCallout: (callout: ImpactCallout) => void;
  onRunEnded: (result: {
    envId: EnvironmentId;
    score: number;
    distanceM: number;
    finished: boolean;
  }) => { isNewBest: boolean; newlyUnlockedEnv: EnvironmentId | null };
  onWebGlContextLost: () => void;
}

const SPHERE_RADIUS = 0.86;
const KMH_PER_MPS = 4.15;
const SHATTER_SPEED_KMH = 160;
const ENDLESS_BIOMES: VisualBiomeId[] = ['cyber_city', 'lava_canyon', 'sky_bridge'];

// Pre-allocated math helpers (zero GC inside animation loop)
const _rollAxis = new THREE.Vector3();
const _deltaQuat = new THREE.Quaternion();
const _impactPos = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ShatterRushEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envMapRT: THREE.WebGLRenderTarget;
  private textures: ProceduralTextureLibrary;
  private backdrop: EnvironmentBackdropManager;
  private course: CourseManager;
  private shatter: ShatterPhysicsSystem;
  public audio: ProceduralAudioEngine;

  // Player composite chrome sphere & contact grounding
  private sphereRoot = new THREE.Group();
  private sphereVisual = new THREE.Group();
  private sphereGlowMat!: THREE.MeshStandardMaterial;
  private sphereHaloMat!: THREE.MeshBasicMaterial;
  private contactShadowMesh!: THREE.Mesh;
  private playerGeos: THREE.BufferGeometry[] = [];
  private playerMats: THREE.Material[] = [];

  // Game & Physics State
  private phase: GamePhase = 'menu';
  private envId: EnvironmentId = 'sky_bridge';
  private activeBiome: VisualBiomeId = 'sky_bridge';
  private courseLengthM = 1650;
  private endlessBiomeIndex = 0;

  private pos = new THREE.Vector3(0, SPHERE_RADIUS, 0);
  private vel = new THREE.Vector3(0, 0, 0); // Forward is -Z
  private isGrounded = true;
  private wasGrounded = true;
  private airtimeSec = 0;
  private bounceLockSec = 0;

  private turboCharge = 65; // 0..100
  private isBoosting = false;
  private boostPadTimer = 0;
  private score = 0;
  private combo = 1;
  private comboTimer = 0;
  private shatteredCount = 0;
  private topSpeedKmh = 0;
  private elapsedSec = 0;
  private failReason: FailReason = null;
  private newlyUnlockedEnv: EnvironmentId | null = null;
  private isNewBest = false;

  // Camera & Juice State
  private hitStopTimer = 0;
  private shakeIntensity = 0;
  private cameraBank = 0;
  private menuOrbitAngle = 0;
  private calloutSeq = 1;

  // Input State
  private keys = {
    left: false,
    right: false,
    boost: false,
  };
  private touchBoostActive = false;
  private touchSteerTarget = 0; // -1..1
  private activePointerId: number | null = null;
  private lastPointerX = 0;

  // Loop & Timers
  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialAudioEnabled: boolean,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new ProceduralAudioEngine(initialAudioEnabled);

    // 1. Renderer setup following Three.js PBR + Software WebGL Guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    // 2. Scene & Studio RoomEnvironment Reflection Map (PMREM)
    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envMapRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envMapRT.texture;
    pmremGenerator.dispose();

    // 3. Perspective Camera
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(container.clientHeight || window.innerHeight, 1);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.2, 520);

    // 4. Procedural PBR Textures & World Systems
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextureLibrary(maxAniso);
    this.backdrop = new EnvironmentBackdropManager(this.scene, this.textures, this.isSoftwareGl);
    this.course = new CourseManager(this.scene, this.textures, this.isSoftwareGl);
    this.shatter = new ShatterPhysicsSystem(this.scene);

    // 5. Build Composite Chrome Racing Sphere
    this.buildPlayerSphere();

    // 6. Load initial environment (Sky Bridge live in menu background)
    this.loadEnvironment('sky_bridge', false);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 7. Attach input & resize listeners
    this.bindEvents();

    // 8. Start animation loop
    this.lastTimestamp = performance.now();
    this.emitTelemetry();
    this.scheduleNextFrame();
  }

  private buildPlayerSphere(): void {
    // 1. Primary Mirror-Polished Chrome/Steel Core
    const coreGeo = new THREE.SphereGeometry(SPHERE_RADIUS, 36, 28);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8f1fa,
      map: this.textures.chromeSphere.map,
      bumpMap: this.textures.chromeSphere.bumpMap,
      bumpScale: 0.04,
      roughnessMap: this.textures.chromeSphere.roughnessMap,
      metalness: 0.96,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.85,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.castShadow = !this.isSoftwareGl;
    coreMesh.receiveShadow = !this.isSoftwareGl;
    this.sphereVisual.add(coreMesh);

    // 2. Machined Dark-Titanium Equatorial Gyro Ring
    const eqRingGeo = new THREE.TorusGeometry(SPHERE_RADIUS * 0.995, 0.052, 12, 40);
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.88,
      roughness: 0.34,
    });
    const eqRing = new THREE.Mesh(eqRingGeo, titaniumMat);
    eqRing.rotation.x = Math.PI * 0.5;
    this.sphereVisual.add(eqRing);

    // 3. Glowing Cyan Plasma Core Inlay Ring (intensifies at shatter speed & turbo)
    const plasmaRingGeo = new THREE.TorusGeometry(SPHERE_RADIUS * 1.004, 0.026, 10, 40);
    this.sphereGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.1,
    });
    const plasmaRing = new THREE.Mesh(plasmaRingGeo, this.sphereGlowMat);
    plasmaRing.rotation.x = Math.PI * 0.5;
    this.sphereVisual.add(plasmaRing);

    // 4. Perpendicular Meridian Bevel Rings (makes rolling rotation vividly readable)
    const merRing1 = new THREE.Mesh(eqRingGeo, titaniumMat);
    merRing1.scale.setScalar(0.992);
    this.sphereVisual.add(merRing1);

    const merRing2 = new THREE.Mesh(plasmaRingGeo, this.sphereGlowMat);
    merRing2.rotation.y = Math.PI * 0.5;
    merRing2.scale.setScalar(0.996);
    this.sphereVisual.add(merRing2);

    // 5. Recessed Polar Hub Caps
    const capGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.08, 16);
    for (const dir of [-1, 1]) {
      const cap = new THREE.Mesh(capGeo, titaniumMat);
      cap.position.y = dir * (SPHERE_RADIUS - 0.02);
      this.sphereVisual.add(cap);
    }

    // 6. Subtle trailing plasma aura ring behind sphere (only glows at high velocity)
    const haloGeo = new THREE.RingGeometry(0.42, 0.92, 24);
    this.sphereHaloMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const halo = new THREE.Mesh(haloGeo, this.sphereHaloMat);
    halo.position.set(0, 0, 0.65);

    this.sphereRoot.add(this.sphereVisual);
    this.sphereRoot.add(halo);
    this.scene.add(this.sphereRoot);

    // 7. Grounded Contact Shadow Disc beneath the sphere
    const shadowGeo = new THREE.PlaneGeometry(2.5, 2.5);
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadowMesh.position.set(0, 0.025, 0);
    this.scene.add(this.contactShadowMesh);

    this.playerGeos.push(coreGeo, eqRingGeo, plasmaRingGeo, capGeo, haloGeo, shadowGeo);
    this.playerMats.push(coreMat, titaniumMat, this.sphereGlowMat, this.sphereHaloMat, shadowMat);
  }

  public loadEnvironment(envId: EnvironmentId, startImmediately: boolean): void {
    const meta = ENVIRONMENTS.find((e) => e.id === envId) ?? ENVIRONMENTS[0];
    this.envId = meta.id;
    this.courseLengthM = meta.courseLength;
    this.endlessBiomeIndex = 0;
    this.activeBiome = meta.id === 'endless' ? ENDLESS_BIOMES[0] : meta.biome;

    this.backdrop.applyBiome(this.activeBiome, this.renderer);
    this.course.buildCourse(this.envId, this.activeBiome, this.courseLengthM);
    this.resetRunState(startImmediately ? 'playing' : 'menu');
  }

  public startRace(): void {
    this.audio.unlock();
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.emitTelemetry();
      return;
    }
    this.course.buildCourse(this.envId, this.activeBiome, this.courseLengthM);
    this.resetRunState('playing');
  }

  public instantRestart(): void {
    this.audio.unlock();
    if (this.envId === 'endless') {
      this.endlessBiomeIndex = 0;
      this.activeBiome = ENDLESS_BIOMES[0];
      this.backdrop.applyBiome(this.activeBiome, this.renderer);
    }
    this.course.buildCourse(this.envId, this.activeBiome, this.courseLengthM);
    this.resetRunState('playing');
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase !== 'playing') {
      this.audio.updateMotion(0, false, false, false);
    }
    this.emitTelemetry();
  }

  public setAudioEnabled(enabled: boolean): void {
    this.audio.setEnabled(enabled);
  }

  public setTouchBoost(active: boolean): void {
    if (active) this.audio.unlock();
    this.touchBoostActive = active;
  }

  private resetRunState(targetPhase: GamePhase): void {
    this.phase = targetPhase;
    this.pos.set(0, SPHERE_RADIUS, 0);
    this.vel.set(0, 0, targetPhase === 'playing' ? -22 : 0);
    this.sphereRoot.position.copy(this.pos);
    this.sphereVisual.quaternion.identity();
    this.contactShadowMesh.position.set(0, 0.025, 0);
    this.contactShadowMesh.visible = true;

    this.isGrounded = true;
    this.wasGrounded = true;
    this.airtimeSec = 0;
    this.bounceLockSec = 0;
    this.turboCharge = 68;
    this.isBoosting = false;
    this.boostPadTimer = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.shatteredCount = 0;
    this.topSpeedKmh = 0;
    this.elapsedSec = 0;
    this.failReason = null;
    this.newlyUnlockedEnv = null;
    this.isNewBest = false;
    this.hitStopTimer = 0;
    this.shakeIntensity = 0;
    this.cameraBank = 0;
    this.touchSteerTarget = 0;

    this.shatter.clearAll();
    this.backdrop.update(0.016, this.pos);

    if (targetPhase === 'playing') {
      this.camera.position.set(0, 4.4, 8.8);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(0, 1.5, -14);
    }

    this.emitTelemetry();
  }

  private emitCallout(label: string, points: string | undefined, tone: ImpactCallout['tone']): void {
    this.callbacks.onCallout({
      id: this.calloutSeq++,
      label,
      points,
      tone,
    });
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGlContextLost();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = true;
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
      if (this.phase === 'playing') e.preventDefault();
      this.keys.boost = true;
      this.audio.unlock();
    }
    if (e.code === 'KeyR' && (this.phase === 'playing' || this.phase === 'wrecked' || this.phase === 'finished')) {
      this.instantRestart();
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') this.keys.boost = false;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    // Smooth horizontal touch/mouse drag steering
    this.touchSteerTarget = THREE.MathUtils.clamp(this.touchSteerTarget + dx * 0.015, -1.25, 1.25);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId === e.pointerId) {
      this.activePointerId = null;
    }
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: (now: number) => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(() => cb(performance.now()), 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(() => cb(performance.now()), 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (now: number): void => {
    if (this.disposed) return;

    const rawDt = Math.min(Math.max((now - this.lastTimestamp) / 1000, 0.001), 0.055);
    this.lastTimestamp = now;

    if (this.phase === 'menu') {
      this.stepMenuShowcase(rawDt);
    } else if (this.phase === 'playing') {
      this.stepGameplay(rawDt);
    } else if (this.phase === 'wrecked' || this.phase === 'finished') {
      this.stepPostRun(rawDt);
    }

    this.renderer.render(this.scene, this.camera);

    // Throttled HUD sync (~25Hz during active play)
    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.04) {
      this.hudEmitAccum = 0;
      if (this.phase === 'playing') {
        this.emitTelemetry();
      }
    }

    this.scheduleNextFrame();
  };

  private stepMenuShowcase(dt: number): void {
    this.menuOrbitAngle += dt * 0.24;
    this.course.update(this.menuOrbitAngle * 2.2, dt);
    this.backdrop.update(dt, this.pos);

    // Subtle idle rotation of the chrome racing sphere
    this.sphereVisual.rotation.x -= dt * 0.9;
    this.sphereGlowMat.emissiveIntensity = 1.4 + Math.sin(this.menuOrbitAngle * 4) * 0.35;

    const camX = Math.sin(this.menuOrbitAngle) * 4.4;
    const camY = 3.5 + Math.cos(this.menuOrbitAngle * 0.7) * 0.5;
    const camZ = 7.4 + Math.cos(this.menuOrbitAngle) * 1.4;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 1.3, -18);
  }

  private stepPostRun(dt: number): void {
    this.course.update(this.elapsedSec, dt);
    this.shatter.update(dt, 0);
    this.backdrop.update(dt, this.pos);

    if (this.phase === 'wrecked') {
      this.vel.y -= 38 * dt;
      this.pos.addScaledVector(this.vel, dt);
      this.sphereRoot.position.copy(this.pos);
      this.camera.lookAt(this.pos.x, Math.max(this.pos.y, -10), this.pos.z);
    } else if (this.phase === 'finished') {
      // Smooth victory coasting deceleration
      this.vel.z = THREE.MathUtils.damp(this.vel.z, 0, 2.2, dt);
      this.vel.x = THREE.MathUtils.damp(this.vel.x, 0, 4.0, dt);
      this.pos.addScaledVector(this.vel, dt);
      this.sphereRoot.position.copy(this.pos);
      this.contactShadowMesh.position.set(this.pos.x, 0.025, this.pos.z);
      this.rollSphereVisual(dt);
      _camTargetPos.set(this.pos.x + 3.2, this.pos.y + 3.0, this.pos.z + 7.5);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(this.pos.x, this.pos.y + 0.6, this.pos.z - 6);
    }
  }

  private stepGameplay(rawDt: number): void {
    // 0.08s Impact Hit-Stop: freeze physics briefly while keeping micro camera shake vivid!
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.shakeIntensity = Math.max(0, this.shakeIntensity - rawDt * 2.2);
      this.updateChaseCamera(rawDt, this.getSpeedKmh());
      return;
    }

    const dt = rawDt;
    this.elapsedSec += dt;

    // 1. Update animated track & obstacles
    this.course.update(this.elapsedSec, dt);
    this.course.streamEndlessAhead(this.pos.z);

    // Endless biome phase transition every 850 meters
    if (this.envId === 'endless') {
      const dist = Math.max(0, -this.pos.z);
      const targetBiomeIdx = Math.floor(dist / 850) % ENDLESS_BIOMES.length;
      if (targetBiomeIdx !== this.endlessBiomeIndex) {
        this.endlessBiomeIndex = targetBiomeIdx;
        this.activeBiome = ENDLESS_BIOMES[targetBiomeIdx];
        this.backdrop.applyBiome(this.activeBiome, this.renderer);
        this.emitCallout(
          this.activeBiome === 'lava_canyon'
            ? 'ENTERING LAVA SECTOR'
            : this.activeBiome === 'sky_bridge'
            ? 'ENTERING SKY SECTOR'
            : 'ENTERING CYBER SECTOR',
          '+500',
          'cyan'
        );
        this.score += 500;
      }
    }

    // 2. Steering & Turbo Input
    let steerInput = 0;
    if (this.keys.left) steerInput -= 1;
    if (this.keys.right) steerInput += 1;
    if (this.activePointerId !== null) {
      steerInput = THREE.MathUtils.clamp(steerInput + this.touchSteerTarget, -1.2, 1.2);
      this.touchSteerTarget = THREE.MathUtils.damp(this.touchSteerTarget, 0, 8.5, dt);
    } else {
      this.touchSteerTarget = 0;
    }

    const wantsBoost = this.keys.boost || this.touchBoostActive;
    const prevBoosting = this.isBoosting;
    if (wantsBoost && this.turboCharge > 2 && this.bounceLockSec <= 0) {
      this.isBoosting = true;
      this.turboCharge = Math.max(0, this.turboCharge - dt * 28);
      if (!prevBoosting) {
        this.audio.playBoostWhoosh(false);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
      }
    } else {
      this.isBoosting = false;
      // Steady passive turbo regeneration at high speed
      this.turboCharge = Math.min(100, this.turboCharge + dt * 6.5);
    }

    if (this.boostPadTimer > 0) {
      this.boostPadTimer = Math.max(0, this.boostPadTimer - dt);
    }
    if (this.bounceLockSec > 0) {
      this.bounceLockSec = Math.max(0, this.bounceLockSec - dt);
    }

    // 3. Forward Acceleration & Lateral Momentum Physics
    const forwardSpeed = -this.vel.z;
    const baseCruiseMps = this.envId === 'sky_bridge' ? 45.5 : this.envId === 'cyber_city' ? 48.5 : 51.0;
    const endlessBonusMps = this.envId === 'endless' ? Math.min(Math.abs(this.pos.z) * 0.004, 14) : 0;
    const targetForwardMps =
      this.boostPadTimer > 0
        ? 68.5
        : this.isBoosting
        ? 64.0 + endlessBonusMps * 0.5
        : baseCruiseMps + endlessBonusMps;

    if (this.bounceLockSec <= 0) {
      const accelLambda = this.isBoosting || this.boostPadTimer > 0 ? 4.4 : 1.75;
      const nextForward = THREE.MathUtils.damp(forwardSpeed, targetForwardMps, accelLambda, dt);
      this.vel.z = -nextForward;
    } else {
      // Recovering from slow glass bounce-back
      this.vel.z = THREE.MathUtils.damp(this.vel.z, -24, 3.2, dt);
    }

    // Sharp responsive steering with weighted grip
    const maxLatSpeed = this.isGrounded ? 19.5 : 11.5;
    const targetLatVel = steerInput * maxLatSpeed;
    const latDamp = this.isGrounded ? 11.5 : 4.2;
    this.vel.x = THREE.MathUtils.damp(this.vel.x, targetLatVel, latDamp, dt);

    // 4. Gravity & Deck Support Collision
    const deck = this.course.getDeckAt(this.pos.x, this.pos.z);
    const prevY = this.pos.y;

    if (!this.isGrounded) {
      this.vel.y -= 36.0 * dt;
      this.airtimeSec += dt;
    }

    this.pos.addScaledVector(this.vel, dt);

    // Check deck support
    const deckNow = this.course.getDeckAt(this.pos.x, this.pos.z) ?? deck;
    if (deckNow && this.pos.y <= deckNow.y + SPHERE_RADIUS && prevY >= deckNow.y + SPHERE_RADIUS - 1.25 && this.vel.y <= 0) {
      this.pos.y = deckNow.y + SPHERE_RADIUS;
      if (!this.wasGrounded && this.airtimeSec > 0.35) {
        // Touchdown impact sparks & airtime bonus
        const airBonus = Math.round(this.airtimeSec * 180);
        this.score += airBonus;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
        this.audio.playMetalImpact(false);
        this.shatter.spawnSparks(this.pos, 16, this.vel.z, 0x38bdf8, 0xffffff, 10);
        this.emitCallout('AIRBORNE LANDING', `+${airBonus}`, 'cyan');
      }
      this.vel.y = 0;
      this.isGrounded = true;
      this.airtimeSec = 0;
    } else if (!deckNow) {
      this.isGrounded = false;
    }
    this.wasGrounded = this.isGrounded;

    // 5. Check Fall Into Abyss
    if (this.pos.y < -9.5) {
      this.triggerWreck('fell');
      return;
    }

    // 6. Obstacle Collisions & Destruction Physics
    this.resolveObstacles();

    // 7. Combo Timer & Passive Distance Score
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    const speedKmh = this.getSpeedKmh();
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;
    this.score += Math.max(0, -this.vel.z) * dt * (this.isBoosting ? 2.4 : 1.2);

    // 8. Check Track Finish Arch
    if (this.course.finishZ !== null && this.pos.z <= this.course.finishZ) {
      this.triggerFinish();
      return;
    }

    // 9. Update Sphere Visuals, Rolling Rotation, Contact Shadow & Plasma Trail
    this.sphereRoot.position.copy(this.pos);
    this.rollSphereVisual(dt);

    const canShatter = speedKmh >= SHATTER_SPEED_KMH || this.isBoosting || this.boostPadTimer > 0;
    this.sphereGlowMat.emissiveIntensity = this.isBoosting
      ? 3.4
      : canShatter
      ? 2.2
      : 1.05;
    this.sphereHaloMat.opacity = this.isBoosting
      ? 0.65
      : THREE.MathUtils.clamp((speedKmh - 140) / 140, 0, 0.42);

    // Grounded contact shadow disc
    if (deckNow) {
      const hAbove = Math.max(0, this.pos.y - SPHERE_RADIUS - deckNow.y);
      this.contactShadowMesh.visible = hAbove < 10;
      this.contactShadowMesh.position.set(this.pos.x, deckNow.y + 0.025, this.pos.z);
      const s = 1 + hAbove * 0.14;
      this.contactShadowMesh.scale.set(s, s, s);
      (this.contactShadowMesh.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
        0.62 - hAbove * 0.075,
        0,
        0.62
      );
    } else {
      this.contactShadowMesh.visible = false;
    }

    // Emit plasma trail & step physics debris
    this.shatter.emitPlasmaTrail(this.pos, speedKmh, this.isBoosting || this.boostPadTimer > 0, dt);
    this.shatter.update(dt, 0);

    // 10. Update Backdrop Scenery, Chase Camera & Procedural Audio
    this.backdrop.update(dt, this.pos);
    this.updateChaseCamera(dt, speedKmh);
    this.audio.updateMotion(speedKmh, this.isBoosting || this.boostPadTimer > 0, !this.isGrounded, true);
  }

  private resolveObstacles(): void {
    const speedKmh = this.getSpeedKmh();
    const canShatter = speedKmh >= SHATTER_SPEED_KMH || this.isBoosting || this.boostPadTimer > 0;

    for (const obs of this.course.obstacles) {
      if (obs.destroyed) continue;

      // Broadphase Z check
      if (Math.abs(this.pos.z - obs.z) > obs.halfD + SPHERE_RADIUS + 0.9) continue;

      // Narrowphase AABB vs Sphere check
      const dx = Math.abs(this.pos.x - obs.x);
      const dy = Math.abs(this.pos.y - (obs.y + obs.halfH));
      const dz = Math.abs(this.pos.z - obs.z);

      if (obs.kind === 'boost_pad') {
        if (!obs.triggered && dx < obs.halfW + 0.5 && dz < obs.halfD + 0.4 && this.pos.y < 2.2) {
          obs.triggered = true;
          this.boostPadTimer = 1.65;
          this.vel.z = Math.min(this.vel.z, -66);
          this.turboCharge = Math.min(100, this.turboCharge + 28);
          this.score += 180;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.26);
          this.audio.playBoostWhoosh(true);
          this.emitCallout('TURBO PAD', '+180', 'cyan');
        }
        continue;
      }

      if (obs.kind === 'sky_ramp') {
        if (dx < obs.halfW + 0.45 && dz < obs.halfD + 0.45 && this.pos.y < obs.amplitude + 2.4) {
          // Follow ramp slope upward and launch cleanly near the lip
          const progress = THREE.MathUtils.clamp((obs.z + obs.halfD - this.pos.z) / (obs.halfD * 2), 0, 1);
          const rampSurfaceY = progress * obs.amplitude;
          if (this.pos.y < rampSurfaceY + SPHERE_RADIUS) {
            this.pos.y = rampSurfaceY + SPHERE_RADIUS;
          }
          if (!obs.triggered && progress > 0.65) {
            obs.triggered = true;
            const launchSpeed = Math.max(-this.vel.z, 48);
            this.vel.z = -Math.max(launchSpeed, 56);
            this.vel.y = 15.8 + (launchSpeed / 65) * 4.2;
            this.isGrounded = false;
            this.turboCharge = Math.min(100, this.turboCharge + 16);
            this.audio.playRampLaunch();
            this.emitCallout('SKY LAUNCH', 'AIRTIME', 'cyan');
          }
        }
        continue;
      }

      // Solid & destructible obstacles
      if (obs.kind === 'swinging_hammer') {
        // Hammerhead world center is (obs.x, obs.y, obs.z)
        const hDy = Math.abs(this.pos.y - obs.y);
        if (dx < obs.halfW + SPHERE_RADIUS * 0.82 && hDy < obs.halfH + SPHERE_RADIUS * 0.82 && dz < obs.halfD + SPHERE_RADIUS * 0.85) {
          this.applyHazardKnockback(obs, 'hammer');
          return;
        }
        continue;
      }

      if (dx < obs.halfW + SPHERE_RADIUS * 0.85 && dy < obs.halfH + SPHERE_RADIUS * 0.85 && dz < obs.halfD + SPHERE_RADIUS * 0.85) {
        if (obs.kind === 'glass_wall') {
          if (canShatter) {
            this.shatterObstacle(obs, true);
          } else {
            // Too slow! Violent bounce-back off tempered glass
            this.pos.z = obs.z + obs.halfD + SPHERE_RADIUS + 0.35;
            this.vel.z = 20.5;
            this.bounceLockSec = 0.42;
            this.combo = 1;
            this.shakeIntensity = 0.58;
            this.audio.playMetalImpact(true);
            _impactPos.set(this.pos.x, this.pos.y, obs.z);
            this.shatter.spawnSparks(_impactPos, 22, -18, 0x7dd3fc, 0xffffff, 14);
            this.emitCallout('TOO SLOW — HIT 160+ KM/H', 'BOUNCE', 'red');
          }
        } else if (obs.kind === 'wood_crate') {
          this.shatterObstacle(obs, true);
        } else if (obs.kind === 'explosive_barrel') {
          this.detonateBarrel(obs);
        } else if (obs.kind === 'moving_pillar') {
          this.applyHazardKnockback(obs, 'pillar');
          return;
        }
      }
    }
  }

  private shatterObstacle(obs: CourseObstacle, isDirectPlayerHit: boolean): void {
    if (obs.destroyed) return;
    obs.destroyed = true;
    obs.mesh.visible = false;
    this.shatteredCount += 1;

    _impactPos.set(obs.x, obs.y, obs.z);

    if (obs.kind === 'glass_wall') {
      const cfg = BIOME_CONFIGS[this.activeBiome];
      this.shatter.spawnGlassShatter(_impactPos, obs.halfW * 2, obs.halfH * 2, this.vel.z, cfg.glassTint);
      if (isDirectPlayerHit) {
        this.hitStopTimer = 0.08; // Exact 0.08s tactile shatter hit-stop
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
        this.audio.playGlassShatter(1.0);
        const pts = 250 * this.combo;
        this.score += pts;
        this.turboCharge = Math.min(100, this.turboCharge + 15);
        this.bumpCombo();
        this.emitCallout(
          this.combo > 2 ? `GLASS SHATTER x${this.combo - 1}` : 'GLASS SHATTER',
          `+${pts}`,
          'cyan'
        );
      }
    } else if (obs.kind === 'wood_crate') {
      this.shatter.spawnWoodShatter(_impactPos, this.vel.z);
      if (isDirectPlayerHit) {
        this.hitStopTimer = Math.max(this.hitStopTimer, 0.045);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
        this.audio.playWoodSplinter();
        const pts = 150 * this.combo;
        this.score += pts;
        this.turboCharge = Math.min(100, this.turboCharge + 10);
        this.bumpCombo();
        this.emitCallout('CRATE SMASH', `+${pts}`, 'amber');
      }
    }
  }

  private detonateBarrel(barrel: CourseObstacle): void {
    if (barrel.destroyed) return;
    barrel.destroyed = true;
    barrel.mesh.visible = false;
    this.shatteredCount += 1;

    _impactPos.set(barrel.x, barrel.y, barrel.z);
    this.shatter.spawnExplosion(_impactPos, this.vel.z);
    this.audio.playExplosion();
    this.hitStopTimer = 0.08;
    this.shakeIntensity = 0.72;

    // Radial shockwave destroys nearby glass walls, wooden crates & barrels
    let chainCleared = 0;
    const blastRadiusSq = 16.5 * 16.5;
    for (const other of this.course.obstacles) {
      if (other.destroyed || other.id === barrel.id) continue;
      if (
        other.kind !== 'glass_wall' &&
        other.kind !== 'wood_crate' &&
        other.kind !== 'explosive_barrel'
      ) {
        continue;
      }
      const dx = other.x - barrel.x;
      const dz = other.z - barrel.z;
      if (dx * dx + dz * dz <= blastRadiusSq) {
        chainCleared += 1;
        if (other.kind === 'explosive_barrel') {
          other.destroyed = true;
          other.mesh.visible = false;
          this.shatteredCount += 1;
          this.shatter.spawnExplosion(new THREE.Vector3(other.x, other.y, other.z), this.vel.z);
        } else {
          this.shatterObstacle(other, false);
        }
      }
    }

    const pts = (320 + chainCleared * 200) * this.combo;
    this.score += pts;
    this.turboCharge = Math.min(100, this.turboCharge + 24);
    this.bumpCombo();

    this.emitCallout(
      chainCleared > 0 ? `SHOCKWAVE CHAIN x${chainCleared + 1}` : 'BARREL BLAST',
      `+${pts}`,
      'amber'
    );
  }

  private applyHazardKnockback(obs: CourseObstacle, reason: 'hammer' | 'pillar'): void {
    const pushDir = this.pos.x >= obs.x ? 1 : -1;
    this.vel.x = pushDir * 24;
    this.vel.y = 9.5;
    this.vel.z = Math.max(this.vel.z * 0.25, -8);
    this.isGrounded = false;
    this.shakeIntensity = 0.85;
    this.audio.playMetalImpact(true);
    _impactPos.set(this.pos.x, this.pos.y, this.pos.z);
    this.shatter.spawnSparks(_impactPos, 32, this.vel.z, 0xf97316, 0xffffff, 18);

    // If hit hard enough by indestructible steel hammer/pillar, knock off bridge or wreck
    if (Math.abs(this.pos.x) > 2.2) {
      this.emitCallout(reason === 'hammer' ? 'HAMMER IMPACT' : 'PISTON IMPACT', 'KNOCKED!', 'red');
    } else {
      this.triggerWreck(reason);
    }
  }

  private bumpCombo(): void {
    this.combo = Math.min(8, this.combo + 1);
    this.comboTimer = 3.2;
  }

  private triggerWreck(reason: FailReason): void {
    this.phase = 'wrecked';
    this.failReason = reason;
    this.audio.updateMotion(0, false, false, false);
    if (reason === 'fell') {
      this.audio.playMetalImpact(false);
    }
    const distanceM = Math.max(0, Math.round(-this.pos.z));
    const res = this.callbacks.onRunEnded({
      envId: this.envId,
      score: Math.round(this.score),
      distanceM,
      finished: false,
    });
    this.isNewBest = res.isNewBest;
    this.newlyUnlockedEnv = res.newlyUnlockedEnv;
    this.emitTelemetry();
  }

  private triggerFinish(): void {
    this.phase = 'finished';
    this.audio.updateMotion(0, false, false, false);
    this.audio.playFinishFanfare();
    const finishBonus = 1000;
    this.score += finishBonus;
    this.emitCallout('TRACK COMPLETE', `+${finishBonus}`, 'emerald');

    const distanceM = this.courseLengthM || Math.round(-this.pos.z);
    const res = this.callbacks.onRunEnded({
      envId: this.envId,
      score: Math.round(this.score),
      distanceM,
      finished: true,
    });
    this.isNewBest = res.isNewBest;
    this.newlyUnlockedEnv = res.newlyUnlockedEnv;
    this.emitTelemetry();
  }

  private rollSphereVisual(dt: number): void {
    // True rolling physics rotation synced to linear velocity (w = v / R)
    const vx = this.vel.x;
    const vz = this.vel.z;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.05) {
      const angle = (speed * dt) / SPHERE_RADIUS;
      _rollAxis.set(vz, 0, -vx).normalize();
      _deltaQuat.setFromAxisAngle(_rollAxis, angle);
      this.sphereVisual.quaternion.premultiply(_deltaQuat);
    }
  }

  private updateChaseCamera(dt: number, speedKmh: number): void {
    // Dynamic FOV widening from 60° to 85° at 240+ KM/H
    const targetFov = THREE.MathUtils.clamp(
      THREE.MathUtils.mapLinear(speedKmh, 70, 245, 60, 85),
      60,
      88
    );
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6.0, dt);
    this.camera.updateProjectionMatrix();

    // Spring-arm chase offset pulls slightly closer/lower during turbo surge
    const boostPull = this.isBoosting || this.boostPadTimer > 0 ? 0.65 : 0;
    _camTargetPos.set(
      this.pos.x * 0.78,
      this.pos.y + 3.05 - boostPull * 0.35,
      this.pos.z + 7.25 - boostPull * 0.55
    );

    const dampFactor = 1 - Math.exp(-9.5 * dt);
    this.camera.position.lerp(_camTargetPos, dampFactor);

    // Subtle micro camera-shake from high speed & impacts
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);
    const speedMicroShake = speedKmh > 195 ? ((speedKmh - 195) / 100) * 0.055 : 0;
    const totalShake = this.shakeIntensity + speedMicroShake;
    if (totalShake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * totalShake;
      this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.85;
    }

    _camLookTarget.set(this.pos.x * 0.68, this.pos.y + 0.75, this.pos.z - 16);
    this.camera.lookAt(_camLookTarget);

    // Subtle banking roll on lateral turns
    const targetBank = THREE.MathUtils.clamp(-this.vel.x * 0.0065, -0.11, 0.11);
    this.cameraBank = THREE.MathUtils.damp(this.cameraBank, targetBank, 8.0, dt);
    this.camera.rotation.z += this.cameraBank;
  }

  private getSpeedKmh(): number {
    return Math.round(Math.max(0, -this.vel.z) * KMH_PER_MPS);
  }

  private emitTelemetry(): void {
    const speedKmh = this.getSpeedKmh();
    this.callbacks.onTelemetry({
      phase: this.phase,
      envId: this.envId,
      speedKmh,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      turboCharge: Math.round(this.turboCharge),
      isBoosting: this.isBoosting || this.boostPadTimer > 0,
      canShatter: speedKmh >= SHATTER_SPEED_KMH || this.isBoosting || this.boostPadTimer > 0,
      score: Math.round(this.score),
      combo: this.combo,
      shatteredCount: this.shatteredCount,
      distanceM: Math.max(0, Math.round(-this.pos.z)),
      courseLengthM: this.courseLengthM,
      elapsedSec: this.elapsedSec,
      isAirborne: !this.isGrounded,
      failReason: this.failReason,
      newlyUnlockedEnv: this.newlyUnlockedEnv,
      isNewBest: this.isNewBest,
      endlessBiomeIndex: this.endlessBiomeIndex,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.shatter.dispose();
    this.course.dispose();
    this.backdrop.dispose();
    this.textures.dispose();
    this.playerGeos.forEach((g) => g.dispose());
    this.playerMats.forEach((m) => m.dispose());
    this.envMapRT.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
