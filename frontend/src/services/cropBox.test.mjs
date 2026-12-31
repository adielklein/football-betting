import test from 'node:test';
import assert from 'node:assert/strict';
import { dragBox, cropPixels, isFull, FULL } from './cropBox.js';
const min = { w: 0.1, h: 0.1 };
const near = (a, b) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) < 1e-9);

test('פינה, צד והזזה - המסגרת נשארת בתוך התמונה ולא מתהפכת', () => {
  assert.ok(near(dragBox(FULL, 'nw', 0.2, 0.3, min), { x: 0.2, y: 0.3, w: 0.8, h: 0.7 }));
  assert.ok(near(dragBox(FULL, 's', 0.5, -0.4, min), { x: 0, y: 0, w: 1, h: 0.6 }));
  assert.ok(near(dragBox({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 'move', 9, -9, min), { x: 0.5, y: 0, w: 0.5, h: 0.5 }));
  for (const g of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'move']) for (const d of [-2, -0.3, 0.3, 2]) {
    const b = dragBox({ x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, g, d, d, min);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1 + 1e-9 && b.y + b.h <= 1 + 1e-9 && b.w >= 0.1 - 1e-9 && b.h >= 0.1 - 1e-9, `${g} ${d}`);
  }
});

test('פיקסלים מהתמונה המקורית, ובלי חיתוך = הכל', () => {
  assert.deepEqual(cropPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, 1000, 4000), { x: 250, y: 2000, w: 500, h: 1000 });
  assert.deepEqual(cropPixels(FULL, 1080, 2340), { x: 0, y: 0, w: 1080, h: 2340 });
  assert.ok(isFull(FULL) && isFull(null) && !isFull({ x: 0, y: 0.1, w: 1, h: 0.9 }));
});
