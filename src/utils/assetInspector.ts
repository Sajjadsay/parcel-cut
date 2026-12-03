import {
  AssetCategory,
  FramingTreatment,
  MediaAsset,
  OrientationType,
} from '../types/reel';

export function detectOrientation(width: number, height: number): OrientationType {
  if (!width || !height) return 'horizontal';
  const ratio = width / height;
  if (ratio < 0.9) return 'vertical';
  if (ratio > 1.1) return 'horizontal';
  return 'square';
}

export function detectAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return '16:9';
  const ratio = width / height;
  const known: Array<{ label: string; value: number }> = [
    { label: '9:16', value: 9 / 16 },
    { label: '4:5', value: 4 / 5 },
    { label: '2:3', value: 2 / 3 },
    { label: '1:1', value: 1 },
    { label: '4:3', value: 4 / 3 },
    { label: '3:2', value: 3 / 2 },
    { label: '16:10', value: 16 / 10 },
    { label: '16:9', value: 16 / 9 },
    { label: '21:9', value: 21 / 9 },
  ];

  let closest = known[0];
  let minDiff = Math.abs(ratio - closest.value);
  for (const item of known) {
    const diff = Math.abs(ratio - item.value);
    if (diff < minDiff) {
      minDiff = diff;
      closest = item;
    }
  }

  if (minDiff < 0.08) {
    return closest.label;
  }
  return `${ratio.toFixed(2)}:1`;
}

export function recommendFraming(
  category: AssetCategory,
  orientation: OrientationType,
  width: number,
  height: number,
  indexInBucket: number
): FramingTreatment {
  if (category === 'map_screenshot') {
    return 'map_width_fit_zoom';
  }
  if (orientation === 'vertical') {
    return 'native_vertical_fill';
  }
  const ratio = width && height ? width / height : 1.77;
  // Wide 16:9 landscapes default to Option A (Pan/Scan) for establishing breadth,
  // while secondary 4:3/square shots or alternating clips default to Option B (Blurred Frame)
  // so boundaries and road edges remain 100% uncropped.
  if (category === 'video_clip') {
    return indexInBucket % 2 === 0 ? 'horizontal_pan_scan' : 'horizontal_blurred_frame';
  }
  if (ratio >= 1.55 && indexInBucket % 2 === 0) {
    return 'horizontal_pan_scan';
  }
  return 'horizontal_blurred_frame';
}

export function formatFramingLabel(treatment: FramingTreatment): string {
  switch (treatment) {
    case 'native_vertical_fill':
      return '9:16 Full-Frame + Subtle Push-In';
    case 'horizontal_pan_scan':
      return 'Option A · Horizontal Pan / Scan';
    case 'horizontal_blurred_frame':
      return 'Option B · Uncropped + Blurred Backdrop';
    case 'map_width_fit_zoom':
      return 'Map Width-Fit + Blurred Fill & Pin Zoom';
  }
}

export function formatCategoryLabel(category: AssetCategory): string {
  switch (category) {
    case 'land_image':
      return 'Land Image';
    case 'video_clip':
      return 'Video Clip';
    case 'map_screenshot':
      return 'Map Screenshot';
  }
}

function loadImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Unable to read image dimensions.'));
    img.src = url;
  });
}

function loadVideoMetadata(
  url: string
): Promise<{ width: number; height: number; durationSec: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      resolve({
        width: video.videoWidth || 1920,
        height: video.videoHeight || 1080,
        durationSec: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 6.0,
      });
    };
    video.onerror = () => reject(new Error('Unable to read video metadata.'));
    video.src = url;
  });
}

export async function inspectUploadedFile(
  file: File,
  category: AssetCategory,
  indexInBucket: number
): Promise<MediaAsset> {
  const url = URL.createObjectURL(file);
  const isVideo =
    file.type.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v|avi)$/i.test(file.name);

  if (isVideo) {
    const meta = await loadVideoMetadata(url);
    const orientation = detectOrientation(meta.width, meta.height);
    const aspectRatioLabel = detectAspectRatioLabel(meta.width, meta.height);
    const effectiveCategory: AssetCategory =
      category === 'map_screenshot' ? 'map_screenshot' : 'video_clip';
    return {
      id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      category: effectiveCategory,
      mediaType: 'video',
      url,
      width: meta.width,
      height: meta.height,
      aspectRatioLabel,
      orientation,
      durationSec: Number(meta.durationSec.toFixed(1)),
      framingTreatment: recommendFraming(
        effectiveCategory,
        orientation,
        meta.width,
        meta.height,
        indexInBucket
      ),
      pinX: 0.48,
      pinY: 0.52,
      exposureGain: 1.0,
      contrastGain: 1.02,
    };
  }

  const dims = await loadImageDimensions(url);
  const orientation = detectOrientation(dims.width, dims.height);
  const aspectRatioLabel = detectAspectRatioLabel(dims.width, dims.height);
  return {
    id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    category,
    mediaType: 'image',
    url,
    width: dims.width,
    height: dims.height,
    aspectRatioLabel,
    orientation,
    framingTreatment: recommendFraming(
      category,
      orientation,
      dims.width,
      dims.height,
      indexInBucket
    ),
    pinX: 0.48,
    pinY: 0.5,
    exposureGain: 1.0,
    contrastGain: 1.02,
  };
}

export async function inspectExistingImageAsset(
  partial: Omit<
    MediaAsset,
    'width' | 'height' | 'aspectRatioLabel' | 'orientation'
  >
): Promise<MediaAsset> {
  try {
    const dims = await loadImageDimensions(partial.url);
    const orientation = detectOrientation(dims.width, dims.height);
    const aspectRatioLabel = detectAspectRatioLabel(dims.width, dims.height);
    return {
      ...partial,
      width: dims.width,
      height: dims.height,
      aspectRatioLabel,
      orientation,
    };
  } catch {
    return {
      ...partial,
      width: 1280,
      height: 720,
      aspectRatioLabel: '16:9',
      orientation: 'horizontal',
    };
  }
}
