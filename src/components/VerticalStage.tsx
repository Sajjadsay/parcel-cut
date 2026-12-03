import React from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Grid,
  Download,
  CheckCircle2,
} from 'lucide-react';
import { formatTimecode } from '../utils/timelineBuilder';
import { TimelineShot } from '../types/reel';

interface VerticalStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  currentTime: number;
  totalDuration: number;
  onSeek: (time: number) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  showSafeGuides: boolean;
  onToggleSafeGuides: () => void;
  activeShot: TimelineShot | null;
  timeline: TimelineShot[];
  isExporting: boolean;
  exportProgress: number;
  exportedVideoUrl: string | null;
  exportedExt: string;
}

export const VerticalStage: React.FC<VerticalStageProps> = ({
  canvasRef,
  isPlaying,
  onTogglePlay,
  onRestart,
  currentTime,
  totalDuration,
  onSeek,
  isMuted,
  onToggleMute,
  showSafeGuides,
  onToggleSafeGuides,
  activeShot,
  timeline,
  isExporting,
  exportProgress,
  exportedVideoUrl,
  exportedExt,
}) => {
  return (
    <aside className="w-full lg:w-[340px] xl:w-[370px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0b0d17] p-5 flex flex-col items-center">
      {/* Top stage info bar */}
      <div className="w-full flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-white/[0.08]">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Vertical 9:16 Stage
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
            1080×1920 · {activeShot ? activeShot.actLabel : 'Ready'}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleSafeGuides}
          aria-pressed={showSafeGuides}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showSafeGuides
              ? 'bg-indigo-600 dark:bg-[#6e74f7] text-white border-indigo-600 dark:border-[#6e74f7]'
              : 'bg-white dark:bg-[#141728] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.1] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>Safe Guides</span>
        </button>
      </div>

      {/* 9:16 Viewport Frame */}
      <div className="relative mt-4 w-full max-w-[300px] aspect-[9/16] bg-[#07080f] rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] shadow-xl select-none">
        <canvas
          ref={canvasRef}
          width={540}
          height={960}
          onClick={onTogglePlay}
          className="w-full h-full block cursor-pointer"
        />

        {/* Optional 9:16 Social Safe-Zone Overlay */}
        {showSafeGuides && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute top-0 inset-x-0 h-[11%] border-b border-dashed border-teal-300/70 bg-teal-500/10 flex items-end justify-center pb-1">
              <span className="text-[10px] font-mono text-teal-200">
                Top UI Safe Margin
              </span>
            </div>
            <div className="absolute bottom-0 inset-x-0 h-[14%] border-t border-dashed border-teal-300/70 bg-teal-500/10 flex items-start justify-center pt-1">
              <span className="text-[10px] font-mono text-teal-200">
                Bottom Caption / CTA Safe Margin
              </span>
            </div>
            <div className="absolute inset-y-[11%] left-[6%] right-[6%] border border-dashed border-white/25" />
          </div>
        )}

        {/* Export Overlay Progress */}
        {isExporting && (
          <div className="absolute inset-0 bg-[#07080f]/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
            <div className="w-full max-w-[220px]">
              <p className="font-display text-sm font-semibold text-white mb-1">
                Rendering 1080×1920 Reel
              </p>
              <p className="text-xs text-slate-300 font-mono tabular-nums mb-4">
                {Math.round(exportProgress * 100)}% · Real-Time Mix
              </p>
              <div className="w-full h-2 bg-white/[0.12] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2dd4bf] transition-all duration-150"
                  style={{ width: `${Math.round(exportProgress * 100)}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Scrubbable Timeline & Transport */}
      <div className="w-full mt-4 space-y-3">
        <div className="relative">
          <input
            type="range"
            min={0}
            max={Math.max(1, totalDuration)}
            step={0.05}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            aria-label="Timeline playhead"
            className="w-full h-2 bg-slate-200 dark:bg-white/[0.1] rounded-lg cursor-pointer"
          />
          <div className="relative w-full h-1.5 mt-1">
            {timeline.map((shot) => {
              const leftPct = totalDuration > 0 ? (shot.startTime / totalDuration) * 100 : 0;
              return (
                <button
                  key={shot.id}
                  type="button"
                  title={`Jump to Shot ${shot.index}: ${shot.assetName}`}
                  onClick={() => onSeek(shot.startTime + 0.05)}
                  style={{ left: `${leftPct}%` }}
                  className="absolute top-0 w-0.5 h-1.5 bg-slate-400 dark:bg-slate-600 hover:bg-indigo-600 dark:hover:bg-[#818cf8] cursor-pointer"
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={timeline.length === 0 || isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRestart}
              disabled={timeline.length === 0 || isExporting}
              title="Restart from 00:00"
              className="p-2 text-slate-600 dark:text-slate-300 bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute backing track' : 'Mute backing track'}
              className="p-2 text-slate-600 dark:text-slate-300 bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
          </span>
        </div>

        {/* Ready Download Banner when Export Completes */}
        {exportedVideoUrl && !isExporting && (
          <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-teal-700 dark:text-[#2dd4bf] font-medium min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Ready ({exportedExt.toUpperCase()})
              </span>
            </div>
            <a
              href={exportedVideoUrl}
              download={`parcelcut-reel-1080x1920.${exportedExt}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-950 bg-[#2dd4bf] hover:bg-teal-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save Video</span>
            </a>
          </div>
        )}
      </div>
    </aside>
  );
};
