import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { Camera, Upload } from 'lucide-react';
import { BottomControlDock } from './components/BottomControlDock';
import { ColosseumStudioEngine } from './scene/ColosseumStudioEngine';
import { LIGHTING_THEMES } from './scene/studioEnvironment';
import {
  DEFAULT_VIEWER_CONFIG,
  type CameraPresetId,
  type LoadProgress,
  type ModelStats,
  type ViewerConfig,
} from './scene/types';

const DEFAULT_MODEL_URL = `${import.meta.env.BASE_URL}models/colosseum.glb`;
const DEFAULT_MODEL_NAME = 'Untitled.glb';

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ColosseumStudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [config, setConfig] = useState<ViewerConfig>(DEFAULT_VIEWER_CONFIG);
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>('exterior');
  const [stats, setStats] = useState<ModelStats | null>(null);
  const [progress, setProgress] = useState<LoadProgress>({
    phase: 'downloading',
    percent: 4,
    message: 'Initializing 3D architectural stage...',
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const isDarkUi = LIGHTING_THEMES[config.lightingPreset].uiTheme === 'dark';

  // Mount WebGL engine once inside isolated container ref
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new ColosseumStudioEngine(host, DEFAULT_VIEWER_CONFIG, {
      onProgress: (next) => setProgress(next),
      onModelLoaded: (loadedStats) => setStats(loadedStats),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    void engine.loadFromUrl(DEFAULT_MODEL_URL, DEFAULT_MODEL_NAME);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push config updates into the running Three.js engine without tearing down canvas
  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config]);

  // Keyboard shortcut: 'H' toggles HUD collapse for Zen / full-screen inspection
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleConfigChange = useCallback((patch: Partial<ViewerConfig>) => {
    setConfig((prev) => ({
      ...prev,
      ...patch,
      quadrants: patch.quadrants ? { ...patch.quadrants } : prev.quadrants,
    }));
  }, []);

  const handleSelectCamera = useCallback((preset: CameraPresetId) => {
    setActiveCamera(preset);
    engineRef.current?.setCameraPreset(preset, false);
  }, []);

  const handleResetAll = useCallback(() => {
    setConfig(DEFAULT_VIEWER_CONFIG);
    setActiveCamera('exterior');
    engineRef.current?.setCameraPreset('exterior', false);
  }, []);

  const handleCaptureScreenshot = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const dataUrl = engine.captureScreenshot();
    const link = document.createElement('a');
    link.download = `${(stats?.displayTitle ?? 'model')
      .toLowerCase()
      .replace(/\s+/g, '-')}-render.png`;
    link.href = dataUrl;
    link.click();
  }, [stats?.displayTitle]);

  const handleLoadLocalFile = useCallback((file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setProgress({
        phase: 'error',
        percent: 0,
        message: 'Please select a .glb or .gltf 3D model file.',
      });
      return;
    }
    setActiveCamera('exterior');
    void engineRef.current?.loadFromFile(file);
  }, []);

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    handleLoadLocalFile(file);
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget === event.target) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    handleLoadLocalFile(file);
  };

  const actionBtnClass = isDarkUi
    ? 'bg-[#171a20]/90 text-[#f2eee7] border-[#ffffff]/14 hover:bg-[#232832]'
    : 'bg-[#f8f5ef]/92 text-[#1e1b18] border-[#1e1b18]/12 hover:bg-[#ffffff]';

  return (
    <div
      className="relative w-screen h-screen overflow-hidden select-none bg-[#d9cdb8]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Dedicated Empty Mount Container for WebGL Canvas */}
      <div
        ref={canvasHostRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Interactive 3D Model Viewport"
      />

      {/* Top-Left Minimal Monument Title & Unboxed Metadata */}
      <header className="fixed top-5 left-6 z-10 pointer-events-none max-w-[60vw]">
        <h1
          className={`font-display text-2xl sm:text-3xl font-semibold tracking-tight leading-tight ${
            isDarkUi ? 'text-[#f6f1e8]' : 'text-[#1c1916]'
          }`}
        >
          {stats?.displayTitle ?? 'Roman Colosseum'}
        </h1>
        <div
          className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium ${
            isDarkUi ? 'text-[#c2c7d1]' : 'text-[#4c453c]'
          }`}
        >
          <span>Blender GLB Studio</span>
          {stats && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {stats.triangles.toLocaleString()} triangles
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {stats.textureCount} textures
              </span>
            </>
          )}
        </div>
      </header>

      {/* Top-Right Compact Utility Actions */}
      <div className="fixed top-5 right-6 z-10 flex items-center gap-2.5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          onChange={handleFileInputChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${actionBtnClass}`}
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Load GLB</span>
        </button>
        <button
          type="button"
          onClick={handleCaptureScreenshot}
          disabled={progress.phase !== 'ready'}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${actionBtnClass}`}
        >
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Capture PNG</span>
        </button>
      </div>

      {/* Loading / Error State Overlay (never a raw black void) */}
      {(progress.phase === 'downloading' ||
        progress.phase === 'optimizing' ||
        progress.phase === 'error') && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#e8dfd0]/90 pointer-events-auto">
          <div className="w-[min(400px,88vw)] rounded-xl bg-[#faf8f4] border border-[#1e1b18]/12 p-6 text-[#1e1b18] shadow-[0_16px_44px_rgba(32,26,18,0.14)]">
            <h2 className="font-display text-xl font-semibold">
              {progress.phase === 'error'
                ? 'Could Not Load Model'
                : 'Preparing 3D Monument'}
            </h2>
            <p className="mt-1.5 text-sm text-[#5b5349]">{progress.message}</p>

            {progress.phase !== 'error' ? (
              <div className="mt-4">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e1b18]/10">
                  <div
                    className="h-full bg-[#2b2620] transition-[width] duration-200"
                    style={{ width: `${Math.max(8, progress.percent)}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-[#696055] font-mono tabular-nums">
                  <span>
                    {progress.phase === 'optimizing'
                      ? 'Optimizing instanced geometry'
                      : 'Loading binary GLB'}
                  </span>
                  <span>{progress.percent}%</span>
                </div>
              </div>
            ) : (
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    void engineRef.current?.loadFromUrl(
                      DEFAULT_MODEL_URL,
                      DEFAULT_MODEL_NAME
                    )
                  }
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1f1c18] text-[#faf8f4] hover:bg-[#332e27] transition-colors cursor-pointer"
                >
                  Reload Default Model
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#1e1b18]/18 text-[#1e1b18] hover:bg-[#1e1b18]/5 transition-colors cursor-pointer"
                >
                  Choose Another GLB
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* WebGL Context Lost Safety Banner */}
      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#181b20]/95 text-[#f2eee7]">
          <div className="max-w-sm rounded-xl border border-white/12 bg-[#20242c] p-6 text-center">
            <h2 className="font-display text-lg font-semibold">
              WebGL Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-[#a8adb8]">
              Your browser temporarily paused 3D rendering. Waiting for the
              graphics context to restore.
            </p>
          </div>
        </div>
      )}

      {/* Drag-and-Drop GLB Replacement Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#171a20]/80 pointer-events-none">
          <div className="rounded-xl border-2 border-dashed border-[#e8dcc7] bg-[#171a20]/95 px-10 py-8 text-center text-[#f6f1e8]">
            <p className="font-display text-xl font-semibold">
              Drop Your Blender .glb File
            </p>
            <p className="mt-1.5 text-sm text-[#c2c7d1]">
              Automatically centered, lit, and instanced on release
            </p>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <BottomControlDock
        config={config}
        activeCamera={activeCamera}
        stats={stats}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
        onConfigChange={handleConfigChange}
        onSelectCamera={handleSelectCamera}
        onResetAll={handleResetAll}
      />
    </div>
  );
}
