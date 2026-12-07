import * as THREE from 'three';
import type { LightingPresetId } from './types';

export interface LightingTheme {
  id: LightingPresetId;
  label: string;
  skyTop: number;
  skyHorizon: number;
  groundColor: number;
  fogColor: number;
  fogDensity: number;
  keyColor: number;
  keyIntensity: number;
  fillColor: number;
  fillIntensity: number;
  rimColor: number;
  rimIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  arenaGlowIntensity: number;
  exposure: number;
  envIntensity: number;
  plinthColor: number;
  ringColor: number;
  uiTheme: 'dark' | 'light';
}

export const LIGHTING_THEMES: Record<LightingPresetId, LightingTheme> = {
  'roman-sun': {
    id: 'roman-sun',
    label: 'Roman Sun',
    skyTop: 0x3a5272,
    skyHorizon: 0xdfd3be,
    groundColor: 0xc2b59f,
    fogColor: 0xd9cdb8,
    fogDensity: 0.0042,
    keyColor: 0xffe4b8,
    keyIntensity: 2.8,
    fillColor: 0x9bb8d8,
    fillIntensity: 0.65,
    rimColor: 0xffd199,
    rimIntensity: 0.85,
    hemiSky: 0xc9dbf0,
    hemiGround: 0x8e7c66,
    hemiIntensity: 0.9,
    arenaGlowIntensity: 0.0,
    exposure: 1.06,
    envIntensity: 0.62,
    plinthColor: 0xc9beaa,
    ringColor: 0x7b6f5d,
    uiTheme: 'light',
  },
  midday: {
    id: 'midday',
    label: 'Midday Travertine',
    skyTop: 0x6b90ba,
    skyHorizon: 0xeaeff3,
    groundColor: 0xd7dadd,
    fogColor: 0xe6ebef,
    fogDensity: 0.0036,
    keyColor: 0xfffaf0,
    keyIntensity: 2.95,
    fillColor: 0xbdd2e8,
    fillIntensity: 0.72,
    rimColor: 0xffffff,
    rimIntensity: 0.65,
    hemiSky: 0xdbe9f7,
    hemiGround: 0x9a958c,
    hemiIntensity: 1.0,
    arenaGlowIntensity: 0.0,
    exposure: 1.04,
    envIntensity: 0.68,
    plinthColor: 0xd8d5ce,
    ringColor: 0x7f858d,
    uiTheme: 'light',
  },
  twilight: {
    id: 'twilight',
    label: 'Twilight Torch',
    skyTop: 0x0c1322,
    skyHorizon: 0x2a2433,
    groundColor: 0x13151c,
    fogColor: 0x1d1c28,
    fogDensity: 0.0055,
    keyColor: 0xffb169,
    keyIntensity: 1.65,
    fillColor: 0x5c7eb3,
    fillIntensity: 0.75,
    rimColor: 0x769ad6,
    rimIntensity: 1.05,
    hemiSky: 0x455c87,
    hemiGround: 0x2b2019,
    hemiIntensity: 0.68,
    arenaGlowIntensity: 48.0,
    exposure: 1.15,
    envIntensity: 0.42,
    plinthColor: 0x262830,
    ringColor: 0x9c8260,
    uiTheme: 'dark',
  },
  studio: {
    id: 'studio',
    label: 'Museum Studio',
    skyTop: 0x181b20,
    skyHorizon: 0x262a31,
    groundColor: 0x1d2026,
    fogColor: 0x22262c,
    fogDensity: 0.0048,
    keyColor: 0xfff5e8,
    keyIntensity: 2.35,
    fillColor: 0xaac4e0,
    fillIntensity: 0.85,
    rimColor: 0xf0e4d4,
    rimIntensity: 1.1,
    hemiSky: 0xdce4ee,
    hemiGround: 0x3b3d42,
    hemiIntensity: 0.72,
    arenaGlowIntensity: 0.0,
    exposure: 1.05,
    envIntensity: 0.75,
    plinthColor: 0x2b2f36,
    ringColor: 0x747b86,
    uiTheme: 'dark',
  },
};

