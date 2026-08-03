import assert from 'node:assert/strict';
import test from 'node:test';

await import('../sketch.js');

const annotationWindow = globalThis.LineUpAnnotationWindow;

test('analysis drawings remain visible for a centered 2.5 second window', () => {
  assert.equal(annotationWindow.durationSeconds, 2.5);
  assert.equal(annotationWindow.radiusSeconds, 1.25);

  const annotations = [
    { timestamp: 8.749, id: 'before' },
    { timestamp: 8.75, id: 'left-boundary' },
    { timestamp: 10, id: 'center' },
    { timestamp: 11.25, id: 'right-boundary' },
    { timestamp: 11.251, id: 'after' },
  ];

  assert.deepEqual(
    annotationWindow.select(annotations, 10).map(({ id }) => id),
    ['left-boundary', 'center', 'right-boundary'],
  );
});

test('all annotation element types share the same display window', () => {
  const annotations = [
    { timestamp: 4, elements: [{ type: 'brush' }] },
    { timestamp: 4.5, elements: [{ type: 'line' }] },
    { timestamp: 5, elements: [{ type: 'arrow' }] },
    { timestamp: 5.5, elements: [{ type: 'angle' }] },
    { timestamp: 6, elements: [{ type: 'guide-h' }, { type: 'guide-v' }] },
  ];

  assert.equal(annotationWindow.select(annotations, 5).length, annotations.length);
});

test('invalid annotation timestamps are ignored safely', () => {
  const annotations = [
    null,
    { timestamp: 'not-a-time' },
    { timestamp: 2.5 },
  ];

  assert.deepEqual(annotationWindow.select(annotations, 2.5), [{ timestamp: 2.5 }]);
  assert.deepEqual(annotationWindow.select(annotations, Number.NaN), []);
});
