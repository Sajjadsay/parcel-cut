import { MediaAsset, PropertyContext, TimelineShot } from '../types/reel';

export type MediaSourceMap = Map<string, HTMLImageElement | HTMLVideoElement>;

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function getSourceDimensions(
  el: HTMLImageElement | HTMLVideoElement
): { w: number; h: number } {
  if (el instanceof HTMLVideoElement) {
    return { w: el.videoWidth || 1920, h: el.videoHeight || 1080 };
  }
  return { w: el.naturalWidth || 1920, h: el.naturalHeight || 1080 };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawBlurredBackdrop(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number,
  brightness = 0.44
): void {
  ctx.save();
  const coverScale = Math.max(canvasW / srcW, canvasH / srcH) * 1.12;
  const dw = srcW * coverScale;
  const dh = srcH * coverScale;
  const dx = (canvasW - dw) / 2;
  const dy = (canvasH - dh) / 2;

  ctx.filter = `blur(40px) brightness(${brightness}) saturate(0.9)`;
  ctx.drawImage(source, dx, dy, dw, dh);
  ctx.restore();
}

function drawShotVisual(
  ctx: CanvasRenderingContext2D,
  shot: TimelineShot,
  asset: MediaAsset,
  source: HTMLImageElement | HTMLVideoElement,
  localProgress: number,
  canvasW: number,
  canvasH: number,
  context: PropertyContext
): void {
  const { w: srcW, h: srcH } = getSourceDimensions(source);
  const eased = easeInOutSine(clamp01(localProgress));

  const exposureFilter = context.normalizeExposure
    ? `brightness(${asset.exposureGain.toFixed(2)}) contrast(${asset.contrastGain.toFixed(2)})`
    : 'none';

  // Procedural walkthrough gentle motion factor if sample clip is image-backed
  const walkthroughZoomBoost = asset.isProceduralVideo
    ? 1.04 + 0.08 * Math.sin(localProgress * Math.PI)
    : 1.0;

  if (shot.framingTreatment === 'native_vertical_fill') {
    ctx.save();
    ctx.filter = exposureFilter;
    const zoom = (1.0 + eased * 0.065) * walkthroughZoomBoost;
    const coverScale = Math.max(canvasW / srcW, canvasH / srcH) * zoom;
    const dw = srcW * coverScale;
    const dh = srcH * coverScale;
    const dx = (canvasW - dw) / 2;
    const dy = (canvasH - dh) / 2;
    ctx.drawImage(source, dx, dy, dw, dh);
    ctx.restore();
    return;
  }

  if (shot.framingTreatment === 'horizontal_pan_scan') {
    ctx.save();
    ctx.filter = exposureFilter;
    // Scale height to fill 100% of vertical frame (zero black bars)
    const minWidthScale = (canvasW * 1.18) / srcW;
    const heightFillScale = (canvasH / srcH) * walkthroughZoomBoost;
    const scale = Math.max(heightFillScale, minWidthScale);

    const dw = srcW * scale;
    const dh = srcH * scale;
    const maxPanX = Math.max(0, dw - canvasW);
    const panFraction = shot.panDirection === 'ltr' ? eased : 1 - eased;
    const dx = -maxPanX * panFraction;
    const dy = (canvasH - dh) / 2 + (asset.isProceduralVideo ? Math.sin(localProgress * Math.PI * 3) * 8 : 0);

    ctx.drawImage(source, dx, dy, dw, dh);
    ctx.restore();
    return;
  }

  if (shot.framingTreatment === 'horizontal_blurred_frame') {
    // Option B: Centered uncropped horizontal clip inside darkened blurred duplicate background
    drawBlurredBackdrop(ctx, source, srcW, srcH, canvasW, canvasH, 0.42);

    const frameMaxW = canvasW * 0.94;
    const frameScale = frameMaxW / srcW;
    const fw = srcW * frameScale;
    const fh = srcH * frameScale;
    const fx = (canvasW - fw) / 2;
    const fy = (canvasH - fh) / 2 - canvasH * 0.02;
    const cornerRadius = Math.round(canvasW * 0.018);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = Math.round(canvasW * 0.04);
    ctx.shadowOffsetY = Math.round(canvasW * 0.015);
    roundRectPath(ctx, fx, fy, fw, fh, cornerRadius);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, fx, fy, fw, fh, cornerRadius);
    ctx.clip();
    ctx.filter = exposureFilter;
    const microZoom = (1.0 + eased * 0.04) * walkthroughZoomBoost;
    const innerW = fw * microZoom;
    const innerH = fh * microZoom;
    const innerX = fx + (fw - innerW) / 2;
    const innerY = fy + (fh - innerH) / 2;
    ctx.drawImage(source, innerX, innerY, innerW, innerH);
    ctx.restore();

    // Subtle crisp hairline frame border
    ctx.save();
    roundRectPath(ctx, fx, fy, fw, fh, cornerRadius);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = Math.max(1.5, canvasW * 0.0022);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Map Screenshot: Fit full map width inside 9:16 with blurred map fill + smooth zoom toward plot pin
  drawBlurredBackdrop(ctx, source, srcW, srcH, canvasW, canvasH, 0.38);

  const mapW = canvasW * 0.94;
  const mapH = (srcH / srcW) * mapW;
  const mapX = (canvasW - mapW) / 2;
  const mapY = (canvasH - mapH) / 2 - canvasH * 0.025;
  const mapRadius = Math.round(canvasW * 0.02);

  // Drop shadow behind map container
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = Math.round(canvasW * 0.045);
  ctx.shadowOffsetY = Math.round(canvasW * 0.015);
  roundRectPath(ctx, mapX, mapY, mapW, mapH, mapRadius);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.restore();

  // Zoom into map toward pinX / pinY while keeping map container clean
  const zoomFactor = 1.0 + easeInOutSine(clamp01(localProgress * 1.15)) * 0.42;
  const pinAnchorX = asset.pinX;
  const pinAnchorY = asset.pinY;

  ctx.save();
  roundRectPath(ctx, mapX, mapY, mapW, mapH, mapRadius);
  ctx.clip();
  ctx.filter = exposureFilter;

  const zoomedW = mapW * zoomFactor;
  const zoomedH = mapH * zoomFactor;
  // Offset so pin moves gently toward center of the map card as it zooms
  const targetPinScreenX = mapX + mapW * (pinAnchorX + (0.5 - pinAnchorX) * 0.35 * eased);
  const targetPinScreenY = mapY + mapH * (pinAnchorY + (0.5 - pinAnchorY) * 0.35 * eased);

  let drawX = targetPinScreenX - zoomedW * pinAnchorX;
  let drawY = targetPinScreenY - zoomedH * pinAnchorY;

  // Clamp so map edges never pull inside the container leaving gaps
  drawX = Math.min(mapX, Math.max(mapX + mapW - zoomedW, drawX));
  drawY = Math.min(mapY, Math.max(mapY + mapH - zoomedH, drawY));

  ctx.drawImage(source, drawX, drawY, zoomedW, zoomedH);

  // Pin drop animation inside map frame
  const pinFinalX = drawX + zoomedW * pinAnchorX;
  const pinFinalY = drawY + zoomedH * pinAnchorY;
  const pinDropT = easeOutQuart(clamp01((localProgress - 0.12) / 0.32));
  const pinLift = (1 - pinDropT) * canvasH * 0.045;

  if (localProgress > 0.08) {
    // Concentric subtle radar pulse around parcel
    const pulseT = ((localProgress - 0.12) * 1.8) % 1;
    if (localProgress > 0.25) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        pinFinalX,
        pinFinalY,
        canvasW * (0.02 + pulseT * 0.065),
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = `rgba(16, 185, 129, ${(1 - pulseT) * 0.85})`;
      ctx.lineWidth = Math.max(2, canvasW * 0.004);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp architectural map pin
    const py = pinFinalY - pinLift;
    const pinR = canvasW * 0.022;
    ctx.save();
    ctx.globalAlpha = clamp01((localProgress - 0.08) / 0.15);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 12;

    // Pin stem / teardrop
    ctx.beginPath();
    ctx.arc(pinFinalX, py - pinR * 1.1, pinR, Math.PI * 0.85, Math.PI * 2.15, false);
    ctx.lineTo(pinFinalX, py);
    ctx.closePath();
    ctx.fillStyle = '#0f766e';
    ctx.fill();
    ctx.lineWidth = Math.max(2, canvasW * 0.003);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Inner dot
    ctx.beginPath();
    ctx.arc(pinFinalX, py - pinR * 1.1, pinR * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Clean pin label above pin
    if (context.pinLabel) {
      const fontSize = Math.round(canvasW * 0.025);
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      const labelText = context.pinLabel;
      const tw = ctx.measureText(labelText).width;
      const padX = canvasW * 0.022;
      const padY = canvasW * 0.011;
      const boxW = tw + padX * 2;
      const boxH = fontSize + padY * 2;
      const boxX = Math.min(
        mapX + mapW - boxW - 12,
        Math.max(mapX + 12, pinFinalX - boxW / 2)
      );
      const boxY = Math.max(mapY + 12, py - pinR * 2.5 - boxH);

      roundRectPath(ctx, boxX, boxY, boxW, boxH, canvasW * 0.012);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, boxX + padX, boxY + boxH / 2 + 1);
    }
    ctx.restore();
  }

  ctx.restore();

  // Map outer border
  ctx.save();
  roundRectPath(ctx, mapX, mapY, mapW, mapH, mapRadius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = Math.max(1.5, canvasW * 0.0022);
  ctx.stroke();
  ctx.restore();
}

function drawOpeningTitleOverlay(
  ctx: CanvasRenderingContext2D,
  globalTime: number,
  canvasW: number,
  canvasH: number,
  context: PropertyContext
): void {
  const name = context.propertyName.trim();
  const loc = context.location.trim();
  if (!context.showTitleOverlay || (!name && !loc) || globalTime >= 5.0) return;

  const safeSide = Math.round(canvasW * 0.068);
  const maxTextW = canvasW - safeSide * 2;

  // Timeline curve within 0.0s -> 5.0s
  // Enter: 0.20s -> 0.85s, Hold: 0.85s -> 4.30s, Exit: 4.30s -> 5.00s
  const enterT = easeOutQuart(clamp01((globalTime - 0.2) / 0.65));
  const subEnterT = easeOutQuart(clamp01((globalTime - 0.34) / 0.65));
  const exitT = clamp01((5.0 - globalTime) / 0.7);
  const exitEase = easeInOutSine(exitT);

  const masterAlpha = Math.min(enterT, exitEase);
  if (masterAlpha <= 0.01) return;

  const enterDrift = (1 - enterT) * canvasH * 0.022;
  const subDrift = (1 - subEnterT) * canvasH * 0.018;
  const exitDrift = (1 - exitEase) * -canvasH * 0.012;

  const nameSize = Math.round(canvasW * 0.062);
  const locSize = Math.round(canvasW * 0.032);
  const barW = Math.round(canvasW * 0.14 * enterT);
  const barH = Math.max(3, Math.round(canvasW * 0.0055));

  ctx.save();
  ctx.font = `700 ${nameSize}px "Outfit", sans-serif`;
  const nameLines = name ? wrapTextLines(ctx, name, maxTextW).slice(0, 2) : [];

  ctx.font = `500 ${locSize}px "Plus Jakarta Sans", sans-serif`;
  const locLines = loc ? wrapTextLines(ctx, loc, maxTextW).slice(0, 2) : [];

  const lineGap = Math.round(canvasH * 0.012);
  const nameBlockH = nameLines.length * (nameSize * 1.15);
  const locBlockH = locLines.length * (locSize * 1.35);
  const totalBlockH =
    barH + lineGap + nameBlockH + (locLines.length > 0 ? lineGap * 0.75 + locBlockH : 0);

  const anchorBottom = canvasH - Math.round(canvasH * 0.115);
  const blockTop = anchorBottom - totalBlockH;

  // Accent architectural rule
  ctx.globalAlpha = masterAlpha;
  ctx.fillStyle = '#14b8a6';
  roundRectPath(
    ctx,
    safeSide,
    blockTop + enterDrift + exitDrift,
    Math.max(0, barW),
    barH,
    barH / 2
  );
  ctx.fill();

  // Property Name headline
  let cursorY = blockTop + barH + lineGap;
  if (nameLines.length > 0) {
    ctx.save();
    ctx.globalAlpha = masterAlpha;
    ctx.font = `700 ${nameSize}px "Outfit", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(15, 23, 42, 0.55)';
    ctx.shadowBlur = Math.round(canvasW * 0.018);
    ctx.shadowOffsetY = 2;

    for (const line of nameLines) {
      ctx.fillText(line, safeSide, cursorY + enterDrift + exitDrift);
      cursorY += nameSize * 1.15;
    }
    ctx.restore();
  }

  // Location subtitle (staggered entrance)
  if (locLines.length > 0) {
    cursorY += lineGap * 0.55;
    const subAlpha = Math.min(subEnterT, exitEase);
    ctx.save();
    ctx.globalAlpha = subAlpha;
    ctx.font = `500 ${locSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.96)';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(15, 23, 42, 0.5)';
    ctx.shadowBlur = Math.round(canvasW * 0.014);
    ctx.shadowOffsetY = 1;

    for (const line of locLines) {
      ctx.fillText(line, safeSide, cursorY + subDrift + exitDrift);
      cursorY += locSize * 1.35;
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawOverlaysAndCta(
  ctx: CanvasRenderingContext2D,
  shot: TimelineShot,
  localProgress: number,
  globalTime: number,
  canvasW: number,
  canvasH: number,
  context: PropertyContext
): void {
  const safeSide = Math.round(canvasW * 0.065);
  const safeTop = Math.round(canvasH * 0.075);
  const titleOverlayActive =
    context.showTitleOverlay &&
    globalTime < 5.0 &&
    Boolean(context.propertyName.trim() || context.location.trim());

  // Subtle top-left act tag (clean unboxed typographic kicker over gentle top scrim)
  const topGrad = ctx.createLinearGradient(0, 0, 0, canvasH * 0.16);
  topGrad.addColorStop(0, 'rgba(15, 23, 42, 0.58)');
  topGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, canvasW, canvasH * 0.16);

  ctx.save();
  const topFont = Math.round(canvasW * 0.024);
  ctx.font = `600 ${topFont}px "JetBrains Mono", monospace`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.textBaseline = 'top';
  ctx.fillText(shot.actLabel.toUpperCase(), safeSide, safeTop);

  // Top-right subtle location/property marker
  ctx.font = `500 ${Math.round(canvasW * 0.024)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  const topTagSource = context.propertyName.trim() || context.location;
  const shortLoc =
    topTagSource.length > 26
      ? topTagSource.slice(0, 25) + '…'
      : topTagSource;
  ctx.fillText(shortLoc, canvasW - safeSide, safeTop);
  ctx.restore();

  // Bottom measured scrim for readable opening title / captions / CTA card
  const scrimStart = shot.showCtaCard
    ? canvasH * 0.48
    : titleOverlayActive
    ? canvasH * 0.62
    : canvasH * 0.72;
  const botGrad = ctx.createLinearGradient(0, scrimStart, 0, canvasH);
  botGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  botGrad.addColorStop(
    0.45,
    shot.showCtaCard
      ? 'rgba(15, 23, 42, 0.65)'
      : titleOverlayActive
      ? 'rgba(15, 23, 42, 0.55)'
      : 'rgba(15, 23, 42, 0.48)'
  );
  botGrad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, scrimStart, canvasW, canvasH - scrimStart);

  if (shot.showCtaCard) {
    // Crisp final Summary & CTA Card
    const cardReveal = easeOutQuart(clamp01(localProgress / 0.25));
    const slideY = (1 - cardReveal) * canvasH * 0.03;
    const cardX = safeSide;
    const cardW = canvasW - safeSide * 2;
    const cardBottom = canvasH - Math.round(canvasH * 0.085);

    ctx.save();
    ctx.globalAlpha = cardReveal;
    ctx.translate(0, slideY);

    // Measure wrapped features lines
    const titleSize = Math.round(canvasW * 0.052);
    const bodySize = Math.round(canvasW * 0.031);
    const ctaSize = Math.round(canvasW * 0.033);

    const cardHeadline = context.propertyName.trim() || context.location;
    const cardSubline = context.propertyName.trim()
      ? `${context.location} · ${context.plotSize} · ${context.features}`
      : `${context.plotSize} · ${context.features}`;

    ctx.font = `500 ${bodySize}px "Plus Jakarta Sans", sans-serif`;
    const featureLines = wrapTextLines(
      ctx,
      cardSubline,
      cardW - canvasW * 0.08
    ).slice(0, 3);

    const cardPad = Math.round(canvasW * 0.045);
    const ctaBoxH = Math.round(ctaSize * 2.15);
    const cardH =
      cardPad * 2 +
      titleSize * 1.25 +
      featureLines.length * (bodySize * 1.4) +
      ctaBoxH +
      canvasH * 0.032;
    const cardY = cardBottom - cardH;

    // Glass dark slate container
    roundRectPath(ctx, cardX, cardY, cardW, cardH, Math.round(canvasW * 0.024));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = Math.max(1.5, canvasW * 0.002);
    ctx.stroke();

    // Property / Location Headline
    let textY = cardY + cardPad;
    ctx.font = `700 ${titleSize}px "Outfit", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    const locLines = wrapTextLines(ctx, cardHeadline, cardW - cardPad * 2).slice(0, 2);
    for (const line of locLines) {
      ctx.fillText(line, cardX + cardPad, textY);
      textY += titleSize * 1.15;
    }

    textY += canvasH * 0.01;

    // Plot Size & Features
    ctx.font = `500 ${bodySize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    for (const line of featureLines) {
      ctx.fillText(line, cardX + cardPad, textY);
      textY += bodySize * 1.4;
    }

    // Call to Action bar
    const ctaY = cardY + cardH - cardPad - ctaBoxH;
    roundRectPath(
      ctx,
      cardX + cardPad,
      ctaY,
      cardW - cardPad * 2,
      ctaBoxH,
      Math.round(canvasW * 0.014)
    );
    ctx.fillStyle = '#0f766e';
    ctx.fill();

    ctx.font = `600 ${ctaSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ctaText =
      context.callToAction.length > 38
        ? context.callToAction.slice(0, 37) + '…'
        : context.callToAction;
    ctx.fillText(ctaText, cardX + cardW / 2, ctaY + ctaBoxH / 2 + 1);

    ctx.restore();
  } else if (titleOverlayActive) {
    drawOpeningTitleOverlay(ctx, globalTime, canvasW, canvasH, context);
  } else {
    // Clean lower-third shot caption (fades in cleanly after 5.0s if opening title ran)
    const afterTitleFade = context.showTitleOverlay
      ? clamp01((globalTime - 5.05) / 0.35)
      : 1;
    const fadeIn = clamp01(localProgress / 0.14);
    const fadeOut = clamp01((1 - localProgress) / 0.12);
    const alpha = Math.min(fadeIn, fadeOut, afterTitleFade);
    const captionY = canvasH - Math.round(canvasH * 0.11);

    ctx.save();
    ctx.globalAlpha = alpha;
    const capSize = Math.round(canvasW * 0.038);
    ctx.font = `600 ${capSize}px "Outfit", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'bottom';
    const capLines = wrapTextLines(ctx, shot.caption, canvasW - safeSide * 2).slice(0, 2);
    capLines.forEach((line, idx) => {
      const yOffset = (capLines.length - 1 - idx) * (capSize * 1.25);
      ctx.fillText(line, safeSide, captionY - yOffset);
    });
    ctx.restore();
  }
}

export function renderReelFrame(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  currentTime: number,
  timeline: TimelineShot[],
  assetMap: Map<string, MediaAsset>,
  sourceMap: MediaSourceMap,
  context: PropertyContext
): void {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (timeline.length === 0) return;

  const totalDur = timeline[timeline.length - 1].endTime;
  const t = Math.min(Math.max(0, currentTime), Math.max(0.01, totalDur - 0.001));

  let activeIdx = timeline.findIndex((s) => t >= s.startTime && t < s.endTime);
  if (activeIdx === -1) activeIdx = timeline.length - 1;

  const activeShot = timeline[activeIdx];
  const activeAsset = assetMap.get(activeShot.assetId);
  const activeSource = activeAsset ? sourceMap.get(activeAsset.id) : undefined;

  if (!activeAsset || !activeSource) return;

  const localTime = Math.max(0, t - activeShot.startTime);
  const localProgress = clamp01(localTime / Math.max(0.1, activeShot.duration));

  const transDur =
    activeShot.transitionIn === 'clean_cut'
      ? 0
      : activeShot.transitionIn === 'dip_to_black'
      ? 0.56
      : activeShot.transitionIn === 'cross_dissolve' ||
        activeShot.transitionIn === 'smooth_zoom'
      ? 0.48
      : 0.42;
  const prevShot = activeIdx > 0 ? timeline[activeIdx - 1] : null;
  const prevAsset = prevShot ? assetMap.get(prevShot.assetId) : undefined;
  const prevSource = prevAsset ? sourceMap.get(prevAsset.id) : undefined;

  const inTransition =
    prevShot && prevAsset && prevSource && localTime < transDur;

  if (inTransition && prevShot && prevAsset && prevSource) {
    const rawRatio = clamp01(localTime / transDur);
    const transProgress = easeOutQuart(rawRatio);

    if (
      activeShot.transitionIn === 'whip_left' ||
      activeShot.transitionIn === 'whip_right'
    ) {
      const dir = activeShot.transitionIn === 'whip_left' ? -1 : 1;

      ctx.save();
      ctx.translate(dir * transProgress * canvasW, 0);
      drawShotVisual(ctx, prevShot, prevAsset, prevSource, 1, canvasW, canvasH, context);
      ctx.restore();

      ctx.save();
      ctx.translate(-dir * (1 - transProgress) * canvasW, 0);
      drawShotVisual(
        ctx,
        activeShot,
        activeAsset,
        activeSource,
        localProgress,
        canvasW,
        canvasH,
        context
      );
      ctx.restore();
    } else if (activeShot.transitionIn === 'smooth_zoom') {
      const zoomEase = easeInOutSine(rawRatio);
      ctx.save();
      const outScale = 1 + zoomEase * 0.16;
      ctx.translate(canvasW / 2, canvasH / 2);
      ctx.scale(outScale, outScale);
      ctx.translate(-canvasW / 2, -canvasH / 2);
      drawShotVisual(ctx, prevShot, prevAsset, prevSource, 1, canvasW, canvasH, context);
      ctx.restore();

      ctx.save();
      const inScale = 0.92 + zoomEase * 0.08;
      ctx.globalAlpha = zoomEase;
      ctx.translate(canvasW / 2, canvasH / 2);
      ctx.scale(inScale, inScale);
      ctx.translate(-canvasW / 2, -canvasH / 2);
      drawShotVisual(
        ctx,
        activeShot,
        activeAsset,
        activeSource,
        localProgress,
        canvasW,
        canvasH,
        context
      );
      ctx.restore();
    } else if (activeShot.transitionIn === 'dip_to_black') {
      const dipEase = easeInOutSine(rawRatio);
      if (dipEase < 0.5) {
        const blackAlpha = clamp01(dipEase * 2);
        drawShotVisual(ctx, prevShot, prevAsset, prevSource, 1, canvasW, canvasH, context);
        ctx.save();
        ctx.fillStyle = `rgba(10, 14, 24, ${blackAlpha})`;
        ctx.fillRect(0, 0, canvasW, canvasH);
        ctx.restore();
      } else {
        const blackAlpha = clamp01(1 - (dipEase - 0.5) * 2);
        drawShotVisual(
          ctx,
          activeShot,
          activeAsset,
          activeSource,
          localProgress,
          canvasW,
          canvasH,
          context
        );
        ctx.save();
        ctx.fillStyle = `rgba(10, 14, 24, ${blackAlpha})`;
        ctx.fillRect(0, 0, canvasW, canvasH);
        ctx.restore();
      }
    } else {
      // Crossfade
      const fadeEase = easeInOutSine(rawRatio);
      drawShotVisual(ctx, prevShot, prevAsset, prevSource, 1, canvasW, canvasH, context);
      ctx.save();
      ctx.globalAlpha = fadeEase;
      drawShotVisual(
        ctx,
        activeShot,
        activeAsset,
        activeSource,
        localProgress,
        canvasW,
        canvasH,
        context
      );
      ctx.restore();
    }
  } else {
    drawShotVisual(
      ctx,
      activeShot,
      activeAsset,
      activeSource,
      localProgress,
      canvasW,
      canvasH,
      context
    );
  }

  // Subtle fade-in at 00:00 and clean settle
  if (t < 0.35) {
    ctx.save();
    ctx.fillStyle = `rgba(15, 23, 42, ${1 - t / 0.35})`;
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.restore();
  }

  drawOverlaysAndCta(ctx, activeShot, localProgress, t, canvasW, canvasH, context);
}

/**
 * Computes speed-ramped video playback rate (1.35x -> 0.85x -> 1.15x)
 * for smooth walkthrough pacing on real video clips.
 */
export function computeSpeedRampRate(localProgress: number): number {
  if (localProgress < 0.3) {
    return 1.35 - (localProgress / 0.3) * 0.5;
  }
  if (localProgress < 0.72) {
    return 0.85;
  }
  return 0.85 + ((localProgress - 0.72) / 0.28) * 0.3;
}
