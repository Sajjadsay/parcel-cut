import React, { useEffect, useState } from 'react';
import { Download, Play, CopyCheck } from 'lucide-react';
import {
  MediaAsset,
  PropertyContext,
  TimelineShot,
  TransitionType,
} from '../types/reel';
import {
  formatCategoryLabel,
  formatFramingLabel,
} from '../utils/assetInspector';
import {
  formatMotionLabel,
  formatTimecode,
  formatTransitionLabel,
  generateProductionSheetMarkdown,
} from '../utils/timelineBuilder';

interface AssetInspectionViewProps {
  assets: MediaAsset[];
  timeline: TimelineShot[];
  onSelectAssetAndJump: (assetId: string) => void;
}

export const AssetInspectionView: React.FC<AssetInspectionViewProps> = ({
  assets,
  timeline,
  onSelectAssetAndJump,
}) => {
  const includedIds = new Set(timeline.map((s) => s.assetId));
  const includedCount = assets.filter((a) => includedIds.has(a.id)).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Source Asset Inspection Log
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Measured orientation, resolution, and mixed-aspect-ratio framing treatment for every uploaded file.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
          <span>{assets.length} total assets</span>
          <span aria-hidden="true">·</span>
          <span className="text-indigo-700 dark:text-[#818cf8] font-medium">
            {includedCount}/{assets.length} included
          </span>
        </div>
      </div>

      {assets.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f] text-center text-sm text-slate-500 dark:text-slate-400">
          No source assets loaded yet. Add Land Images, Video Clips, or Map Screenshots in Media & Context.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#10121f]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">File Name</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Orientation</th>
                <th className="py-2.5 px-3 text-right">Resolution / Ratio</th>
                <th className="py-2.5 px-3 text-right">Duration</th>
                <th className="py-2.5 px-4">Framing Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {assets.map((asset) => (
                <tr
                  key={asset.id}
                  onClick={() => onSelectAssetAndJump(asset.id)}
                  className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                    {asset.name}
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatCategoryLabel(asset.category)}
                  </td>
                  <td className="py-3 px-3 text-slate-600 dark:text-slate-300 capitalize whitespace-nowrap">
                    {asset.orientation}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {asset.width}×{asset.height} · {asset.aspectRatioLabel}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {asset.durationSec ? `${asset.durationSec.toFixed(1)}s` : 'Still'}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {formatFramingLabel(asset.framingTreatment)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

interface TimelineCutsViewProps {
  assets: MediaAsset[];
  timeline: TimelineShot[];
  context: PropertyContext;
  currentTime: number;
  onJumpToTime: (t: number) => void;
  onPreviewTransition: (shotStartTime: number) => void;
  onUpdateShotTransition: (shotId: string, transition: TransitionType) => void;
  onApplyTransitionToAll: (transition: TransitionType) => void;
}

interface TransitionStyleSpec {
  id: TransitionType;
  label: string;
  durationLabel: string;
  summary: string;
}

const TRANSITION_GALLERY: TransitionStyleSpec[] = [
  {
    id: 'cross_dissolve',
    label: 'Crossfade',
    durationLabel: '0.48s',
    summary: 'Smooth opacity blend',
  },
  {
    id: 'whip_left',
    label: 'Slide Left',
    durationLabel: '0.42s',
    summary: 'Horizontal push left',
  },
  {
    id: 'whip_right',
    label: 'Slide Right',
    durationLabel: '0.42s',
    summary: 'Horizontal push right',
  },
  {
    id: 'smooth_zoom',
    label: 'Zoom',
    durationLabel: '0.48s',
    summary: 'Scale-in optical dissolve',
  },
  {
    id: 'dip_to_black',
    label: 'Dip to Black',
    durationLabel: '0.56s',
    summary: 'Fade through dark slate',
  },
  {
    id: 'clean_cut',
    label: 'Hard Cut',
    durationLabel: '0.00s',
    summary: 'Instant frame switch',
  },
];

const TransitionThumbnail: React.FC<{
  styleId: TransitionType;
  isActive: boolean;
}> = ({ styleId, isActive }) => {
  const accentStroke = isActive ? '#6e74f7' : '#64748b';
  const frameFillA = '#272a42';
  const frameFillB = isActive ? '#6e74f7' : '#3d4166';

  return (
    <div className="relative w-full h-11 rounded-md bg-[#090b14] overflow-hidden border border-white/[0.08] flex items-center justify-center">
      {styleId === 'cross_dissolve' && (
        <svg viewBox="0 0 88 40" className="w-full h-full">
          <rect x="10" y="7" width="38" height="26" rx="2" fill={frameFillA} opacity="0.9" />
          <rect
            x="40"
            y="7"
            width="38"
            height="26"
            rx="2"
            fill={frameFillB}
            opacity="0.78"
            className="transition-transform duration-300 group-hover:-translate-x-2"
          />
          <line x1="44" y1="5" x2="44" y2="35" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="2 2" opacity="0.6" />
        </svg>
      )}

      {styleId === 'whip_left' && (
        <svg viewBox="0 0 88 40" className="w-full h-full">
          <rect
            x="8"
            y="7"
            width="32"
            height="26"
            rx="2"
            fill={frameFillA}
            className="transition-transform duration-300 group-hover:-translate-x-2"
          />
          <rect
            x="46"
            y="7"
            width="34"
            height="26"
            rx="2"
            fill={frameFillB}
            className="transition-transform duration-300 group-hover:-translate-x-2"
          />
          <path d="M52 20H36M36 20L41 15M36 20L41 25" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}

      {styleId === 'whip_right' && (
        <svg viewBox="0 0 88 40" className="w-full h-full">
          <rect
            x="8"
            y="7"
            width="34"
            height="26"
            rx="2"
            fill={frameFillB}
            className="transition-transform duration-300 group-hover:translate-x-2"
          />
          <rect
            x="48"
            y="7"
            width="32"
            height="26"
            rx="2"
            fill={frameFillA}
            className="transition-transform duration-300 group-hover:translate-x-2"
          />
          <path d="M36 20H52M52 20L47 15M52 20L47 25" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}

      {styleId === 'smooth_zoom' && (
        <svg viewBox="0 0 88 40" className="w-full h-full">
          <rect x="14" y="6" width="60" height="28" rx="2" fill={frameFillA} opacity="0.6" />
          <rect
            x="25"
            y="10"
            width="38"
            height="20"
            rx="2"
            fill={frameFillB}
            stroke="#e2e8f0"
            strokeWidth="1.2"
            className="origin-center transition-transform duration-300 group-hover:scale-110"
          />
          <path d="M22 9L27 12M66 9L61 12M22 31L27 28M66 31L61 28" stroke="#ffffff" strokeWidth="1.25" strokeLinecap="round" opacity="0.85" />
        </svg>
      )}

      {styleId === 'dip_to_black' && (
        <svg viewBox="0 0 88 40" className="w-full h-full">
          <rect x="8" y="7" width="26" height="26" rx="2" fill={frameFillA} />
          <rect x="34" y="7" width="20" height="26" rx="2" fill="#020617" stroke={accentStroke} strokeWidth="1" />
          <rect x="54" y="7" width="26" height="26" rx="2" fill={frameFillB} />
          <path d="M16 14C28 14 34 28 44 28C54 28 60 14 72 14" fill="none" stroke="#e2e8f0" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}

      {styleId === 'clean_cut' && (
        <svg viewBox="0 0 88 40" className="w-full h-full">
          <rect x="8" y="7" width="35" height="26" rx="1.5" fill={frameFillA} />
          <rect x="45" y="7" width="35" height="26" rx="1.5" fill={frameFillB} />
          <line x1="44" y1="5" x2="44" y2="35" stroke="#ffffff" strokeWidth="1.75" />
        </svg>
      )}
    </div>
  );
};

export const TimelineCutsView: React.FC<TimelineCutsViewProps> = ({
  assets,
  timeline,
  context,
  currentTime,
  onJumpToTime,
  onPreviewTransition,
  onUpdateShotTransition,
  onApplyTransitionToAll,
}) => {
  const editableShots = timeline.filter((s) => s.index > 1);
  const [selectedShotId, setSelectedShotId] = useState<string | null>(null);

  useEffect(() => {
    if (editableShots.length === 0) {
      setSelectedShotId(null);
      return;
    }
    if (!selectedShotId || !editableShots.some((s) => s.id === selectedShotId)) {
      setSelectedShotId(editableShots[0].id);
    }
  }, [editableShots, selectedShotId]);

  const activeEditableShot =
    editableShots.find((s) => s.id === selectedShotId) ?? editableShots[0] ?? null;

  const totalDuration =
    timeline.length > 0 ? timeline[timeline.length - 1].endTime : 0;

  const handleDownloadSheet = () => {
    const md = generateProductionSheetMarkdown(assets, timeline, context);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'parcelcut-production-sheet.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Timeline & Transition Gallery
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Style incoming transitions per clip and preview cuts live on the 9:16 stage.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {timeline.length} shots · {totalDuration.toFixed(1)}s
          </span>
          <button
            type="button"
            onClick={handleDownloadSheet}
            disabled={timeline.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Shot Sheet</span>
          </button>
        </div>
      </div>

      {/* Visual Transition Style Gallery */}
      {activeEditableShot && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f] p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Transition Style
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <label htmlFor="target-shot-select" className="sr-only">
                Target Shot Cut
              </label>
              <select
                id="target-shot-select"
                value={activeEditableShot.id}
                onChange={(e) => setSelectedShotId(e.target.value)}
                className="px-2.5 py-1 text-xs font-medium bg-white dark:bg-[#151829] border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              >
                {editableShots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Shot {String(s.index).padStart(2, '0')} · {s.assetName} (
                    {formatTimecode(s.startTime)})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPreviewTransition(activeEditableShot.startTime)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                <span>Preview Cut</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onApplyTransitionToAll(activeEditableShot.transitionIn)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#151829] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
              >
                <CopyCheck className="w-3 h-3" />
                <span>
                  Apply {formatTransitionLabel(activeEditableShot.transitionIn)} to All
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {TRANSITION_GALLERY.map((item) => {
              const isSelected = activeEditableShot.transitionIn === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onUpdateShotTransition(activeEditableShot.id, item.id)
                  }
                  aria-pressed={isSelected}
                  className={`group text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white dark:bg-[#181b2e] border-indigo-600 dark:border-[#6e74f7] ring-1 ring-indigo-600 dark:ring-[#6e74f7]'
                      : 'bg-white dark:bg-[#0d0f1a] border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16]'
                  }`}
                >
                  <TransitionThumbnail styleId={item.id} isActive={isSelected} />
                  <div className="mt-2 flex items-baseline justify-between gap-1">
                    <span
                      className={`text-xs font-semibold truncate ${
                        isSelected
                          ? 'text-indigo-700 dark:text-[#818cf8]'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.label}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {item.durationLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {timeline.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f] text-center text-sm text-slate-500 dark:text-slate-400">
          Timeline populates automatically once source assets are added.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#10121f]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Shot</th>
                <th className="py-2.5 px-3">Timecode</th>
                <th className="py-2.5 px-3">Act & Role</th>
                <th className="py-2.5 px-3">Source File</th>
                <th className="py-2.5 px-3">Motion / Effect</th>
                <th className="py-2.5 px-4">Transition In</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {timeline.map((shot) => {
                const isPlayingShot =
                  currentTime >= shot.startTime && currentTime < shot.endTime;
                const isGalleryTarget =
                  shot.index > 1 && activeEditableShot?.id === shot.id;

                return (
                  <tr
                    key={shot.id}
                    onClick={() => {
                      if (shot.index > 1) {
                        setSelectedShotId(shot.id);
                      }
                      onJumpToTime(shot.startTime + 0.05);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isGalleryTarget
                        ? 'bg-indigo-50/70 dark:bg-[#6e74f7]/10'
                        : isPlayingShot
                        ? 'bg-slate-50 dark:bg-white/[0.04]'
                        : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Play
                          className={`w-3 h-3 ${
                            isPlayingShot
                              ? 'text-teal-600 dark:text-[#2dd4bf] fill-teal-600 dark:fill-[#2dd4bf]'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span>{String(shot.index).padStart(2, '0')}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {formatTimecode(shot.startTime)}–{formatTimecode(shot.endTime)}
                    </td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {shot.actLabel}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 dark:text-slate-100 max-w-[150px] truncate">
                      {shot.assetName}
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatMotionLabel(shot.motionEffect)}
                    </td>
                    <td
                      className="py-3 px-4 whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {shot.index === 1 ? (
                        <span className="text-slate-500 dark:text-slate-400">
                          Opening Fade-In
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedShotId(shot.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                            isGalleryTarget
                              ? 'bg-indigo-600 dark:bg-[#6e74f7] text-white border-indigo-600 dark:border-[#6e74f7]'
                              : 'bg-white dark:bg-[#151829] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-white/[0.1] hover:border-indigo-600 dark:hover:border-[#6e74f7]'
                          }`}
                        >
                          {formatTransitionLabel(shot.transitionIn)}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
