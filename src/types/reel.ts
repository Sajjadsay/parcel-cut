export type AssetCategory = 'land_image' | 'video_clip' | 'map_screenshot';

export type OrientationType = 'vertical' | 'horizontal' | 'square';

export type FramingTreatment =
  | 'native_vertical_fill'
  | 'horizontal_pan_scan'
  | 'horizontal_blurred_frame'
  | 'map_width_fit_zoom';

export type TransitionType =
  | 'cross_dissolve'
  | 'whip_left'
  | 'whip_right'
  | 'smooth_zoom'
  | 'dip_to_black'
  | 'clean_cut';

export type MotionEffect =
  | 'ken_burns_push'
  | 'horizontal_pan_lr'
  | 'horizontal_pan_rl'
  | 'speed_ramp_walkthrough'
  | 'map_pin_zoom'
  | 'cta_end_card';

export type ReelAct =
  | 'hook_location'
  | 'walkthrough'
  | 'connectivity'
  | 'summary_cta';

export interface MediaAsset {
  id: string;
  name: string;
  category: AssetCategory;
  mediaType: 'image' | 'video';
  url: string;
  width: number;
  height: number;
  aspectRatioLabel: string;
  orientation: OrientationType;
  durationSec?: number;
  framingTreatment: FramingTreatment;
  pinX: number; // 0 to 1 normalized horizontal coordinate for map pin
  pinY: number; // 0 to 1 normalized vertical coordinate for map pin
  isSample?: boolean;
  isProceduralVideo?: boolean;
  exposureGain: number; // subtle consistency correction, default 1.0 (0.9 - 1.1)
  contrastGain: number; // subtle consistency correction, default 1.02 (0.95 - 1.08)
  captionOverride?: string;
}

export interface PropertyContext {
  propertyName: string;
  location: string;
  showTitleOverlay: boolean;
  plotSize: string;
  features: string;
  callToAction: string;
  pinLabel: string;
  targetDurationSec: number; // strictly clamped 40..50
  fps: 30 | 60;
  normalizeExposure: boolean;
  audioMode: 'synth_beat' | 'custom_audio' | 'muted';
  audioVolume: number; // 0..1
  customAudioUrl?: string;
  customAudioName?: string;
}

export interface TimelineShot {
  id: string;
  index: number;
  act: ReelAct;
  actLabel: string;
  assetId: string;
  assetName: string;
  category: AssetCategory;
  startTime: number;
  endTime: number;
  duration: number;
  framingTreatment: FramingTreatment;
  transitionIn: TransitionType;
  motionEffect: MotionEffect;
  caption: string;
  showCtaCard: boolean;
  panDirection: 'ltr' | 'rtl';
}

export interface SamplePreset {
  assets: MediaAsset[];
  context: PropertyContext;
}
