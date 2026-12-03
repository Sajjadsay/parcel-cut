/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { SidebarNav, WorkspaceViewId } from './components/SidebarNav';
import { AssetBucketPanel } from './components/AssetBucketPanel';
import { VerticalStage } from './components/VerticalStage';
import {
  AssetInspectionView,
  TimelineCutsView,
} from './components/InspectionAndTimeline';
import { AiStudioWorkspace } from './components/AiStudioWorkspace';
import {
  AssetCategory,
  MediaAsset,
  PropertyContext,
  TimelineShot,
  TransitionType,
} from './types/reel';
import {
  SAMPLE_ASSET_DEFINITIONS,
  SAMPLE_PROPERTY_CONTEXT,
} from './data/sampleProject';
import {
  inspectExistingImageAsset,
  inspectUploadedFile,
} from './utils/assetInspector';
import { buildReelTimeline } from './utils/timelineBuilder';
import {
  computeSpeedRampRate,
  MediaSourceMap,
  renderReelFrame,
} from './utils/reelRenderer';
import { ReelAudioSynth } from './utils/audioEngine';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [context, setContext] = useState<PropertyContext>(SAMPLE_PROPERTY_CONTEXT);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [transitionOverrides, setTransitionOverrides] = useState<
    Record<string, TransitionType>
  >({});

  const [activeView, setActiveView] = useState<WorkspaceViewId>('media');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [showSafeGuides, setShowSafeGuides] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportedExt, setExportedExt] = useState('webm');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceMapRef = useRef<MediaSourceMap>(new Map());
  const audioSynthRef = useRef<ReelAudioSynth | null>(null);
  const playStartPerfRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);

  if (!audioSynthRef.current) {
    audioSynthRef.current = new ReelAudioSynth();
  }

  // Load realistic sample land parcel assets on mount
  const loadSampleProject = useCallback(async () => {
    setIsPlaying(false);
    audioSynthRef.current?.stop();
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setTransitionOverrides({});

    const inspected = await Promise.all(
      SAMPLE_ASSET_DEFINITIONS.map((def) => inspectExistingImageAsset(def))
    );
    setAssets(inspected);
    setContext(SAMPLE_PROPERTY_CONTEXT);
    setSelectedAssetId(inspected[0]?.id ?? null);
  }, []);

  useEffect(() => {
    void loadSampleProject();
  }, [loadSampleProject]);

  // Compute timeline automatically from all assets + user transition overrides
  const timeline: TimelineShot[] = useMemo(() => {
    const base = buildReelTimeline(assets, context);
    return base.map((shot) => ({
      ...shot,
      transitionIn: transitionOverrides[shot.id] ?? shot.transitionIn,
    }));
  }, [assets, context, transitionOverrides]);

  const assetMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    assets.forEach((a) => map.set(a.id, a));
    return map;
  }, [assets]);

  const totalDuration = useMemo(
    () => (timeline.length > 0 ? timeline[timeline.length - 1].endTime : 0),
    [timeline]
  );

  // Sync HTMLImageElement and HTMLVideoElement instances for every asset
  const [mediaVersion, setMediaVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const map = sourceMapRef.current;

    const activeIds = new Set(assets.map((a) => a.id));
    for (const key of Array.from(map.keys())) {
      if (!activeIds.has(key)) {
        const el = map.get(key);
        if (el instanceof HTMLVideoElement) {
          el.pause();
        }
        map.delete(key);
      }
    }

    const loadAll = async () => {
      await Promise.all(
        assets.map(
          (asset) =>
            new Promise<void>((resolve) => {
              const existing = map.get(asset.id);
              if (existing) {
                resolve();
                return;
              }
              if (asset.mediaType === 'video') {
                const video = document.createElement('video');
                video.muted = true;
                video.playsInline = true;
                video.preload = 'auto';
                video.loop = true;
                video.onloadeddata = () => {
                  if (!cancelled) map.set(asset.id, video);
                  resolve();
                };
                video.onerror = () => resolve();
                video.src = asset.url;
              } else {
                const img = new Image();
                img.onload = () => {
                  if (!cancelled) map.set(asset.id, img);
                  resolve();
                };
                img.onerror = () => resolve();
                img.src = asset.url;
              }
            })
        )
      );
      if (!cancelled) {
        setMediaVersion((v) => v + 1);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [assets]);

  // Sync audio synth settings
  useEffect(() => {
    const synth = audioSynthRef.current;
    if (!synth) return;
    synth.setMode(context.audioMode, context.customAudioUrl);
    synth.setVolume(context.audioVolume);
  }, [context.audioMode, context.customAudioUrl, context.audioVolume]);

  // Sync any real <video> element playhead to current shot local time
  const syncVideoElements = useCallback(
    (timeSec: number, playing: boolean) => {
      const activeShot =
        timeline.find((s) => timeSec >= s.startTime && timeSec < s.endTime) ??
        timeline[timeline.length - 1];

      for (const [id, el] of sourceMapRef.current.entries()) {
        if (!(el instanceof HTMLVideoElement)) continue;
        if (activeShot && activeShot.assetId === id) {
          const localTime = Math.max(0, timeSec - activeShot.startTime);
          const localProgress = localTime / Math.max(0.1, activeShot.duration);
          el.playbackRate = computeSpeedRampRate(localProgress);

          if (playing) {
            if (el.paused) {
              void el.play().catch(() => {});
            }
            const targetVidTime = localTime % (el.duration || 10);
            if (Math.abs(el.currentTime - targetVidTime) > 0.35) {
              el.currentTime = targetVidTime;
            }
          } else {
            if (!el.paused) el.pause();
            const targetVidTime = localTime % (el.duration || 10);
            if (Math.abs(el.currentTime - targetVidTime) > 0.08) {
              el.currentTime = targetVidTime;
            }
          }
        } else {
          if (!el.paused) el.pause();
        }
      }
    },
    [timeline]
  );

  // Paint a single preview frame whenever state or playhead changes
  const drawCurrentPreviewFrame = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderReelFrame(
        ctx,
        canvas.width,
        canvas.height,
        timeSec,
        timeline,
        assetMap,
        sourceMapRef.current,
        context
      );
    },
    [timeline, assetMap, context]
  );

  useEffect(() => {
    if (!isPlaying && !isExporting) {
      syncVideoElements(currentTime, false);
      drawCurrentPreviewFrame(currentTime);
    }
  }, [
    currentTime,
    isPlaying,
    isExporting,
    mediaVersion,
    drawCurrentPreviewFrame,
    syncVideoElements,
  ]);

  // Main RAF loop during playback
  useEffect(() => {
    if (!isPlaying || isExporting || totalDuration <= 0) return;

    playStartPerfRef.current = performance.now();
    playStartOffsetRef.current = currentTimeRef.current;
    audioSynthRef.current?.start(playStartOffsetRef.current);

    let rafId = 0;
    const tick = () => {
      const elapsed = (performance.now() - playStartPerfRef.current) / 1000;
      let nextTime = playStartOffsetRef.current + elapsed;

      if (nextTime >= totalDuration) {
        nextTime = 0;
        playStartPerfRef.current = performance.now();
        playStartOffsetRef.current = 0;
        audioSynthRef.current?.start(0);
      }

      currentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      syncVideoElements(nextTime, true);
      drawCurrentPreviewFrame(nextTime);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioSynthRef.current?.stop();
    };
  }, [
    isPlaying,
    isExporting,
    totalDuration,
    drawCurrentPreviewFrame,
    syncVideoElements,
  ]);

  const handleTogglePlay = () => {
    if (timeline.length === 0 || isExporting) return;
    setIsPlaying((prev) => !prev);
  };

  const handleSeek = (t: number) => {
    const clamped = Math.min(Math.max(0, t), Math.max(0, totalDuration - 0.01));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    if (isPlaying) {
      playStartPerfRef.current = performance.now();
      playStartOffsetRef.current = clamped;
      audioSynthRef.current?.start(clamped);
    }
  };

  const handleRestart = () => {
    handleSeek(0);
  };

  const classifyDroppedFile = (file: File): AssetCategory => {
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|mov|webm|m4v|avi)$/i.test(file.name);
    if (isVideo) return 'video_clip';
    if (/\b(map|parcel|satellite|plot|location|pin|route)\b/i.test(file.name)) {
      return 'map_screenshot';
    }
    return 'land_image';
  };

  const handleUploadFiles = async (
    files: FileList | File[],
    category?: AssetCategory
  ) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    const categoryCounts: Record<AssetCategory, number> = {
      land_image: assets.filter((a) => a.category === 'land_image').length,
      video_clip: assets.filter((a) => a.category === 'video_clip').length,
      map_screenshot: assets.filter((a) => a.category === 'map_screenshot').length,
    };

    const tasks = fileArray.map((file) => {
      const targetCategory = category ?? classifyDroppedFile(file);
      const idx = categoryCounts[targetCategory]++;
      return inspectUploadedFile(file, targetCategory, idx);
    });

    const settled = await Promise.allSettled(tasks);
    const newlyInspected: MediaAsset[] = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        newlyInspected.push(result.value);
      }
    }

    if (newlyInspected.length > 0) {
      setAssets((prev) => [...prev, ...newlyInspected]);
      setSelectedAssetId(newlyInspected[0].id);
    }
  };

  const handleRemoveAsset = (id: string) => {
    setAssets((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target && !target.isSample) {
        URL.revokeObjectURL(target.url);
      }
      const next = prev.filter((a) => a.id !== id);
      if (selectedAssetId === id) {
        setSelectedAssetId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleUpdateAsset = (id: string, patch: Partial<MediaAsset>) => {
    setAssets((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
  };

  const handleClearAll = () => {
    setIsPlaying(false);
    audioSynthRef.current?.stop();
    assets.forEach((a) => {
      if (!a.isSample) URL.revokeObjectURL(a.url);
    });
    setAssets([]);
    setSelectedAssetId(null);
    setCurrentTime(0);
    currentTimeRef.current = 0;
  };

  const handleUploadAudio = (file: File) => {
    if (context.customAudioUrl) {
      URL.revokeObjectURL(context.customAudioUrl);
    }
    const url = URL.createObjectURL(file);
    setContext((prev) => ({
      ...prev,
      audioMode: 'custom_audio',
      customAudioUrl: url,
      customAudioName: file.name,
    }));
  };

  // Real 1080x1920 Video Render & Export via Offscreen Canvas + MediaRecorder
  const handleExportReel = async () => {
    if (timeline.length === 0 || isExporting) return;

    setIsPlaying(false);
    audioSynthRef.current?.stop();
    if (exportedVideoUrl) {
      URL.revokeObjectURL(exportedVideoUrl);
      setExportedVideoUrl(null);
    }

    setIsExporting(true);
    setExportProgress(0);

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = 1080;
    exportCanvas.height = 1920;
    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) {
      setIsExporting(false);
      return;
    }

    const canvasStream = exportCanvas.captureStream(context.fps);
    const audioBundle =
      audioSynthRef.current?.createExportAudioStream(totalDuration) ?? null;

    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...(audioBundle ? audioBundle.stream.getAudioTracks() : []),
    ]);

    const preferredTypes = [
      { mime: 'video/mp4;codecs=avc1,mp4a', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mime: 'video/webm', ext: 'webm' },
    ];
    const supported =
      preferredTypes.find((t) => MediaRecorder.isTypeSupported(t.mime)) ?? {
        mime: '',
        ext: 'webm',
      };

    const recorder = supported.mime
      ? new MediaRecorder(combinedStream, {
          mimeType: supported.mime,
          videoBitsPerSecond: 6_500_000,
        })
      : new MediaRecorder(combinedStream);

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start(250);
    const exportStartPerf = performance.now();

    await new Promise<void>((resolveRender) => {
      const stepFrame = () => {
        const elapsedSec = (performance.now() - exportStartPerf) / 1000;
        const clampedTime = Math.min(elapsedSec, totalDuration);

        syncVideoElements(clampedTime, true);
        renderReelFrame(
          exportCtx,
          1080,
          1920,
          clampedTime,
          timeline,
          assetMap,
          sourceMapRef.current,
          context
        );

        const previewCtx = canvasRef.current?.getContext('2d');
        if (previewCtx && canvasRef.current) {
          previewCtx.drawImage(
            exportCanvas,
            0,
            0,
            canvasRef.current.width,
            canvasRef.current.height
          );
        }

        setCurrentTime(clampedTime);
        setExportProgress(Math.min(1, clampedTime / totalDuration));

        if (elapsedSec < totalDuration) {
          requestAnimationFrame(stepFrame);
        } else {
          resolveRender();
        }
      };
      requestAnimationFrame(stepFrame);
    });

    recorder.stop();
    audioBundle?.stop();
    syncVideoElements(0, false);
    await donePromise;

    const outputBlob = new Blob(chunks, {
      type: supported.mime || 'video/webm',
    });
    const outUrl = URL.createObjectURL(outputBlob);
    setExportedExt(supported.ext);
    setExportedVideoUrl(outUrl);
    setIsExporting(false);
    setExportProgress(1);
    currentTimeRef.current = 0;
    setCurrentTime(0);
  };

  const activeShot =
    timeline.find((s) => currentTime >= s.startTime && currentTime < s.endTime) ??
    timeline[0] ??
    null;

  const isAiView =
    activeView === 'voice_notes' ||
    activeView === 'translate' ||
    activeView === 'decide' ||
    activeView === 'analyze_doc' ||
    activeView === 'embed_match';

  return (
    <div className="min-h-screen bg-[#f6f7fb] dark:bg-[#07080f] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onExportClick={() => void handleExportReel()}
        isExporting={isExporting}
        disabledExport={timeline.length === 0}
        theme={theme}
        onChangeTheme={setTheme}
      />

      <main className="relative flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col">
        {/* Subtle ambient nocturnal indigo glow behind workspace frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-12 h-[520px] opacity-0 dark:opacity-100 transition-opacity"
          style={{
            background:
              'radial-gradient(ellipse 65% 55% at 55% 15%, rgba(110, 116, 247, 0.14), rgba(45, 212, 191, 0.04) 45%, transparent 75%)',
          }}
        />

        {/* Framed Studio Shell */}
        <div className="relative z-10 flex-1 rounded-2xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0d0f1a] shadow-lg dark:shadow-[0_24px_80px_rgba(0,0,0,0.65)] flex flex-col md:flex-row overflow-hidden">
          {/* Desktop Left Icon Sidebar */}
          <SidebarNav
            activeView={activeView}
            onSelectView={setActiveView}
            theme={theme}
            onChangeTheme={setTheme}
          />

          {/* Center + Right Docked Vertical Stage */}
          <div className="flex-1 min-w-0 flex flex-col lg:flex-row">
            {/* Active Workspace View (only the selected view is rendered) */}
            <div className="flex-1 min-w-0 p-5 sm:p-6 overflow-y-auto">
              {activeView === 'media' && (
                <AssetBucketPanel
                  assets={assets}
                  context={context}
                  selectedAssetId={selectedAssetId}
                  onSelectAsset={setSelectedAssetId}
                  onUploadFiles={(files, cat) => void handleUploadFiles(files, cat)}
                  onRemoveAsset={handleRemoveAsset}
                  onUpdateAsset={handleUpdateAsset}
                  onResetSample={() => void loadSampleProject()}
                  onClearAll={handleClearAll}
                  onUpdateContext={(patch) =>
                    setContext((prev) => ({ ...prev, ...patch }))
                  }
                  onUploadAudio={handleUploadAudio}
                />
              )}

              {activeView === 'timeline' && (
                <TimelineCutsView
                  assets={assets}
                  timeline={timeline}
                  context={context}
                  currentTime={currentTime}
                  onJumpToTime={(t) => handleSeek(t)}
                  onPreviewTransition={(shotStartTime) => {
                    const preCutTime = Math.max(0, shotStartTime - 0.55);
                    handleSeek(preCutTime);
                    setIsPlaying(true);
                  }}
                  onUpdateShotTransition={(shotId, trans) =>
                    setTransitionOverrides((prev) => ({ ...prev, [shotId]: trans }))
                  }
                  onApplyTransitionToAll={(trans) => {
                    const next: Record<string, TransitionType> = {};
                    timeline.forEach((s) => {
                      if (s.index > 1) {
                        next[s.id] = trans;
                      }
                    });
                    setTransitionOverrides(next);
                  }}
                />
              )}

              {activeView === 'assets' && (
                <AssetInspectionView
                  assets={assets}
                  timeline={timeline}
                  onSelectAssetAndJump={(assetId) => {
                    setSelectedAssetId(assetId);
                    const matchedShot = timeline.find((s) => s.assetId === assetId);
                    if (matchedShot) {
                      handleSeek(matchedShot.startTime + 0.05);
                    }
                    setActiveView('media');
                  }}
                />
              )}

              {isAiView && (
                <AiStudioWorkspace
                  activeTab={activeView}
                  assets={assets}
                  context={context}
                  selectedAssetId={selectedAssetId}
                  onApplyExtractedContext={(patch) =>
                    setContext((prev) => ({ ...prev, ...patch }))
                  }
                  onSelectAndJumpAsset={(assetId) => {
                    setSelectedAssetId(assetId);
                    const matchedShot = timeline.find((s) => s.assetId === assetId);
                    if (matchedShot) {
                      handleSeek(matchedShot.startTime + 0.05);
                    }
                    setActiveView('media');
                  }}
                  onApplyAudioToReel={handleUploadAudio}
                />
              )}
            </div>

            {/* Docked Vertical 9:16 Stage */}
            <VerticalStage
              canvasRef={canvasRef}
              isPlaying={isPlaying}
              onTogglePlay={handleTogglePlay}
              onRestart={handleRestart}
              currentTime={currentTime}
              totalDuration={totalDuration}
              onSeek={handleSeek}
              isMuted={context.audioMode === 'muted'}
              onToggleMute={() =>
                setContext((prev) => ({
                  ...prev,
                  audioMode: prev.audioMode === 'muted' ? 'synth_beat' : 'muted',
                }))
              }
              showSafeGuides={showSafeGuides}
              onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
              activeShot={activeShot}
              timeline={timeline}
              isExporting={isExporting}
              exportProgress={exportProgress}
              exportedVideoUrl={exportedVideoUrl}
              exportedExt={exportedExt}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
