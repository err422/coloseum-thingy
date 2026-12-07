import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { LIGHTING_THEMES } from '../scene/studioEnvironment';
import type {
  CameraPresetId,
  LightingPresetId,
  ModelStats,
  QuadrantKey,
  SectionAxis,
  ShadingMode,
  ViewerConfig,
} from '../scene/types';

type DockTab = 'camera' | 'lighting' | 'inspect' | 'model';

interface BottomControlDockProps {
  config: ViewerConfig;
  activeCamera: CameraPresetId;
  stats: ModelStats | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onConfigChange: (patch: Partial<ViewerConfig>) => void;
  onSelectCamera: (preset: CameraPresetId) => void;
  onResetAll: () => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'exterior', label: 'Exterior' },
  { id: 'aerial', label: 'Aerial' },
  { id: 'arena', label: 'Arena Floor' },
  { id: 'arches', label: 'Grand Arches' },
  { id: 'elevation', label: 'Elevation' },
];

const LIGHTING_PRESETS: LightingPresetId[] = [
  'roman-sun',
  'midday',
  'twilight',
  'studio',
];

const SHADING_MODES: Array<{ id: ShadingMode; label: string }> = [
  { id: 'textured', label: 'Textured' },
  { id: 'clay', label: 'Clay Study' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'xray', label: 'X-Ray' },
];

const SECTION_AXES: Array<{ id: SectionAxis; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'y', label: 'Plan Cut' },
  { id: 'x', label: 'East–West' },
  { id: 'z', label: 'North–South' },
];

const QUADRANTS: Array<{ key: QuadrantKey; label: string }> = [
  { key: 'q1', label: 'Q1' },
  { key: 'q2', label: 'Q2' },
  { key: 'q3', label: 'Q3' },
  { key: 'q4', label: 'Q4' },
];

