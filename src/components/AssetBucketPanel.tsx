import React, { useRef } from 'react';
import {
  Upload,
  Trash2,
  RotateCcw,
  Image as ImageIcon,
  Film,
  MapPin,
  Music,
} from 'lucide-react';
import {
  AssetCategory,
  FramingTreatment,
  MediaAsset,
  PropertyContext,
} from '../types/reel';
import { formatFramingLabel } from '../utils/assetInspector';

interface AssetBucketPanelProps {
  assets: MediaAsset[];
  context: PropertyContext;
  selectedAssetId: string | null;
  onSelectAsset: (id: string) => void;
  onUploadFiles: (files: FileList | File[], category?: AssetCategory) => void;
  onRemoveAsset: (id: string) => void;
  onUpdateAsset: (id: string, patch: Partial<MediaAsset>) => void;
  onResetSample: () => void;
  onClearAll: () => void;
  onUpdateContext: (patch: Partial<PropertyContext>) => void;
  onUploadAudio: (file: File) => void;
}

export const AssetBucketPanel: React.FC<AssetBucketPanelProps> = ({
  assets,
  context,
  selectedAssetId,
  onSelectAsset,
  onUploadFiles,
  onRemoveAsset,
  onUpdateAsset,
  onResetSample,
  onClearAll,
  onUpdateContext,
  onUploadAudio,
}) => {
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const landInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const mapInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [dragTarget, setDragTarget] = React.useState<
    AssetCategory | 'bulk' | 'audio' | null
  >(null);

  const buckets: Array<{
    category: AssetCategory;
    title: string;
    accept: string;
    hint: string;
    icon: React.ReactNode;
    inputRef: React.RefObject<HTMLInputElement | null>;
  }> = [
    {
      category: 'land_image',
      title: 'Land Images',
      accept: 'image/*',
      hint: 'JPG, PNG, WEBP (9:16, 16:9, 4:3)',
      icon: <ImageIcon className="w-4 h-4 text-indigo-600 dark:text-[#818cf8]" />,
      inputRef: landInputRef,
    },
    {
      category: 'video_clip',
      title: 'Video Clips',
      accept: 'video/*',
      hint: 'MP4, MOV, WEBM walkthroughs',
      icon: <Film className="w-4 h-4 text-indigo-600 dark:text-[#818cf8]" />,
      inputRef: videoInputRef,
    },
    {
      category: 'map_screenshot',
      title: 'Map Screenshots',
      accept: 'image/*',
      hint: 'Wide & zoomed parcel maps',
      icon: <MapPin className="w-4 h-4 text-teal-600 dark:text-[#2dd4bf]" />,
      inputRef: mapInputRef,
    },
  ];

  const selectedAsset =
    assets.find((a) => a.id === selectedAssetId) || assets[0] || null;

  const handleDrop = (e: React.DragEvent, category?: AssetCategory) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, category);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Source Media Buckets */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Source Media & Framing
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Drag & drop multiple images, videos, or map screenshots — every uploaded file is included in the 40–50s cut.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Load Sample Parcel</span>
            </button>
            {assets.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:border-red-200 dark:hover:border-red-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {/* Multi-File Smart Drag & Drop Zone */}
        <input
          ref={bulkInputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div
          role="button"
          tabIndex={0}
          onClick={() => bulkInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              bulkInputRef.current?.click();
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            setDragTarget('bulk');
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (dragTarget !== 'bulk') setDragTarget('bulk');
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setDragTarget(null);
            }
          }}
          onDrop={(e) => handleDrop(e)}
          className={`mt-4 rounded-xl border-2 border-dashed px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors ${
            dragTarget === 'bulk'
              ? 'border-indigo-600 dark:border-[#6e74f7] bg-indigo-50/80 dark:bg-[#6e74f7]/15'
              : 'border-slate-300 dark:border-white/[0.14] bg-slate-50/60 dark:bg-[#10121f] hover:border-indigo-500/60 dark:hover:border-[#6e74f7]/60'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600/10 dark:bg-[#6e74f7]/20 flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4 text-indigo-600 dark:text-[#818cf8]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {dragTarget === 'bulk'
                  ? 'Release to upload all files at once'
                  : 'Drag & drop multiple images, videos, or map files here'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Or click to select multiple files at once · Auto-sorted into buckets below
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
            Browse Multiple Files
          </span>
        </div>

        {/* 3 Media Category Buckets */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mt-4">
          {buckets.map((bucket) => {
            const bucketAssets = assets.filter((a) => a.category === bucket.category);
            const isDraggingOver = dragTarget === bucket.category;
            return (
              <div
                key={bucket.category}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragTarget(bucket.category);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  if (dragTarget !== bucket.category) {
                    setDragTarget(bucket.category);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragTarget(null);
                  }
                }}
                onDrop={(e) => handleDrop(e, bucket.category)}
                className={`border rounded-xl p-3.5 flex flex-col justify-between transition-colors ${
                  isDraggingOver
                    ? 'border-dashed border-2 border-indigo-600 dark:border-[#6e74f7] bg-indigo-50/70 dark:bg-[#6e74f7]/15'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      {bucket.icon}
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {bucket.title}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {bucketAssets.length} files
                    </span>
                  </div>

                  {/* Asset list */}
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {bucketAssets.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => bucket.inputRef.current?.click()}
                        className="w-full py-5 px-2 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] text-xs text-slate-500 dark:text-slate-400 hover:border-indigo-500 dark:hover:border-[#6e74f7] transition-colors cursor-pointer text-center"
                      >
                        Drop multiple files here or click to browse
                      </button>
                    ) : (
                      bucketAssets.map((asset) => {
                        const isSelected = selectedAsset?.id === asset.id;
                        return (
                          <div
                            key={asset.id}
                            onClick={() => onSelectAsset(asset.id)}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-indigo-50/70 dark:bg-[#6e74f7]/15 border-indigo-600 dark:border-[#6e74f7] text-slate-900 dark:text-white'
                                : 'bg-white dark:bg-[#090b14] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/[0.15]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium truncate">
                                {asset.name}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                                {asset.aspectRatioLabel} · {asset.width}×{asset.height}
                                {asset.durationSec ? ` · ${asset.durationSec}s` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveAsset(asset.id);
                              }}
                              title={`Remove ${asset.name}`}
                              className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-white/[0.06]">
                  <input
                    ref={bucket.inputRef}
                    type="file"
                    multiple
                    accept={bucket.accept}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        onUploadFiles(e.target.files, bucket.category);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => bucket.inputRef.current?.click()}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-dashed transition-colors cursor-pointer ${
                      isDraggingOver
                        ? 'text-indigo-700 dark:text-white border-indigo-600 dark:border-[#6e74f7] bg-indigo-50 dark:bg-[#6e74f7]/25'
                        : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141728] border-slate-300 dark:border-white/[0.14] hover:border-indigo-500 dark:hover:border-[#6e74f7]'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isDraggingOver
                        ? `Drop to Add ${bucket.title}`
                        : `Drop or Select ${bucket.title}`}
                    </span>
                  </button>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center mt-1.5">
                    {bucket.hint}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Asset Framing & Map Pin Calibration */}
        {selectedAsset && (
          <div className="mt-5 p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f] grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Selected Source Preview
                {selectedAsset.category === 'map_screenshot'
                  ? ' · Click map to place Plot Pin'
                  : ''}
              </p>
              <div
                onClick={(e) => {
                  if (selectedAsset.category !== 'map_screenshot') return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.min(0.92, Math.max(0.08, (e.clientX - rect.left) / rect.width));
                  const y = Math.min(0.92, Math.max(0.08, (e.clientY - rect.top) / rect.height));
                  onUpdateAsset(selectedAsset.id, {
                    pinX: Number(x.toFixed(2)),
                    pinY: Number(y.toFixed(2)),
                  });
                }}
                className={`relative rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-[#07080f] ${
                  selectedAsset.category === 'map_screenshot' ? 'cursor-crosshair' : ''
                }`}
              >
                {selectedAsset.mediaType === 'video' ? (
                  <video
                    src={selectedAsset.url}
                    muted
                    playsInline
                    controls
                    className="w-full max-h-44 object-contain mx-auto"
                  />
                ) : (
                  <img
                    src={selectedAsset.url}
                    alt={selectedAsset.name}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-44 object-contain mx-auto"
                  />
                )}
                {selectedAsset.category === 'map_screenshot' && (
                  <div
                    style={{
                      left: `${selectedAsset.pinX * 100}%`,
                      top: `${selectedAsset.pinY * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                  >
                    <div className="w-5 h-5 rounded-full bg-teal-500 border-2 border-white shadow-md flex items-center justify-center">
                      <div className="w-1.5 h-1.5 rounded-full bg-white" />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="xl:col-span-7 space-y-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {selectedAsset.name}
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedAsset.orientation} · {selectedAsset.width}×{selectedAsset.height} ({selectedAsset.aspectRatioLabel})
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Mixed Aspect Ratio Rule
                  </label>
                  <select
                    value={selectedAsset.framingTreatment}
                    onChange={(e) =>
                      onUpdateAsset(selectedAsset.id, {
                        framingTreatment: e.target.value as FramingTreatment,
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
                  >
                    {selectedAsset.orientation === 'vertical' ? (
                      <option value="native_vertical_fill">
                        {formatFramingLabel('native_vertical_fill')}
                      </option>
                    ) : null}
                    {selectedAsset.category === 'map_screenshot' ? (
                      <option value="map_width_fit_zoom">
                        {formatFramingLabel('map_width_fit_zoom')}
                      </option>
                    ) : null}
                    <option value="horizontal_pan_scan">
                      {formatFramingLabel('horizontal_pan_scan')}
                    </option>
                    <option value="horizontal_blurred_frame">
                      {formatFramingLabel('horizontal_blurred_frame')}
                    </option>
                    <option value="native_vertical_fill">
                      9:16 Full-Screen Crop + Push-In
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Lower-Third Shot Caption
                  </label>
                  <input
                    type="text"
                    value={selectedAsset.captionOverride ?? ''}
                    placeholder="Auto-generated from act & shot role"
                    onChange={(e) =>
                      onUpdateAsset(selectedAsset.id, {
                        captionOverride: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
                  />
                </div>
              </div>

              {/* Subtle exposure & contrast balancing (strict realism) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
                    <span>Natural Exposure Balance</span>
                    <span className="font-mono tabular-nums">
                      {selectedAsset.exposureGain.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.9}
                    max={1.12}
                    step={0.01}
                    value={selectedAsset.exposureGain}
                    onChange={(e) =>
                      onUpdateAsset(selectedAsset.id, {
                        exposureGain: parseFloat(e.target.value),
                      })
                    }
                    className="w-full h-1.5 bg-slate-200 dark:bg-white/[0.1] rounded-lg cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
                    <span>White Balance / Contrast</span>
                    <span className="font-mono tabular-nums">
                      {selectedAsset.contrastGain.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.94}
                    max={1.08}
                    step={0.01}
                    value={selectedAsset.contrastGain}
                    onChange={(e) =>
                      onUpdateAsset(selectedAsset.id, {
                        contrastGain: parseFloat(e.target.value),
                      })
                    }
                    className="w-full h-1.5 bg-slate-200 dark:bg-white/[0.1] rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Property Context, Pacing & Audio */}
      <div className="pt-5 border-t border-slate-200 dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Property Context & Reel Parameters
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Property name and location animate over the first 5 seconds, followed by captions and the closing CTA card.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={context.showTitleOverlay}
              onChange={(e) =>
                onUpdateContext({ showTitleOverlay: e.target.checked })
              }
              className="w-4 h-4 rounded border-slate-300 dark:border-white/[0.2] text-indigo-600 focus:ring-indigo-600 cursor-pointer"
            />
            <span>0–5s Opening Title Overlay</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Property Name (0–5s Title Overlay)
            </label>
            <input
              type="text"
              value={context.propertyName}
              onChange={(e) => onUpdateContext({ propertyName: e.target.value })}
              placeholder="e.g., Oakwood Corner Parcel"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Location / Area (0–5s Subtitle)
            </label>
            <input
              type="text"
              value={context.location}
              onChange={(e) => onUpdateContext({ location: e.target.value })}
              placeholder="e.g., Near Ring Road, Peshawar"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Plot Size & Title
            </label>
            <input
              type="text"
              value={context.plotSize}
              onChange={(e) => onUpdateContext({ plotSize: e.target.value })}
              placeholder="e.g., 10 Marla / 2 Acres Corner Plot"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Key Features (Real-World Details)
            </label>
            <input
              type="text"
              value={context.features}
              onChange={(e) => onUpdateContext({ features: e.target.value })}
              placeholder="e.g., Paved road access, utilities nearby"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Call to Action (End Card)
            </label>
            <input
              type="text"
              value={context.callToAction}
              onChange={(e) => onUpdateContext({ callToAction: e.target.value })}
              placeholder="e.g., DM for price & site visit"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            />
          </div>
        </div>

        {/* Strict 40-50s Duration, FPS, Audio */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5 pt-5 border-t border-slate-200 dark:border-white/[0.08]">
          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              <span>Target Runtime (40–50s)</span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
                {context.targetDurationSec}s
              </span>
            </div>
            <input
              type="range"
              min={40}
              max={50}
              step={1}
              value={context.targetDurationSec}
              onChange={(e) =>
                onUpdateContext({ targetDurationSec: parseInt(e.target.value, 10) })
              }
              className="w-full h-2 bg-slate-200 dark:bg-white/[0.1] rounded-lg cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Map Pin Tag & Frame Rate
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={context.pinLabel}
                onChange={(e) => onUpdateContext({ pinLabel: e.target.value })}
                placeholder="Pin label"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              />
              <div className="flex items-center p-0.5 bg-slate-100 dark:bg-[#141728] border border-slate-200 dark:border-white/[0.08] rounded-lg shrink-0">
                {([30, 60] as const).map((fpsVal) => (
                  <button
                    key={fpsVal}
                    type="button"
                    onClick={() => onUpdateContext({ fps: fpsVal })}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                      context.fps === fpsVal
                        ? 'bg-white dark:bg-[#6e74f7] text-slate-900 dark:text-white shadow-sm font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {fpsVal}fps
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            onDragEnter={(e) => {
              e.preventDefault();
              setDragTarget('audio');
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (dragTarget !== 'audio') setDragTarget('audio');
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragTarget(null);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragTarget(null);
              const file = e.dataTransfer.files?.[0];
              if (file) onUploadAudio(file);
            }}
            className={`rounded-lg transition-colors ${
              dragTarget === 'audio'
                ? 'ring-2 ring-indigo-600 dark:ring-[#6e74f7] bg-indigo-50/40 dark:bg-[#6e74f7]/10 p-1 -m-1'
                : ''
            }`}
          >
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Beat-Synced Backing Track (or Drop Audio)
            </label>
            <div className="flex items-center gap-2">
              <select
                value={context.audioMode}
                onChange={(e) =>
                  onUpdateContext({
                    audioMode: e.target.value as PropertyContext['audioMode'],
                  })
                }
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              >
                <option value="synth_beat">Built-in Modern Beat (100 BPM)</option>
                <option value="custom_audio">
                  {context.customAudioName
                    ? `Custom: ${context.customAudioName}`
                    : 'Custom Audio Track'}
                </option>
                <option value="muted">Muted (Silent Visuals)</option>
              </select>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadAudio(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                title="Drop or browse custom MP3 / WAV track"
                className="p-1.5 text-slate-600 dark:text-slate-300 bg-white dark:bg-[#141728] border border-dashed border-slate-300 dark:border-white/[0.2] rounded-lg hover:border-indigo-500 dark:hover:border-[#6e74f7] transition-colors cursor-pointer shrink-0"
              >
                <Music className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
