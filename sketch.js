/* LineUp annotation overlay — native Canvas 2D, event-driven. lineup-build:2026.12.18.7 */
'use strict';

const ANNOTATION_DISPLAY_DURATION_SECONDS = 2.5;
const ANNOTATION_DISPLAY_RADIUS_SECONDS = ANNOTATION_DISPLAY_DURATION_SECONDS / 2;

function annotationsVisibleAtTime(annotations, currentTime) {
  const time = Number(currentTime);
  if (!Array.isArray(annotations) || !Number.isFinite(time)) return [];
  return annotations.filter((annotation) => {
    const timestamp = Number(annotation?.timestamp);
    return Number.isFinite(timestamp)
      && Math.abs(timestamp - time) <= ANNOTATION_DISPLAY_RADIUS_SECONDS;
  });
}

globalThis.LineUpAnnotationWindow = Object.freeze({
  durationSeconds: ANNOTATION_DISPLAY_DURATION_SECONDS,
  radiusSeconds: ANNOTATION_DISPLAY_RADIUS_SECONDS,
  select: annotationsVisibleAtTime,
});

(() => {
  if (typeof document === 'undefined') return;

  const STROKE_WEIGHT = 3;
  const BRUSH_SAMPLE_DISTANCE_PX = 1.25;
  const BRUSH_PRESSURE_DELTA = 0.05;
  const BRUSH_SIMPLIFY_DISTANCE_PX = 0.75;
  const BRUSH_MAX_SEGMENT_PX = 12;
  const DEFAULT_PRESSURE = 0.5;

  const container = document.getElementById('canvasContainer');
  if (!container) return;

  const canvas = document.createElement('canvas');
  canvas.id = 'annotationCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d', {
    alpha: true,
    desynchronized: true,
  });
  if (!context) return;
  container.replaceChildren(canvas);

  let canvasWidth = 1;
  let canvasHeight = 1;
  let activePointerId = null;
  let dragStart = null;
  let hoverPoint = null;
  let pendingBrushSamples = [];
  let latestBrushSample = null;
  let brushRenderedPoints = 0;
  let frameRequest = null;
  let fullRenderPending = true;
  let overlayBlank = true;

  canvas.style.touchAction = 'none';
  canvas.style.userSelect = 'none';
  canvas.style.webkitUserSelect = 'none';

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function pressureForEvent(event) {
    if (event.pointerType !== 'pen') return DEFAULT_PRESSURE;
    const pressure = Number(event.pressure);
    return pressure > 0 ? clamp(pressure, 0.05, 1) : DEFAULT_PRESSURE;
  }

  // Keep points in source coordinates. Only the visible viewport is rasterized,
  // so even 32× uses one stage-sized bitmap and constant-width strokes.
  function relativePoint(event, rect) {
    const {scale, x, y} = APP.stageView;
    return {
      x: x + clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1) / scale,
      y: y + clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1) / scale,
      pressure: pressureForEvent(event),
    };
  }

  function pixelPoint(point) {
    const {scale, x, y} = APP.stageView;
    return {
      x: (point.x - x) * canvasWidth * scale,
      y: (point.y - y) * canvasHeight * scale,
    };
  }

  function pixelDistance(a, b) {
    return Math.hypot(
      (a.x - b.x) * canvasWidth,
      (a.y - b.y) * canvasHeight
    ) * APP.stageView.scale;
  }

  function normalizedPressure(point) {
    const pressure = Number(point?.pressure);
    return Number.isFinite(pressure) ? clamp(pressure, 0.05, 1) : DEFAULT_PRESSURE;
  }

  function pressureWidth(point) {
    return STROKE_WEIGHT * (0.5 + normalizedPressure(point));
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y) * APP.stageView.scale;
  }

  function frameTime(time) {
    if (APP.frameTime) return APP.frameTime(time);
    const fps = Math.max(1, Number(APP.FRAME_STEP ? 1 / APP.FRAME_STEP : 30) || 30);
    return Math.round(time * fps) / fps;
  }

  function visibleAnnotations() {
    return annotationsVisibleAtTime(APP.annotations, APP.video.currentTime);
  }

  function annotationForCommit() {
    const timestamp = frameTime(APP.video.currentTime);
    const tolerance = typeof APP.annotationTolerance === 'function'
      ? APP.annotationTolerance()
      : APP.TIME_TOLERANCE;
    let annotation = APP.annotations.find(
      (candidate) => Math.abs(Number(candidate.timestamp) - timestamp) <= tolerance
    );
    if (!annotation) {
      annotation = {
        timestamp,
        color: APP.currentColor,
        strokes: [],
        elements: [],
      };
      APP.annotations.push(annotation);
    }
    if (!Array.isArray(annotation.elements)) annotation.elements = [];
    return annotation;
  }

  function commitElement(element) {
    const annotation = annotationForCommit();
    // Revisiting an earlier frame can append the newest mark to an older group.
    let order = 0;
    for (const group of APP.annotations) {
      const previous = group.elements?.at(-1)?.drawOrder;
      if (Number.isSafeInteger(previous)) order = Math.max(order, previous);
    }
    element.drawOrder = order + 1;
    annotation.elements.push(element);
    APP.currentStroke = [];
    dragStart = null;
    hoverPoint = null;
    window.onAnnotationChange?.();
    requestRender();
  }

  function clearOverlay() {
    if (overlayBlank) return;
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    overlayBlank = true;
  }

  function markDrawn() {
    overlayBlank = false;
  }

  function setStroke(targetContext, color, weight = STROKE_WEIGHT) {
    targetContext.strokeStyle = color || '#FF3B3B';
    targetContext.lineWidth = weight;
    targetContext.lineCap = 'round';
    targetContext.lineJoin = 'round';
  }

  function drawBrushDot(targetContext, point, color) {
    const pixel = pixelPoint(point);
    targetContext.save();
    targetContext.fillStyle = color || '#FF3B3B';
    targetContext.beginPath();
    targetContext.arc(pixel.x, pixel.y, pressureWidth(point) / 2, 0, Math.PI * 2);
    targetContext.fill();
    targetContext.restore();
    markDrawn();
  }

  function drawBrushSegment(targetContext, from, to, color) {
    const start = pixelPoint(from);
    const end = pixelPoint(to);
    targetContext.save();
    setStroke(
      targetContext,
      color,
      (pressureWidth(from) + pressureWidth(to)) / 2
    );
    targetContext.beginPath();
    targetContext.moveTo(start.x, start.y);
    targetContext.lineTo(end.x, end.y);
    targetContext.stroke();
    targetContext.restore();
    markDrawn();
  }

  function renderBrush(points, color, startIndex = 0) {
    if (!Array.isArray(points) || !points.length) return;
    if (points.length === 1) {
      drawBrushDot(context, points[0], color);
      return;
    }

    const pathStart = Math.max(0, startIndex - 1);
    const referencePressure = normalizedPressure(points[pathStart]);
    const uniformPressure = points
      .slice(pathStart)
      .every((point) => Math.abs(normalizedPressure(point) - referencePressure) < 0.01);
    if (uniformPressure) {
      context.save();
      setStroke(context, color, STROKE_WEIGHT * (0.5 + referencePressure));
      context.beginPath();
      const first = pixelPoint(points[pathStart]);
      context.moveTo(first.x, first.y);
      for (let index = pathStart + 1; index < points.length; index += 1) {
        const point = pixelPoint(points[index]);
        context.lineTo(point.x, point.y);
      }
      context.stroke();
      context.restore();
      markDrawn();
      return;
    }

    const firstSegment = Math.max(1, startIndex);
    for (let index = firstSegment; index < points.length; index += 1) {
      drawBrushSegment(context, points[index - 1], points[index], color);
    }
  }

  function renderLine(from, to, color) {
    if (!from || !to) return;
    const start = pixelPoint(from);
    const end = pixelPoint(to);
    context.save();
    setStroke(context, color);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
    context.restore();
    markDrawn();
  }

  function renderArrow(from, to, color) {
    if (!from || !to) return;
    const start = pixelPoint(from);
    const end = pixelPoint(to);
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const head = Math.max(
      10,
      Math.min(18, Math.hypot(end.x - start.x, end.y - start.y) * 0.16)
    );
    context.save();
    setStroke(context, color);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.moveTo(end.x, end.y);
    context.lineTo(
      end.x - head * Math.cos(angle - Math.PI / 6),
      end.y - head * Math.sin(angle - Math.PI / 6)
    );
    context.moveTo(end.x, end.y);
    context.lineTo(
      end.x - head * Math.cos(angle + Math.PI / 6),
      end.y - head * Math.sin(angle + Math.PI / 6)
    );
    context.stroke();
    context.restore();
    markDrawn();
  }

  function renderGuide(element) {
    context.save();
    setStroke(context, element.color, 2);
    context.setLineDash([9, 7]);
    context.beginPath();
    if (element.type === 'guide-h') {
      const y = pixelPoint({x:0, y:element.y}).y;
      context.moveTo(0, y);
      context.lineTo(canvasWidth, y);
    } else {
      const x = pixelPoint({x:element.x, y:0}).x;
      context.moveTo(x, 0);
      context.lineTo(x, canvasHeight);
    }
    context.stroke();
    context.restore();
    markDrawn();
  }

  function smallerAngle(a, vertex, c) {
    const vectorA = { x: a.x - vertex.x, y: a.y - vertex.y };
    const vectorC = { x: c.x - vertex.x, y: c.y - vertex.y };
    const lengthA = Math.hypot(vectorA.x, vectorA.y);
    const lengthC = Math.hypot(vectorC.x, vectorC.y);
    if (!lengthA || !lengthC) return 0;
    const cosine = clamp(
      (vectorA.x * vectorC.x + vectorA.y * vectorC.y) / (lengthA * lengthC),
      -1,
      1
    );
    return Math.acos(cosine) * (180 / Math.PI);
  }

  function renderAngle(points, color, preview = false) {
    if (!Array.isArray(points) || points.length < 2) return;
    const pixelPoints = points.map(pixelPoint);
    context.save();
    setStroke(context, color);
    context.beginPath();

    if (pixelPoints.length === 2) {
      context.moveTo(pixelPoints[0].x, pixelPoints[0].y);
      context.lineTo(pixelPoints[1].x, pixelPoints[1].y);
      context.stroke();
    } else {
      const [a, vertex, c] = pixelPoints;
      context.moveTo(vertex.x, vertex.y);
      context.lineTo(a.x, a.y);
      context.moveTo(vertex.x, vertex.y);
      context.lineTo(c.x, c.y);
      context.stroke();

      const first = Math.atan2(a.y - vertex.y, a.x - vertex.x);
      const second = Math.atan2(c.y - vertex.y, c.x - vertex.x);
      let delta = second - first;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const radius = Math.min(
        42,
        Math.max(
          20,
          Math.min(
            Math.hypot(a.x - vertex.x, a.y - vertex.y),
            Math.hypot(c.x - vertex.x, c.y - vertex.y)
          ) * 0.28
        )
      );
      context.beginPath();
      context.arc(
        vertex.x,
        vertex.y,
        radius,
        first,
        first + delta,
        delta < 0
      );
      context.stroke();

      if (!preview) {
        const degrees = smallerAngle(a, vertex, c);
        const middle = first + delta / 2;
        const labelX = vertex.x + Math.cos(middle) * (radius + 24);
        const labelY = vertex.y + Math.sin(middle) * (radius + 24);
        const label = `${Math.round(degrees)}°`;
        context.font = '15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        const labelWidth = context.measureText(label).width + 12;
        context.fillStyle = '#111111';
        context.fillRect(labelX - labelWidth / 2, labelY - 12, labelWidth, 24);
        context.fillStyle = color || '#FF3B3B';
        context.fillText(label, labelX, labelY + 1);
      }
    }

    context.fillStyle = color || '#FF3B3B';
    pixelPoints.forEach((point) => {
      context.beginPath();
      context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
      context.fill();
    });
    context.restore();
    markDrawn();
  }

  function renderElement(element) {
    if (!element?.type) return;
    switch (element.type) {
      case 'brush':
        renderBrush(element.points, element.color);
        break;
      case 'line':
        renderLine(element.from, element.to, element.color);
        break;
      case 'arrow':
        renderArrow(element.from, element.to, element.color);
        break;
      case 'angle':
        renderAngle(element.points, element.color);
        break;
      case 'guide-h':
      case 'guide-v':
        renderGuide(element);
        break;
      default:
        break;
    }
  }

  function renderLegacyStroke(stroke, fallbackColor) {
    if (!Array.isArray(stroke) || !stroke.length) return;
    renderBrush(stroke, stroke[0]?.color || fallbackColor);
  }

  function renderAnnotation(annotation) {
    if (Array.isArray(annotation.strokes)) {
      annotation.strokes.forEach((stroke) => renderLegacyStroke(stroke, annotation.color));
    }
    if (Array.isArray(annotation.elements)) {
      annotation.elements.forEach(renderElement);
    }
  }

  function renderPreview() {
    const color = APP.currentColor;
    const tool = APP.currentTool;
    if (tool === 'brush' && APP.currentStroke.length) {
      renderBrush(APP.currentStroke, color);
      brushRenderedPoints = APP.currentStroke.length;
      return;
    }
    brushRenderedPoints = 0;
    if ((tool === 'line' || tool === 'arrow') && dragStart && hoverPoint) {
      if (tool === 'line') renderLine(dragStart, hoverPoint, color);
      else renderArrow(dragStart, hoverPoint, color);
      return;
    }
    if (tool === 'guide-h' && hoverPoint) {
      renderGuide({ type: 'guide-h', y: hoverPoint.y, color });
      return;
    }
    if (tool === 'guide-v' && hoverPoint) {
      renderGuide({ type: 'guide-v', x: hoverPoint.x, color });
      return;
    }
    if (tool === 'angle') {
      const pending = Array.isArray(APP.pendingAnglePoints)
        ? [...APP.pendingAnglePoints]
        : [];
      if (hoverPoint && pending.length && pending.length < 3) pending.push(hoverPoint);
      renderAngle(pending, color, true);
    }
  }

  function renderAll() {
    if (!overlayBlank) {
      context.clearRect(0, 0, canvasWidth, canvasHeight);
      overlayBlank = true;
    }
    brushRenderedPoints = 0;
    if (!APP.video?.videoWidth) return;
    visibleAnnotations().forEach(renderAnnotation);
    if (!APP.isPlaying) renderPreview();
  }

  function appendBrushSample(point, force = false) {
    const last = APP.currentStroke.at(-1);
    if (!last) {
      APP.currentStroke.push(point);
      return true;
    }
    if (
      force
      || pixelDistance(last, point) >= BRUSH_SAMPLE_DISTANCE_PX
      || Math.abs(normalizedPressure(last) - normalizedPressure(point)) >= BRUSH_PRESSURE_DELTA
    ) {
      APP.currentStroke.push(point);
      return true;
    }
    return false;
  }

  function flushBrushSamples(forceLast = false) {
    let appended = false;
    for (const point of pendingBrushSamples) {
      latestBrushSample = point;
      appended = appendBrushSample(point) || appended;
    }
    pendingBrushSamples = [];
    if (
      forceLast
      && latestBrushSample
      && APP.currentStroke.at(-1) !== latestBrushSample
      && pixelDistance(APP.currentStroke.at(-1), latestBrushSample) > 0.01
    ) {
      appended = appendBrushSample(latestBrushSample, true) || appended;
    }
    return appended;
  }

  function drawIncrementalBrush() {
    if (APP.currentTool !== 'brush' || !APP.currentStroke.length || APP.isPlaying) return;
    if (brushRenderedPoints === 0) {
      renderBrush(APP.currentStroke, APP.currentColor);
    } else if (APP.currentStroke.length > brushRenderedPoints) {
      renderBrush(APP.currentStroke, APP.currentColor, brushRenderedPoints);
    }
    brushRenderedPoints = APP.currentStroke.length;
  }

  function runScheduledFrame() {
    frameRequest = null;
    const appended = flushBrushSamples(false);
    if (fullRenderPending) {
      fullRenderPending = false;
      renderAll();
    } else if (appended) {
      drawIncrementalBrush();
    }
  }

  function scheduleFrame(fullRender = false) {
    fullRenderPending = fullRenderPending || fullRender;
    if (frameRequest !== null) return;
    frameRequest = requestAnimationFrame(runScheduledFrame);
  }

  function requestRender() {
    scheduleFrame(true);
  }

  function pointSegmentDistancePixels(point, start, end) {
    const {x:px,y:py} = pixelPoint(point);
    const {x:sx,y:sy} = pixelPoint(start);
    const {x:ex,y:ey} = pixelPoint(end);
    const dx = ex - sx;
    const dy = ey - sy;
    if (!dx && !dy) return Math.hypot(px - sx, py - sy);
    const ratio = clamp(((px - sx) * dx + (py - sy) * dy) / (dx * dx + dy * dy), 0, 1);
    return Math.hypot(px - (sx + ratio * dx), py - (sy + ratio * dy));
  }

  function simplifyBrushPoints(points) {
    if (!Array.isArray(points) || points.length <= 2) return points || [];
    const simplified = [points[0]];
    for (let index = 1; index < points.length - 1; index += 1) {
      const lastKept = simplified.at(-1);
      const current = points[index];
      const next = points[index + 1];
      const cornerDistance = pointSegmentDistancePixels(current, lastKept, next);
      const pressureDelta = Math.abs(
        normalizedPressure(current)
        - (
          normalizedPressure(lastKept)
          + normalizedPressure(next)
        ) / 2
      );
      if (
        cornerDistance >= BRUSH_SIMPLIFY_DISTANCE_PX
        || pressureDelta >= BRUSH_PRESSURE_DELTA
        || pixelDistance(lastKept, current) >= BRUSH_MAX_SEGMENT_PX
      ) {
        simplified.push(current);
      }
    }
    simplified.push(points.at(-1));
    return simplified;
  }

  function canDraw(event) {
    if (APP.currentTool === 'scrub') return false;
    if (APP.isPlaying || !APP.video || !APP.video.paused) return false;
    if (container.style.pointerEvents === 'none') return false;
    if (APP.isDrawing && APP._activePointerType === 'pen' && event.pointerType === 'touch') {
      return false;
    }
    return true;
  }

  function cancelActiveDrawing() {
    if (activePointerId === null) return;
    const pointerId = activePointerId;
    activePointerId = null;
    APP.isDrawing = false;
    APP._activePointerType = null;
    try {
      if (canvas.hasPointerCapture?.(pointerId)) {
        canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // The browser may already have released capture.
    }
    pendingBrushSamples = [];
    latestBrushSample = null;
    APP.currentStroke = [];
    dragStart = null;
    hoverPoint = null;
    brushRenderedPoints = 0;
    requestRender();
  }

  function onPointerDown(event) {
    if (!canDraw(event)) return;
    if (activePointerId !== null) {
      if (event.pointerType === 'pen' && APP._activePointerType === 'touch') {
        cancelActiveDrawing();
      } else {
        return;
      }
    }
    if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (event.cancelable) event.preventDefault();

    const rect = canvas.getBoundingClientRect();
    activePointerId = event.pointerId;
    APP.isDrawing = true;
    APP._activePointerType = event.pointerType;
    try {
      canvas.setPointerCapture?.(event.pointerId);
    } catch {
      // Window-level pointer completion still prevents a stuck drawing state.
    }
    dragStart = relativePoint(event, rect);
    hoverPoint = dragStart;
    APP.currentStroke = [dragStart];
    pendingBrushSamples = [];
    latestBrushSample = dragStart;
    brushRenderedPoints = 0;
    requestRender();
  }

  function queueBrushEvent(event, rect) {
    const samples = typeof event.getCoalescedEvents === 'function'
      ? event.getCoalescedEvents()
      : [];
    const source = samples.length ? samples : [event];
    source.forEach((sample) => {
      pendingBrushSamples.push(relativePoint(sample, rect));
    });
    scheduleFrame(false);
  }

  function onPointerMove(event) {
    if (event.pointerId !== activePointerId || !APP.isDrawing) return;
    if (APP._activePointerType === 'pen' && event.pointerType === 'touch') return;
    if (event.cancelable) event.preventDefault();

    const rect = canvas.getBoundingClientRect();
    if (APP.currentTool === 'brush') {
      queueBrushEvent(event, rect);
      return;
    }
    const point = relativePoint(event, rect);
    hoverPoint = point;
    APP.currentStroke = [dragStart, point];
    requestRender();
  }

  function finishPointer(event, cancelled = false) {
    if (event.pointerId !== activePointerId) return;
    if (APP._activePointerType === 'pen' && event.pointerType === 'touch') return;
    if (event.cancelable) event.preventDefault();

    const tool = APP.currentTool;
    const hasCoordinates = Number.isFinite(event.clientX) && Number.isFinite(event.clientY);
    const point = hasCoordinates
      ? relativePoint(event, canvas.getBoundingClientRect())
      : hoverPoint || dragStart;
    if (
      point
      && tool === 'brush'
      && event.pointerType === 'pen'
      && !(Number(event.pressure) > 0)
    ) {
      point.pressure = normalizedPressure(
        pendingBrushSamples.at(-1)
        || latestBrushSample
        || APP.currentStroke.at(-1)
      );
    }

    if (!cancelled && point) {
      if (tool === 'brush') {
        pendingBrushSamples.push(point);
        flushBrushSamples(true);
        let points = simplifyBrushPoints(APP.currentStroke);
        if (points.length === 1) {
          const start = points[0];
          points = [
            start,
            {
              ...start,
              x: Math.min(1, start.x + (1 / Math.max(1, canvasWidth * APP.stageView.scale))),
            },
          ];
        }
        commitElement({
          type: 'brush',
          points: points.map(({ x, y, pressure }) => ({ x, y, pressure })),
          color: APP.currentColor,
        });
      } else if (tool === 'line' || tool === 'arrow') {
        if (dragStart && distance(dragStart, point) > 0.002) {
          commitElement({
            type: tool,
            from: dragStart,
            to: point,
            color: APP.currentColor,
          });
        }
      } else if (tool === 'guide-h') {
        commitElement({ type: 'guide-h', y: point.y, color: APP.currentColor });
      } else if (tool === 'guide-v') {
        commitElement({ type: 'guide-v', x: point.x, color: APP.currentColor });
      } else if (tool === 'angle') {
        if (!Array.isArray(APP.pendingAnglePoints)) APP.pendingAnglePoints = [];
        APP.pendingAnglePoints.push(point);
        if (APP.pendingAnglePoints.length === 3) {
          commitElement({
            type: 'angle',
            points: APP.pendingAnglePoints.map(({ x, y }) => ({ x, y })),
            color: APP.currentColor,
          });
          APP.pendingAnglePoints = [];
        } else {
          APP.currentStroke = [];
          dragStart = null;
          hoverPoint = point;
          requestRender();
        }
      }
    }

    const pointerId = activePointerId;
    activePointerId = null;
    APP.isDrawing = false;
    APP._activePointerType = null;
    try {
      if (canvas.hasPointerCapture?.(pointerId)) {
        canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // Pointer capture may already have been released by the browser.
    }
    pendingBrushSamples = [];
    latestBrushSample = null;
    if (tool !== 'angle' || cancelled) {
      APP.currentStroke = [];
      dragStart = null;
      hoverPoint = null;
    }
    requestRender();
  }

  function onPointerUp(event) {
    finishPointer(event, false);
  }

  function onPointerCancel(event) {
    finishPointer(event, true);
  }

  function resizeToStage() {
    const width = Math.round(container.clientWidth || container.offsetWidth || 0);
    const height = Math.round(container.clientHeight || container.offsetHeight || 0);
    if (!(width > 0 && height > 0)) return;
    if (width === canvasWidth && height === canvasHeight) {
      requestRender();
      return;
    }
    canvasWidth = width;
    canvasHeight = height;
    canvas.width = width;
    canvas.height = height;
    overlayBlank = true;
    brushRenderedPoints = 0;
    requestRender();
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerUp, { passive: false });
  canvas.addEventListener('pointercancel', onPointerCancel, { passive: false });
  canvas.addEventListener('lostpointercapture', onPointerCancel, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('pointerup', onPointerUp, { passive: false });
  window.addEventListener('pointercancel', onPointerCancel, { passive: false });
  window.cancelAnnotationDrawing = cancelActiveDrawing;

  window.requestAnnotationRender = requestRender;
  window.resizeAnnotationCanvas = resizeToStage;

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(resizeToStage);
    observer.observe(container);
  } else {
    window.addEventListener('resize', resizeToStage, { passive: true });
  }

  requestAnimationFrame(resizeToStage);
})();
