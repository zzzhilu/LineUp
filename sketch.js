/* LineUp annotation overlay — p5 instance mode, event-driven rendering */
'use strict';

document.addEventListener('touchstart', () => {}, { passive: true });

const annotationSketch = (p) => {
  const STROKE_WEIGHT = 3;
  let canvasElement = null;
  let activePointerId = null;
  let dragStart = null;
  let hoverPoint = null;

  p.setup = () => {
    const container = document.getElementById('canvasContainer');
    const canvas = p.createCanvas(
      Math.max(1, container.offsetWidth),
      Math.max(1, container.offsetHeight)
    );
    canvas.parent(container);
    canvasElement = canvas.elt;
    p.pixelDensity(1);
    p.noLoop();

    canvasElement.style.touchAction = 'none';
    canvasElement.style.userSelect = 'none';
    canvasElement.style.webkitUserSelect = 'none';

    canvasElement.addEventListener('pointerdown', onPointerDown, { passive: false });
    canvasElement.addEventListener('pointermove', onPointerMove, { passive: false });
    canvasElement.addEventListener('pointerup', onPointerUp, { passive: false });
    canvasElement.addEventListener('pointercancel', onPointerCancel, { passive: false });
    canvasElement.addEventListener('contextmenu', (event) => event.preventDefault());
    requestRender();
  };

  p.draw = () => {
    p.clear();
    if (!APP.video?.videoWidth || APP.isPlaying) return;

    const annotation = currentAnnotation();
    if (annotation) renderAnnotation(annotation);
    renderPreview();
  };

  function requestRender() {
    if (p.width > 0 && p.height > 0) p.redraw();
  }

  function relativePoint(clientX, clientY) {
    const rect = canvasElement.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
    };
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function frameTime(time) {
    const fps = Math.max(1, Number(APP.FRAME_STEP ? 1 / APP.FRAME_STEP : 30) || 30);
    return Math.round(time * fps) / fps;
  }

  function currentAnnotation() {
    const time = APP.video.currentTime;
    const tolerance = typeof APP.annotationTolerance === 'function'
      ? APP.annotationTolerance()
      : APP.TIME_TOLERANCE;
    return APP.annotations.find(
      (annotation) => Math.abs(Number(annotation.timestamp) - time) <= tolerance
    ) || null;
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
    annotation.elements.push(element);
    APP.currentStroke = [];
    dragStart = null;
    hoverPoint = null;
    window.onAnnotationChange?.();
    requestRender();
  }

  function canDraw(event) {
    if (APP.currentTool === 'scrub') return false;
    if (APP.isPlaying || !APP.video || !APP.video.paused) return false;
    if (canvasElement.parentElement.style.pointerEvents === 'none') return false;
    if (APP.isDrawing && APP._activePointerType === 'pen' && event.pointerType === 'touch') return false;
    return true;
  }

  function onPointerDown(event) {
    if (!canDraw(event)) return;
    if (activePointerId !== null) return;
    event.preventDefault();

    activePointerId = event.pointerId;
    APP.isDrawing = true;
    APP._activePointerType = event.pointerType;
    canvasElement.setPointerCapture?.(event.pointerId);
    dragStart = relativePoint(event.clientX, event.clientY);
    hoverPoint = dragStart;
    APP.currentStroke = [dragStart];
    requestRender();
  }

  function onPointerMove(event) {
    if (event.pointerId !== activePointerId || !APP.isDrawing) return;
    if (APP._activePointerType === 'pen' && event.pointerType === 'touch') return;
    event.preventDefault();

    const tool = APP.currentTool;
    if (tool === 'brush' && event.getCoalescedEvents) {
      const samples = event.getCoalescedEvents();
      if (samples.length) {
        for (const sample of samples) {
          APP.currentStroke.push(relativePoint(sample.clientX, sample.clientY));
        }
        hoverPoint = APP.currentStroke.at(-1);
        requestRender();
        return;
      }
    }

    const point = relativePoint(event.clientX, event.clientY);
    hoverPoint = point;
    if (tool === 'brush') APP.currentStroke.push(point);
    else APP.currentStroke = [dragStart, point];
    requestRender();
  }

  function finishPointer(event, cancelled = false) {
    if (event.pointerId !== activePointerId) return;
    if (APP._activePointerType === 'pen' && event.pointerType === 'touch') return;
    event.preventDefault();

    const point = relativePoint(event.clientX, event.clientY);
    const tool = APP.currentTool;
    if (!cancelled) {
      if (tool === 'brush') {
        if (APP.currentStroke.length === 1) {
          const start = APP.currentStroke[0];
          APP.currentStroke.push({
            x: Math.min(1, start.x + 0.001),
            y: start.y,
          });
        }
        commitElement({
          type: 'brush',
          points: APP.currentStroke.map(({ x, y }) => ({ x, y })),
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

    canvasElement.releasePointerCapture?.(event.pointerId);
    activePointerId = null;
    APP.isDrawing = false;
    APP._activePointerType = null;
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

  function setStroke(color, weight = STROKE_WEIGHT) {
    p.noFill();
    p.stroke(color || '#FF3B3B');
    p.strokeWeight(weight);
    p.strokeCap(p.ROUND);
    p.strokeJoin(p.ROUND);
  }

  function renderBrush(points, color) {
    if (!Array.isArray(points) || !points.length) return;
    setStroke(color);
    if (points.length === 1) {
      p.point(points[0].x * p.width, points[0].y * p.height);
      return;
    }
    p.beginShape();
    points.forEach((point) => p.vertex(point.x * p.width, point.y * p.height));
    p.endShape();
  }

  function renderLine(from, to, color) {
    if (!from || !to) return;
    setStroke(color);
    p.line(from.x * p.width, from.y * p.height, to.x * p.width, to.y * p.height);
  }

  function renderArrow(from, to, color) {
    if (!from || !to) return;
    const startX = from.x * p.width;
    const startY = from.y * p.height;
    const endX = to.x * p.width;
    const endY = to.y * p.height;
    const angle = Math.atan2(endY - startY, endX - startX);
    const head = Math.max(10, Math.min(18, Math.hypot(endX - startX, endY - startY) * 0.16));
    setStroke(color);
    p.line(startX, startY, endX, endY);
    p.line(
      endX,
      endY,
      endX - head * Math.cos(angle - Math.PI / 6),
      endY - head * Math.sin(angle - Math.PI / 6)
    );
    p.line(
      endX,
      endY,
      endX - head * Math.cos(angle + Math.PI / 6),
      endY - head * Math.sin(angle + Math.PI / 6)
    );
  }

  function renderGuide(element) {
    setStroke(element.color, 2);
    p.drawingContext.setLineDash([9, 7]);
    if (element.type === 'guide-h') {
      const y = element.y * p.height;
      p.line(0, y, p.width, y);
    } else {
      const x = element.x * p.width;
      p.line(x, 0, x, p.height);
    }
    p.drawingContext.setLineDash([]);
  }

  function smallerAngle(a, vertex, c) {
    const vectorA = { x: a.x - vertex.x, y: a.y - vertex.y };
    const vectorC = { x: c.x - vertex.x, y: c.y - vertex.y };
    const lengthA = Math.hypot(vectorA.x, vectorA.y);
    const lengthC = Math.hypot(vectorC.x, vectorC.y);
    if (!lengthA || !lengthC) return 0;
    const cosine = Math.max(-1, Math.min(
      1,
      (vectorA.x * vectorC.x + vectorA.y * vectorC.y) / (lengthA * lengthC)
    ));
    return Math.acos(cosine) * (180 / Math.PI);
  }

  function renderAngle(points, color, preview = false) {
    if (!Array.isArray(points) || points.length < 2) return;
    setStroke(color);
    const pixelPoints = points.map((point) => ({
      x: point.x * p.width,
      y: point.y * p.height,
    }));

    if (pixelPoints.length === 2) {
      p.line(pixelPoints[0].x, pixelPoints[0].y, pixelPoints[1].x, pixelPoints[1].y);
    } else {
      const [a, vertex, c] = pixelPoints;
      p.line(vertex.x, vertex.y, a.x, a.y);
      p.line(vertex.x, vertex.y, c.x, c.y);

      const first = Math.atan2(a.y - vertex.y, a.x - vertex.x);
      const second = Math.atan2(c.y - vertex.y, c.x - vertex.x);
      let delta = second - first;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const radius = Math.min(
        42,
        Math.max(20, Math.min(
          Math.hypot(a.x - vertex.x, a.y - vertex.y),
          Math.hypot(c.x - vertex.x, c.y - vertex.y)
        ) * 0.28)
      );
      p.beginShape();
      for (let index = 0; index <= 20; index += 1) {
        const angle = first + delta * (index / 20);
        p.vertex(vertex.x + Math.cos(angle) * radius, vertex.y + Math.sin(angle) * radius);
      }
      p.endShape();

      if (!preview) {
        const degrees = smallerAngle(points[0], points[1], points[2]);
        const middle = first + delta / 2;
        const labelX = vertex.x + Math.cos(middle) * (radius + 24);
        const labelY = vertex.y + Math.sin(middle) * (radius + 24);
        const label = `${Math.round(degrees)}°`;
        p.textFont('monospace');
        p.textSize(15);
        p.textAlign(p.CENTER, p.CENTER);
        const labelWidth = p.textWidth(label) + 12;
        p.noStroke();
        p.fill('#111111');
        p.rectMode(p.CENTER);
        p.rect(labelX, labelY, labelWidth, 24, 2);
        p.fill(color || '#FF3B3B');
        p.text(label, labelX, labelY + 1);
        p.rectMode(p.CORNER);
      }
    }

    p.noStroke();
    p.fill(color || '#FF3B3B');
    pixelPoints.forEach((point) => p.circle(point.x, point.y, 7));
  }

  function renderElement(element) {
    if (!element || !element.type) return;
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
      return;
    }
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
      const pending = Array.isArray(APP.pendingAnglePoints) ? [...APP.pendingAnglePoints] : [];
      if (hoverPoint && pending.length && pending.length < 3) pending.push(hoverPoint);
      renderAngle(pending, color, true);
    }
  }

  function resizeToStage() {
    const container = document.getElementById('canvasContainer');
    const width = container?.offsetWidth || 0;
    const height = container?.offsetHeight || 0;
    if (width > 0 && height > 0) {
      p.resizeCanvas(width, height);
      requestRender();
    }
  }

  p.windowResized = resizeToStage;
  p.touchStarted = () => false;
  p.touchMoved = () => false;
  p.touchEnded = () => false;

  window.requestAnnotationRender = requestRender;
  window.resizeP5Canvas = resizeToStage;
};

new p5(annotationSketch, document.getElementById('canvasContainer'));

const stage = document.getElementById('stage');
if ('ResizeObserver' in window && stage) {
  const observer = new ResizeObserver(() => window.resizeP5Canvas?.());
  observer.observe(stage);
}
