export type LightingPresetId = 'roman-sun' | 'midday' | 'twilight' | 'studio';

export type ShadingMode = 'textured' | 'clay' | 'wireframe' | 'xray';

export type CameraPresetId =
  | 'exterior'
  | 'aerial'
  | 'arena'
  | 'arches'
  | 'elevation';

export type SectionAxis = 'off' | 'y' | 'x' | 'z';

export type QuadrantKey = 'q1' | 'q2' | 'q3' | 'q4';

export interface QuadrantVisibility {
  q1: boolean;
  q2: boolean;
  q3: boolean;
  q4: boolean;
}

export interface ModelStats {
  fileName: string;
  displayTitle: string;
  triangles: number;
  rawDrawCalls: number;
  optimizedDrawCalls: number;
  materialCount: number;
  textureCount: number;
  dimensions: {
    width: number;
    height: number;
    depth: number;
  };
  hasQuadrants: boolean;
  hasOriginDefinitions: boolean;
  hiddenDefinitionCount: number;
}

export interface ViewerConfig {
  lightingPreset: LightingPresetId;
  sunAzimuth: number; // degrees 0-360
  sunElevation: number; // degrees 12-82
  shadingMode: ShadingMode;
  sectionAxis: SectionAxis;
  sectionAmount: number; // 0-100 (% of model kept)
  explodeAmount: number; // 0-100
  quadrants: QuadrantVisibility;
  autoRotate: boolean;
  showPlinth: boolean;
  includeOriginDefinitions: boolean;
}

export interface LoadProgress {
  phase: 'downloading' | 'optimizing' | 'ready' | 'error';
  percent: number;
  message: string;
}

export const DEFAULT_VIEWER_CONFIG: ViewerConfig = {
  lightingPreset: 'roman-sun',
  sunAzimuth: 38,
  sunElevation: 36,
  shadingMode: 'textured',
  sectionAxis: 'off',
  sectionAmount: 55,
  explodeAmount: 0,
  quadrants: {
    q1: true,
    q2: true,
    q3: true,
    q4: true,
  },
  autoRotate: false,
  showPlinth: true,
  includeOriginDefinitions: false,
};
