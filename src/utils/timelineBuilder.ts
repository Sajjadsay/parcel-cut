import {
  MediaAsset,
  MotionEffect,
  PropertyContext,
  ReelAct,
  TimelineShot,
  TransitionType,
} from '../types/reel';
import { formatCategoryLabel, formatFramingLabel } from './assetInspector';

const ACT_LABELS: Record<ReelAct, string> = {
  hook_location: '01 · Hook & Location Context',
  walkthrough: '02 · Full Property Walkthrough',
  connectivity: '03 · Surroundings & Connectivity',
  summary_cta: '04 · Summary & CTA',
};

function chooseMotionEffect(
  asset: MediaAsset,
  act: ReelAct,
  panDir: 'ltr' | 'rtl'
): MotionEffect {
  if (act === 'summary_cta') return 'cta_end_card';
  if (asset.framingTreatment === 'map_width_fit_zoom') return 'map_pin_zoom';
  if (asset.mediaType === 'video') return 'speed_ramp_walkthrough';
  if (asset.framingTreatment === 'horizontal_pan_scan') {
    return panDir === 'ltr' ? 'horizontal_pan_lr' : 'horizontal_pan_rl';
  }
  return 'ken_burns_push';
}

function chooseTransition(
  prevShotFraming: string | null,
  currAsset: MediaAsset,
  idx: number
): TransitionType {
  if (idx === 0) return 'clean_cut';
  if (
    prevShotFraming === 'horizontal_pan_scan' &&
    currAsset.framingTreatment === 'horizontal_pan_scan'
  ) {
    return idx % 2 === 0 ? 'whip_left' : 'whip_right';
  }
  if (
    prevShotFraming === 'map_width_fit_zoom' &&
    currAsset.framingTreatment !== 'map_width_fit_zoom'
  ) {
    return 'smooth_zoom';
  }
  if (currAsset.framingTreatment === 'horizontal_pan_scan') {
    return 'whip_left';
  }
  return 'cross_dissolve';
}