export function BottomControlDock({
  config,
  activeCamera,
  stats,
  collapsed,
  onToggleCollapse,
  onConfigChange,
  onSelectCamera,
  onResetAll,
}: BottomControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('camera');
  const isDarkUi = LIGHTING_THEMES[config.lightingPreset].uiTheme === 'dark';

  const surfaceClass = isDarkUi
    ? 'bg-[#171a20]/95 text-[#f2eee7] border-[#ffffff]/12 shadow-[0_14px_38px_rgba(0,0,0,0.48)]'
    : 'bg-[#f8f5ef]/96 text-[#1e1b18] border-[#1e1b18]/12 shadow-[0_12px_32px_rgba(32,26,18,0.16)]';

  const subtleBg = isDarkUi ? 'bg-[#ffffff]/7' : 'bg-[#1e1b18]/6';
  const mutedText = isDarkUi ? 'text-[#a8adb8]' : 'text-[#625b52]';
  const dividerClass = isDarkUi ? 'border-[#ffffff]/10' : 'border-[#1e1b18]/10';

  const segBtn = (active: boolean) =>
    active
      ? isDarkUi
        ? 'bg-[#e8dcc7] text-[#171a20] font-semibold'
        : 'bg-[#1f1c18] text-[#faf8f4] font-semibold'
      : isDarkUi
        ? 'text-[#c7ccd6] hover:text-white hover:bg-[#ffffff]/8'
        : 'text-[#4c463e] hover:text-[#1e1b18] hover:bg-[#1e1b18]/7';

  const handleToggleQuadrant = (key: QuadrantKey) => {
    onConfigChange({
      quadrants: {
        ...config.quadrants,
        [key]: !config.quadrants[key],
      },
    });
  };

  return (
    <div
      className="fixed bottom-5 left-1/2 z-20 w-[min(900px,94vw)] pointer-events-none"
      style={{
        transform: collapsed
          ? 'translate(-50%, calc(100% - 14px))'
          : 'translate(-50%, 0)',
        transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      {/* Top Edge Collapse / Expand Tab */}
      <div className="flex justify-center mb-1.5 pointer-events-auto">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-t-lg rounded-b-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${surfaceClass}`}
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </div>

      {/* Main Unified Dock Body */}
      <div
        className={`pointer-events-auto rounded-xl border ${surfaceClass}`}
        role="region"
        aria-label="3D Viewer Controls"
      >
        {/* Tab Row + Quick Reset */}
        <div
          className={`flex items-center justify-between gap-4 px-4 py-2.5 border-b ${dividerClass}`}
        >
          <div
            className={`inline-flex items-center gap-1 p-1 rounded-lg ${subtleBg}`}
            role="tablist"
            aria-label="Control sections"
          >
            {(
              [
                { id: 'camera', label: 'Camera' },
                { id: 'lighting', label: 'Lighting' },
                { id: 'inspect', label: 'Inspect' },
                { id: 'model', label: 'Model' },
              ] as Array<{ id: DockTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                  activeTab === tab.id
                )}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs">
            <span className={`${mutedText} whitespace-nowrap`}>
              Drag to orbit · Right-drag to pan · Scroll to zoom
            </span>
            <button
              type="button"
              onClick={onResetAll}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                false
              )}`}
              title="Reset view and inspection settings"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Active Tab Content */}
        <div className="px-4 py-3.5">
          {activeTab === 'camera' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {CAMERA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectCamera(preset.id)}
                    className={`px-3.5 py-2 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                      activeCamera === preset.id
                    )}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onConfigChange({ autoRotate: !config.autoRotate })
                  }
                  aria-pressed={config.autoRotate}
                  className={`px-3.5 py-2 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${dividerClass} ${segBtn(
                    config.autoRotate
                  )}`}
                >
                  {config.autoRotate ? 'Turntable On' : 'Turntable Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onConfigChange({ showPlinth: !config.showPlinth })
                  }
                  aria-pressed={config.showPlinth}
                  className={`px-3.5 py-2 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${dividerClass} ${segBtn(
                    config.showPlinth
                  )}`}
                >
                  {config.showPlinth ? 'Plinth Visible' : 'Plinth Hidden'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'lighting' && (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-lg ${subtleBg}`}>
                {LIGHTING_PRESETS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onConfigChange({ lightingPreset: id })}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                      config.lightingPreset === id
                    )}`}
                  >
                    {LIGHTING_THEMES[id].label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-5 flex-1 md:max-w-md">
                <label className="flex flex-col gap-1 flex-1 min-w-[130px]">
                  <div className="flex items-center justify-between text-xs">
                    <span className={mutedText}>Sun Azimuth</span>
                    <span className="font-mono tabular-nums font-medium">
                      {config.sunAzimuth}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={config.sunAzimuth}
                    onChange={(e) =>
                      onConfigChange({ sunAzimuth: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                <label className="flex flex-col gap-1 flex-1 min-w-[130px]">
                  <div className="flex items-center justify-between text-xs">
                    <span className={mutedText}>Sun Elevation</span>
                    <span className="font-mono tabular-nums font-medium">
                      {config.sunElevation}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={82}
                    step={1}
                    value={config.sunElevation}
                    onChange={(e) =>
                      onConfigChange({ sunElevation: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>
              </div>
            </div>
          )}

          {activeTab === 'inspect' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Shading Mode */}
                <div className="flex items-center gap-2.5">
                  <span className={`text-xs ${mutedText} whitespace-nowrap`}>
                    Shading
                  </span>
                  <div className={`inline-flex items-center gap-1 p-1 rounded-lg ${subtleBg}`}>
                    {SHADING_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onConfigChange({ shadingMode: m.id })}
                        className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                          config.shadingMode === m.id
                        )}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quadrant Cutaway (shown when model has symmetrical 4-quadrant structure) */}
                {stats?.hasQuadrants && (
                  <div className="flex items-center gap-2.5">
                    <span className={`text-xs ${mutedText} whitespace-nowrap`}>
                      Quadrants
                    </span>
                    <div className={`inline-flex items-center gap-1 p-1 rounded-lg ${subtleBg}`}>
                      {QUADRANTS.map((q) => (
                        <button
                          key={q.key}
                          type="button"
                          onClick={() => handleToggleQuadrant(q.key)}
                          aria-pressed={config.quadrants[q.key]}
                          className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                            config.quadrants[q.key]
                          )}`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                {/* Section Plane Controls */}
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
                  <span className={`text-xs ${mutedText} whitespace-nowrap`}>
                    Section Cut
                  </span>
                  <div className={`inline-flex items-center gap-1 p-1 rounded-lg ${subtleBg}`}>
                    {SECTION_AXES.map((axis) => (
                      <button
                        key={axis.id}
                        type="button"
                        onClick={() => onConfigChange({ sectionAxis: axis.id })}
                        className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${segBtn(
                          config.sectionAxis === axis.id
                        )}`}
                      >
                        {axis.label}
                      </button>
                    ))}
                  </div>

                  {config.sectionAxis !== 'off' && (
                    <div className="flex items-center gap-2.5 flex-1 min-w-[120px]">
                      <input
                        type="range"
                        min={5}
                        max={100}
                        step={1}
                        value={config.sectionAmount}
                        onChange={(e) =>
                          onConfigChange({
                            sectionAmount: Number(e.target.value),
                          })
                        }
                        aria-label="Section cut position"
                        className="studio-slider flex-1"
                      />
                      <span className="font-mono tabular-nums text-xs w-9 text-right">
                        {config.sectionAmount}%
                      </span>
                    </div>
                  )}
                </div>

                {/* Explode Quadrants */}
                {stats?.hasQuadrants && (
                  <label className="flex items-center gap-2.5 min-w-[200px]">
                    <span className={`text-xs ${mutedText} whitespace-nowrap`}>
                      Explode
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={config.explodeAmount}
                      onChange={(e) =>
                        onConfigChange({
                          explodeAmount: Number(e.target.value),
                        })
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="font-mono tabular-nums text-xs w-9 text-right">
                      {config.explodeAmount}%
                    </span>
                  </label>
                )}
              </div>
            </div>
          )}

          {activeTab === 'model' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {stats ? (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                  <div>
                    <div className={mutedText}>Source File</div>
                    <div className="font-mono tabular-nums font-medium mt-0.5">
                      {stats.fileName}
                    </div>
                  </div>
                  <div>
                    <div className={mutedText}>Triangles</div>
                    <div className="font-mono tabular-nums font-medium mt-0.5">
                      {stats.triangles.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className={mutedText}>Instanced Batches</div>
                    <div className="font-mono tabular-nums font-medium mt-0.5">
                      {stats.optimizedDrawCalls.toLocaleString()}{' '}
                      <span className={mutedText}>
                        (from {stats.rawDrawCalls.toLocaleString()})
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className={mutedText}>Materials · Textures</div>
                    <div className="font-mono tabular-nums font-medium mt-0.5">
                      {stats.materialCount} · {stats.textureCount}
                    </div>
                  </div>
                </div>
              ) : (
                <div className={`text-xs ${mutedText}`}>
                  Loading model geometry...
                </div>
              )}

              {stats?.hasOriginDefinitions && (
                <button
                  type="button"
                  onClick={() =>
                    onConfigChange({
                      includeOriginDefinitions:
                        !config.includeOriginDefinitions,
                    })
                  }
                  aria-pressed={config.includeOriginDefinitions}
                  className={`px-3 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${dividerClass} ${segBtn(
                    config.includeOriginDefinitions
                  )}`}
                  title="Toggle unplaced SketchUp/Blender component templates exported at world origin"
                >
                  {config.includeOriginDefinitions
                    ? `Showing ${stats.hiddenDefinitionCount} Origin Templates`
                    : `Origin Templates Filtered (${stats.hiddenDefinitionCount})`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
