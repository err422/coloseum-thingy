import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadAndOptimizeGLB, type OptimizedModel } from './glbOptimizer';
import {
  createArchitecturalStage,
  LIGHTING_THEMES,
  type ArchitecturalStage,
} from './studioEnvironment';
import type {
  CameraPresetId,
  LoadProgress,
  ModelStats,
  ShadingMode,
  ViewerConfig,
} from './types';

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

// Pre-allocated math helpers outside render loop (zero GC)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _boxCenter = new THREE.Vector3();
const _sunPos = new THREE.Vector3();

export interface StudioEngineCallbacks {
  onProgress: (progress: LoadProgress) => void;
  onModelLoaded: (stats: ModelStats) => void;
  onContextLost?: (lost: boolean) => void;
}

export class ColosseumStudioEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private stage: ArchitecturalStage;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private isSoftwareGl: boolean;

  // Lighting rig
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private arenaGlowLight: THREE.PointLight;

  // Clipping plane (shared across all model materials)
  private sectionPlane: THREE.Plane;
  private clippingPlanes: THREE.Plane[];

  // Shared inspection materials
  private clayMaterial: THREE.MeshStandardMaterial;
  private wireframeMaterial: THREE.MeshStandardMaterial;
  private xrayMaterial: THREE.MeshStandardMaterial;

  // Loaded model state
  private currentModel: OptimizedModel | null = null;
  private lastLoadedSource: {
    url?: string;
    buffer?: ArrayBuffer;
    fileName: string;
  } | null = null;

  // State & transitions
  private config: ViewerConfig;
  private callbacks: StudioEngineCallbacks;
  private isCameraTransitioning = false;
  private currentExplode = 0;
  private targetExplode = 0;

  // On-demand / paced render scheduling
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private lastTickTime = performance.now();
  private disposed = false;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialConfig: ViewerConfig,
    callbacks: StudioEngineCallbacks
  ) {
    this.container = container;
    this.config = { ...initialConfig, quadrants: { ...initialConfig.quadrants } };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xd9cdb8, 0.0042);

    // Camera
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.15, 480);
    this.camera.position.set(22, 13, 24);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 4.0;
    this.controls.maxDistance = 85;
    this.controls.target.set(0, 3.2, 0);
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.65;

    this.controls.addEventListener('start', () => {
      this.isCameraTransitioning = false;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // Mandatory procedural RoomEnvironment IBL
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // Architectural exhibition stage & sky dome
    this.stage = createArchitecturalStage(this.renderer);
    this.scene.add(this.stage.skyMesh);
    this.scene.add(this.stage.group);

    // Three-point architectural lighting rig + twilight arena glow
    this.hemiLight = new THREE.HemisphereLight(0xc9dbf0, 0x8e7c66, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe4b8, 2.8);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    const d = 19;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x9bb8d8, 0.65);
    this.fillLight.position.set(-22, 14, -14);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xffd199, 0.85);
    this.rimLight.position.set(-12, 18, 26);
    this.scene.add(this.rimLight);

    this.arenaGlowLight = new THREE.PointLight(0xff8e3c, 0, 26, 1.6);
    this.arenaGlowLight.position.set(0, 2.5, 0);
    this.scene.add(this.arenaGlowLight);

    // Clipping plane setup (starts effectively disabled far away)
    this.sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999);
    this.clippingPlanes = [this.sectionPlane];

    // Inspection override materials
    this.clayMaterial = new THREE.MeshStandardMaterial({
      color: 0xe6ddd0,
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.DoubleSide,
      clippingPlanes: this.clippingPlanes,
      clipShadows: true,
    });

    this.wireframeMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9cbb8,
      emissive: 0x3b352c,
      emissiveIntensity: 0.35,
      roughness: 0.6,
      metalness: 0.1,
      wireframe: true,
      clippingPlanes: this.clippingPlanes,
    });

    this.xrayMaterial = new THREE.MeshStandardMaterial({
      color: 0x9ec5e6,
      emissive: 0x1a3854,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.1,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
      clippingPlanes: this.clippingPlanes,
    });

    // Context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
      false
    );

    // Responsive container sizing
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Apply initial visual configuration
    this.applyLightingTheme();
    this.updateSunPosition();
    this.stage.setPlinthVisible(this.config.showPlinth);
    this.requestRender();
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost?.(false);
    this.requestRender();
  };

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  public async loadFromUrl(url: string, fileName: string) {
    this.lastLoadedSource = { url, fileName };
    await this.loadInternal({ url, fileName });
  }

  public async loadFromFile(file: File) {
    const buffer = await file.arrayBuffer();
    this.lastLoadedSource = { buffer, fileName: file.name };
    await this.loadInternal({ buffer, fileName: file.name });
  }

  private async loadInternal(source: {
    url?: string;
    buffer?: ArrayBuffer;
    fileName: string;
  }) {
    this.callbacks.onProgress({
      phase: 'downloading',
      percent: 6,
      message: `Loading ${source.fileName}...`,
    });

    try {
      const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
      const nextModel = await loadAndOptimizeGLB({
        url: source.url,
        buffer: source.buffer,
        fileName: source.fileName,
        includeOriginDefinitions: this.config.includeOriginDefinitions,
        maxAnisotropy: maxAniso,
        clippingPlanes: this.clippingPlanes,
        onProgress: (percent, phase) => {
          this.callbacks.onProgress({
            phase,
            percent,
            message:
              phase === 'downloading'
                ? `Loading ${source.fileName} (${percent}%)`
                : 'Batching instanced geometry...',
          });
        },
      });

      if (this.disposed) {
        nextModel.dispose();
        return;
      }

      if (this.currentModel) {
        this.scene.remove(this.currentModel.root);
        this.currentModel.dispose();
      }

      this.currentModel = nextModel;
      this.scene.add(nextModel.root);

      // Reset explode and apply active shading/section/quadrant settings
      this.currentExplode = (this.config.explodeAmount / 100) * 4.5;
      this.targetExplode = this.currentExplode;
      this.applyShadingMode(this.config.shadingMode);
      this.applyQuadrantVisibility();
      this.applyExplodeOffset(this.currentExplode);
      this.updateSectionPlane();
      this.applyLightingTheme();

      // Frame the loaded monument immediately on initial hero angle
      this.setCameraPreset('exterior', true);

      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }

      this.callbacks.onModelLoaded(nextModel.stats);
      this.callbacks.onProgress({
        phase: 'ready',
        percent: 100,
        message: 'Ready',
      });
      this.requestRender();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to parse GLB file.';
      this.callbacks.onProgress({
        phase: 'error',
        percent: 0,
        message,
      });
    }
  }

  public updateConfig(next: ViewerConfig) {
    const prev = this.config;
    this.config = { ...next, quadrants: { ...next.quadrants } };

    if (prev.includeOriginDefinitions !== next.includeOriginDefinitions && this.lastLoadedSource) {
      void this.loadInternal(this.lastLoadedSource);
      return;
    }

    if (prev.lightingPreset !== next.lightingPreset) {
      this.applyLightingTheme();
    }
    if (prev.sunAzimuth !== next.sunAzimuth || prev.sunElevation !== next.sunElevation) {
      this.updateSunPosition();
    }
    if (prev.shadingMode !== next.shadingMode) {
      this.applyShadingMode(next.shadingMode);
    }
    if (prev.sectionAxis !== next.sectionAxis || prev.sectionAmount !== next.sectionAmount) {
      this.updateSectionPlane();
    }
    if (prev.explodeAmount !== next.explodeAmount) {
      this.targetExplode = (next.explodeAmount / 100) * 4.5;
    }
    if (
      prev.quadrants.q1 !== next.quadrants.q1 ||
      prev.quadrants.q2 !== next.quadrants.q2 ||
      prev.quadrants.q3 !== next.quadrants.q3 ||
      prev.quadrants.q4 !== next.quadrants.q4
    ) {
      this.applyQuadrantVisibility();
    }
    if (prev.showPlinth !== next.showPlinth) {
      this.stage.setPlinthVisible(next.showPlinth);
    }
    if (prev.autoRotate !== next.autoRotate) {
      this.controls.autoRotate = !this.isSoftwareGl && next.autoRotate;
    }

    this.requestRender();
  }

  public setCameraPreset(preset: CameraPresetId, instant = false) {
    if (this.currentModel) {
      this.currentModel.boundingBox.getSize(_boxSize);
      this.currentModel.boundingBox.getCenter(_boxCenter);
    } else {
      _boxSize.set(24, 7, 20);
      _boxCenter.set(0, 3.5, 0);
    }

    const r = Math.max(_boxSize.x, _boxSize.z) * 0.55;
    const h = Math.max(_boxSize.y, 4);

    switch (preset) {
      case 'exterior':
        _camGoalPos.set(r * 1.48, h * 1.32, r * 1.42);
        _camGoalTarget.set(0, h * 0.42, 0);
        break;
      case 'aerial':
        _camGoalPos.set(r * 0.72, h * 3.85, r * 1.18);
        _camGoalTarget.set(0, h * 0.2, 0);
        break;
      case 'arena':
        _camGoalPos.set(0.4, h * 0.34, r * 0.24);
        _camGoalTarget.set(-r * 0.45, h * 0.46, -r * 0.35);
        break;
      case 'arches':
        _camGoalPos.set(r * 1.12, h * 0.44, r * 0.62);
        _camGoalTarget.set(r * 0.22, h * 0.52, r * 0.05);
        break;
      case 'elevation':
        _camGoalPos.set(0, h * 0.54, r * 2.18);
        _camGoalTarget.set(0, h * 0.45, 0);
        break;
    }

    if (instant || this.isSoftwareGl) {
      this.camera.position.copy(_camGoalPos);
      this.controls.target.copy(_camGoalTarget);
      this.controls.update();
      this.isCameraTransitioning = false;
    } else {
      this.isCameraTransitioning = true;
    }
    this.requestRender();
  }

  public captureScreenshot(): string {
    // Render synchronously right before toDataURL so drawing buffer is fresh
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private applyLightingTheme() {
    const theme = LIGHTING_THEMES[this.config.lightingPreset];
    this.stage.applyTheme(theme);

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(theme.fogColor);
      this.scene.fog.density = theme.fogDensity;
    }

    this.keyLight.color.setHex(theme.keyColor);
    this.keyLight.intensity = theme.keyIntensity;
    this.fillLight.color.setHex(theme.fillColor);
    this.fillLight.intensity = theme.fillIntensity;
    this.rimLight.color.setHex(theme.rimColor);
    this.rimLight.intensity = theme.rimIntensity;
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.arenaGlowLight.intensity = theme.arenaGlowIntensity;
    this.renderer.toneMappingExposure = theme.exposure;

    if (this.currentModel) {
      for (const mat of this.currentModel.originalMaterials.values()) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.envMapIntensity = theme.envIntensity;
        }
      }
    }
  }

  private updateSunPosition() {
    const azRad = THREE.MathUtils.degToRad(this.config.sunAzimuth);
    const elRad = THREE.MathUtils.degToRad(this.config.sunElevation);
    const dist = 36;
    const horiz = Math.cos(elRad) * dist;

    _sunPos.set(Math.cos(azRad) * horiz, Math.sin(elRad) * dist, Math.sin(azRad) * horiz);
    this.keyLight.position.copy(_sunPos);
    // Position rim light opposite the sun for crisp architectural edge separation
    this.rimLight.position.set(-_sunPos.x * 0.7, Math.max(12, _sunPos.y * 0.65), -_sunPos.z * 0.7);
  }

  private applyShadingMode(mode: ShadingMode) {
    if (!this.currentModel) return;
    for (const inst of this.currentModel.instancedMeshes) {
      switch (mode) {
        case 'textured':
          inst.material = this.currentModel.originalMaterials.get(inst) ?? this.clayMaterial;
          break;
        case 'clay':
          inst.material = this.clayMaterial;
          break;
        case 'wireframe':
          inst.material = this.wireframeMaterial;
          break;
        case 'xray':
          inst.material = this.xrayMaterial;
          break;
      }
    }
  }

  private updateSectionPlane() {
    if (this.config.sectionAxis === 'off' || !this.currentModel) {
      this.sectionPlane.normal.set(0, -1, 0);
      this.sectionPlane.constant = 999;
      return;
    }

    const box = this.currentModel.boundingBox;
    const t = THREE.MathUtils.clamp(this.config.sectionAmount / 100, 0.04, 1.0);

    if (this.config.sectionAxis === 'y') {
      const cutY = THREE.MathUtils.lerp(box.min.y + 0.15, box.max.y + 0.25, t);
      this.sectionPlane.normal.set(0, -1, 0);
      this.sectionPlane.constant = cutY;
    } else if (this.config.sectionAxis === 'x') {
      const cutX = THREE.MathUtils.lerp(box.min.x, box.max.x + 0.2, t);
      this.sectionPlane.normal.set(-1, 0, 0);
      this.sectionPlane.constant = cutX;
    } else {
      const cutZ = THREE.MathUtils.lerp(box.min.z, box.max.z + 0.2, t);
      this.sectionPlane.normal.set(0, 0, -1);
      this.sectionPlane.constant = cutZ;
    }
  }

  private applyQuadrantVisibility() {
    if (!this.currentModel) return;
    for (const [tag, rig] of this.currentModel.quadrantRigs.entries()) {
      if (tag === 'core') {
        rig.group.visible = true;
      } else {
        rig.group.visible = this.config.quadrants[tag];
      }
    }
  }

  private applyExplodeOffset(offset: number) {
    if (!this.currentModel) return;
    for (const rig of this.currentModel.quadrantRigs.values()) {
      if (rig.tag === 'core') continue;
      rig.group.position.set(
        rig.explodeDir.x * offset,
        offset * 0.12,
        rig.explodeDir.z * offset
      );
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public requestRender() {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;

      const now = performance.now();
      const dt = Math.min((now - this.lastTickTime) / 1000, 0.1);
      this.lastTickTime = now;

      let needsAnotherFrame = false;

      // Smooth damped camera preset transition
      if (this.isCameraTransitioning) {
        const lambda = 6.5;
        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          _camGoalPos.x,
          lambda,
          dt
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          _camGoalPos.y,
          lambda,
          dt
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          _camGoalPos.z,
          lambda,
          dt
        );

        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          _camGoalTarget.x,
          lambda,
          dt
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          _camGoalTarget.y,
          lambda,
          dt
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          _camGoalTarget.z,
          lambda,
          dt
        );

        if (
          this.camera.position.distanceTo(_camGoalPos) < 0.03 &&
          this.controls.target.distanceTo(_camGoalTarget) < 0.03
        ) {
          this.camera.position.copy(_camGoalPos);
          this.controls.target.copy(_camGoalTarget);
          this.isCameraTransitioning = false;
        } else {
          needsAnotherFrame = true;
        }
      }

      // Smooth damped quadrant explode transition
      if (Math.abs(this.currentExplode - this.targetExplode) > 0.005) {
        if (this.isSoftwareGl) {
          this.currentExplode = this.targetExplode;
        } else {
          this.currentExplode = THREE.MathUtils.damp(
            this.currentExplode,
            this.targetExplode,
            7.5,
            dt
          );
          needsAnotherFrame = true;
        }
        this.applyExplodeOffset(this.currentExplode);
      }

      const controlsMoved = this.controls.update();
      if (controlsMoved || this.controls.autoRotate) {
        needsAnotherFrame = true;
      }

      this.renderer.render(this.scene, this.camera);

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || needsAnotherFrame) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.currentModel) {
      this.scene.remove(this.currentModel.root);
      this.currentModel.dispose();
      this.currentModel = null;
    }

    this.stage.dispose();
    this.envRenderTarget.dispose();
    this.clayMaterial.dispose();
    this.wireframeMaterial.dispose();
    this.xrayMaterial.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