export function buildReelTimeline(
  assets: MediaAsset[],
  context: PropertyContext
): TimelineShot[] {
  if (assets.length === 0) return [];

  const targetTotal = Math.min(50, Math.max(40, context.targetDurationSec || 45));

  const maps = assets.filter((a) => a.category === 'map_screenshot');
  const videos = assets.filter((a) => a.category === 'video_clip');
  const images = assets.filter((a) => a.category === 'land_image');

  interface DraftShot {
    asset: MediaAsset;
    act: ReelAct;
    caption: string;
    weight: number;
    showCtaCard: boolean;
  }

  const drafts: DraftShot[] = [];
  const usedIds = new Set<string>();

  const pushDraft = (
    asset: MediaAsset,
    act: ReelAct,
    caption: string,
    weight: number,
    showCtaCard = false
  ) => {
    usedIds.add(asset.id);
    drafts.push({ asset, act, caption, weight, showCtaCard });
  };

  // Act 1 (00:00 - 00:08): Hook & Location Context
  // Open with primary map screenshot + primary establishing land image
  if (maps.length > 0) {
    pushDraft(
      maps[0],
      'hook_location',
      context.location || 'Prime Land Location',
      1.15
    );
  }
  if (images.length > 0) {
    pushDraft(
      images[0],
      'hook_location',
      context.plotSize || 'Corner Land Parcel',
      1.05
    );
  } else if (videos.length > 0 && drafts.length === 0) {
    pushDraft(videos[0], 'hook_location', context.location || 'Site Overview', 1.1);
  }

  // Act 2 (00:08 - 00:22): Full Property Walkthrough
  // Include all video clips (with speed ramps) + middle land images
  for (const vid of videos) {
    if (!usedIds.has(vid.id)) {
      pushDraft(
        vid,
        'walkthrough',
        'Full Site Walkthrough · Natural Terrain',
        1.35
      );
    }
  }

  const remainingImages = images.filter((img) => !usedIds.has(img.id));
  const walkthroughImgCount = Math.ceil(remainingImages.length / 2);
  for (let i = 0; i < walkthroughImgCount; i++) {
    const img = remainingImages[i];
    pushDraft(
      img,
      'walkthrough',
      img.captionOverride || 'Clear Boundaries & Flat Frontage',
      1.0
    );
  }

  // Act 3 (00:22 - 00:36): Surroundings & Connectivity
  // Include remaining map views + remaining land/road access photos
  const remainingMaps = maps.filter((m) => !usedIds.has(m.id));
  for (const m of remainingMaps) {
    pushDraft(
      m,
      'connectivity',
      `Parcel Pin · ${context.pinLabel || 'Direct Road Access'}`,
      1.2
    );
  }

  for (let i = walkthroughImgCount; i < remainingImages.length; i++) {
    const img = remainingImages[i];
    pushDraft(
      img,
      'connectivity',
      img.captionOverride || 'Paved Road Access & Nearby Utilities',
      1.05
    );
  }

  // Catch any asset not yet scheduled (safety net ensuring 100% inclusion)
  for (const asset of assets) {
    if (!usedIds.has(asset.id)) {
      pushDraft(
        asset,
        'connectivity',
        asset.captionOverride || 'Site Context & Surroundings',
        1.0
      );
    }
  }

  // Act 4 (00:36 - 00:45): Summary & CTA
  // Prefer a clean hero land image for the closing CTA end-card
  const heroForEndCard =
    images[0] || videos[0] || maps[0] || assets[0];

  if (drafts.length >= 2) {
    // Dedicated closing CTA reprise shot using the cleanest ground view
    drafts.push({
      asset: heroForEndCard,
      act: 'summary_cta',
      caption: context.callToAction || 'Schedule a Site Visit',
      weight: 1.55,
      showCtaCard: true,
    });
  } else if (drafts.length === 1) {
    // Even with a single asset, ensure a dedicated closing CTA beat
    drafts.push({
      asset: heroForEndCard,
      act: 'summary_cta',
      caption: context.callToAction || 'Schedule a Site Visit',
      weight: 1.5,
      showCtaCard: true,
    });
  }

  // Allocate exact durations summing cleanly to targetTotal (40–50s)
  const totalWeight = drafts.reduce((acc, d) => acc + d.weight, 0);
  let cursor = 0;
  const shots: TimelineShot[] = drafts.map((draft, idx) => {
    const isLast = idx === drafts.length - 1;
    const rawDuration = (draft.weight / totalWeight) * targetTotal;
    const duration = isLast
      ? Number((targetTotal - cursor).toFixed(2))
      : Number(rawDuration.toFixed(1));

    const startTime = Number(cursor.toFixed(2));
    const endTime = Number((cursor + duration).toFixed(2));
    cursor = endTime;

    const prevFraming = idx > 0 ? drafts[idx - 1].asset.framingTreatment : null;
    const panDirection: 'ltr' | 'rtl' = idx % 2 === 0 ? 'ltr' : 'rtl';
    const transitionIn = chooseTransition(prevFraming, draft.asset, idx);
    const motionEffect = chooseMotionEffect(draft.asset, draft.act, panDirection);

    return {
      id: `shot_${idx + 1}_${draft.asset.id}`,
      index: idx + 1,
      act: draft.act,
      actLabel: ACT_LABELS[draft.act],
      assetId: draft.asset.id,
      assetName: draft.asset.name,
      category: draft.asset.category,
      startTime,
      endTime,
      duration,
      framingTreatment: draft.asset.framingTreatment,
      transitionIn,
      motionEffect,
      caption: draft.asset.captionOverride || draft.caption,
      showCtaCard: draft.showCtaCard,
      panDirection,
    };
  });

  return shots;
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatTransitionLabel(t: TransitionType): string {
  switch (t) {
    case 'cross_dissolve':
      return 'Crossfade';
    case 'whip_left':
      return 'Slide Left';
    case 'whip_right':
      return 'Slide Right';
    case 'smooth_zoom':
      return 'Zoom';
    case 'dip_to_black':
      return 'Dip to Black';
    case 'clean_cut':
      return 'Hard Cut';
  }
}

export function formatMotionLabel(m: MotionEffect): string {
  switch (m) {
    case 'ken_burns_push':
      return 'Ken Burns Slow Push-In';
    case 'horizontal_pan_lr':
      return 'Smooth Pan (Left → Right)';
    case 'horizontal_pan_rl':
      return 'Smooth Pan (Right → Left)';
    case 'speed_ramp_walkthrough':
      return 'Speed Ramp (1.35× → 0.85× → 1.15×)';
    case 'map_pin_zoom':
      return 'Map Zoom-In + Pin Drop';
    case 'cta_end_card':
      return 'Slow Hold + Measured CTA Card';
  }
}

export function generateProductionSheetMarkdown(
  assets: MediaAsset[],
  timeline: TimelineShot[],
  context: PropertyContext
): string {
  const totalDur = timeline.length > 0 ? timeline[timeline.length - 1].endTime : 0;
  const includedIds = new Set(timeline.map((s) => s.assetId));
  const missingCount = assets.filter((a) => !includedIds.has(a.id)).length;

  const lines: string[] = [
    '# ParcelCut Real Estate Reel Production Sheet',
    '',
    '## Property Context',
    `- **Property Name**: ${context.propertyName || 'N/A'}`,
    `- **Location / Area**: ${context.location}`,
    `- **0–5s Title Overlay**: ${context.showTitleOverlay ? 'Enabled' : 'Disabled'}`,
    `- **Plot Size & Features**: ${context.plotSize} · ${context.features}`,
    `- **Call to Action**: ${context.callToAction}`,
    `- **Output Spec**: 1080×1920 (9:16 Vertical) · ${context.fps} fps · ${totalDur.toFixed(1)}s`,
    `- **Asset Coverage**: ${assets.length - missingCount}/${assets.length} source files included`,
    '',
    '## 1. Source Asset Inspection Log',
    '| # | File Name | Category | Orientation | Resolution / Ratio | Framing Treatment |',
    '|---|-----------|----------|-------------|--------------------|-------------------|',
    ...assets.map(
      (a, i) =>
        `| ${i + 1} | ${a.name} | ${formatCategoryLabel(a.category)} | ${a.orientation} | ${a.width}×${a.height} (${a.aspectRatioLabel})${a.durationSec ? ` · ${a.durationSec}s` : ''} | ${formatFramingLabel(a.framingTreatment)} |`
    ),
    '',
    '## 2. Shot-by-Shot Timeline',
    '| Shot | Timecode | Act | Source File | Framing | Transition | Motion / Effect |',
    '|------|----------|-----|-------------|---------|------------|-----------------|',
    ...timeline.map(
      (s) =>
        `| ${s.index} | ${formatTimecode(s.startTime)}–${formatTimecode(s.endTime)} (${s.duration.toFixed(1)}s) | ${s.actLabel} | ${s.assetName} | ${formatFramingLabel(s.framingTreatment)} | ${formatTransitionLabel(s.transitionIn)} | ${formatMotionLabel(s.motionEffect)} |`
    ),
  ];

  return lines.join('\n');
}