export interface ArchitecturalStage {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  skyMaterial: THREE.ShaderMaterial;
  plinthMaterial: THREE.MeshStandardMaterial;
  ringMaterial: THREE.MeshBasicMaterial;
  shadowMaterial: THREE.MeshBasicMaterial;
  applyTheme: (theme: LightingTheme) => void;
  setPlinthVisible: (visible: boolean) => void;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(15, 13, 10, 0.56)');
    grad.addColorStop(0.45, 'rgba(15, 13, 10, 0.34)');
    grad.addColorStop(0.75, 'rgba(15, 13, 10, 0.10)');
    grad.addColorStop(1.0, 'rgba(15, 13, 10, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCompassRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2;

    // Outer & inner concentric architectural survey rings
    for (const r of [size * 0.465, size * 0.44, size * 0.345]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Degree tick marks every 5 degrees, emphasized at 15 and 90 degrees
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const isMajor = deg % 90 === 0;
      const isMid = deg % 15 === 0;
      const rInner = isMajor ? size * 0.415 : isMid ? size * 0.428 : size * 0.44;
      const rOuter = size * 0.465;

      ctx.strokeStyle = isMajor
        ? 'rgba(255, 255, 255, 0.85)'
        : isMid
          ? 'rgba(255, 255, 255, 0.48)'
          : 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = isMajor ? 3 : isMid ? 1.8 : 1.1;

      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
      ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
      ctx.stroke();
    }

    // Cardinal labels (N, E, S, W)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '600 26px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cardinals: Array<{ label: string; angle: number }> = [
      { label: 'N', angle: -Math.PI / 2 },
      { label: 'E', angle: 0 },
      { label: 'S', angle: Math.PI / 2 },
      { label: 'W', angle: Math.PI },
    ];
    const labelR = size * 0.486;
    for (const c of cardinals) {
      ctx.fillText(c.label, cx + Math.cos(c.angle) * labelR, cy + Math.sin(c.angle) * labelR);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTravertineNoiseTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#dcd7ce';
    ctx.fillRect(0, 0, size, size);

    // Subtle stone grain strata & travertine pores
    for (let i = 0; i < 420; i++) {
      const y = (i * 19.7) % size;
      const alpha = 0.015 + ((i * 37) % 10) * 0.003;
      ctx.fillStyle = i % 2 === 0 ? `rgba(80, 72, 60, ${alpha})` : `rgba(255, 252, 245, ${alpha})`;
      ctx.fillRect(0, y, size, 1 + (i % 3));
    }

    // Fine radial stone joints
    ctx.strokeStyle = 'rgba(60, 54, 46, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < size; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y < size; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createArchitecturalStage(renderer: THREE.WebGLRenderer): ArchitecturalStage {
  const group = new THREE.Group();
  group.name = 'ArchitecturalStage';

  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

  // 1. Atmospheric gradient sky dome
  const skyGeo = new THREE.SphereGeometry(220, 32, 20);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x3a5272) },
      uHorizonColor: { value: new THREE.Color(0xdfd3be) },
      uGroundColor: { value: new THREE.Color(0xc2b59f) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(uHorizonColor, uGroundColor, pow(clamp(-h * 3.0, 0.0, 1.0), 0.7));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMaterial);
  skyMesh.frustumCulled = false;

  // 2. Ground shadow catcher plane (infinite studio floor fading into horizon fog)
  const plinthTex = createTravertineNoiseTexture(maxAniso);
  const plinthMaterial = new THREE.MeshStandardMaterial({
    color: 0xc9beaa,
    map: plinthTex,
    roughness: 0.9,
    metalness: 0.04,
  });

  const floorGeo = new THREE.CircleGeometry(180, 64);
  const floorMesh = new THREE.Mesh(floorGeo, plinthMaterial);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.34;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // 3. Stepped circular architectural exhibition plinth (sits flush below model Y = 0)
  const plinthUpperGeo = new THREE.CylinderGeometry(14.8, 15.1, 0.24, 96);
  const plinthUpper = new THREE.Mesh(plinthUpperGeo, plinthMaterial);
  plinthUpper.position.y = -0.14;
  plinthUpper.receiveShadow = true;
  group.add(plinthUpper);

  const plinthBaseGeo = new THREE.CylinderGeometry(16.0, 16.4, 0.14, 96);
  const plinthBase = new THREE.Mesh(plinthBaseGeo, plinthMaterial);
  plinthBase.position.y = -0.29;
  plinthBase.receiveShadow = true;
  group.add(plinthBase);

  // 4. Radial contact shadow directly under the monument (Y = -0.015 so zero Z-fighting)
  const shadowTex = createContactShadowTexture();
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadowPlaneGeo = new THREE.PlaneGeometry(31, 31);
  const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowMaterial);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.015;
  group.add(shadowPlane);

  // 5. Architectural survey compass ring on the plinth (Y = -0.012, polygonOffset)
  const ringTex = createCompassRingTexture(maxAniso);
  const ringMaterial = new THREE.MeshBasicMaterial({
    map: ringTex,
    color: 0x7b6f5d,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ringGeo = new THREE.PlaneGeometry(31.2, 31.2);
  const ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = -0.012;
  group.add(ringMesh);

  const applyTheme = (theme: LightingTheme) => {
    skyMaterial.uniforms.uTopColor.value.setHex(theme.skyTop);
    skyMaterial.uniforms.uHorizonColor.value.setHex(theme.skyHorizon);
    skyMaterial.uniforms.uGroundColor.value.setHex(theme.groundColor);
    plinthMaterial.color.setHex(theme.plinthColor);
    ringMaterial.color.setHex(theme.ringColor);
    shadowMaterial.opacity = theme.uiTheme === 'dark' ? 0.72 : 0.48;
  };

  const setPlinthVisible = (visible: boolean) => {
    group.visible = visible;
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMaterial.dispose();
    floorGeo.dispose();
    plinthUpperGeo.dispose();
    plinthBaseGeo.dispose();
    plinthTex.dispose();
    plinthMaterial.dispose();
    shadowPlaneGeo.dispose();
    shadowTex.dispose();
    shadowMaterial.dispose();
    ringGeo.dispose();
    ringTex.dispose();
    ringMaterial.dispose();
  };

  return {
    group,
    skyMesh,
    skyMaterial,
    plinthMaterial,
    ringMaterial,
    shadowMaterial,
    applyTheme,
    setPlinthVisible,
    dispose,
  };
}
