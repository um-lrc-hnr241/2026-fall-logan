import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrompter } from '../../js/interact/prompt.js';
import { talkProvider } from '../../js/dialogue/talkable.js';
import { createLandmarks } from '../../js/interact/landmarks.js';

test('facing a person beats an overlapping press landmark, including a retained landmark', () => {
  const pose = { x: 0, z: 0, yaw: 0 };
  const lm = createLandmarks({ items: [{ id: 'well', label: 'well', pos: [2, -1], radius: 8 }], found: { has: () => true } });
  const pr = createPrompter({ places: [], pose: () => pose, providers: [lm.provider()] });
  pr.update();
  assert.equal(pr.kind(), 'landmark');
  pr.addProvider(talkProvider(() => [{ id: 'peter', name: 'Peter', x: 0, z: -2.2 }]));
  pr.update();
  assert.equal(pr.kind(), 'talk');
  assert.equal(pr.current().id, 'peter');
  pose.yaw = Math.atan2(-2, 1);
  pr.update();
  assert.equal(pr.kind(), 'landmark', 'turning to the well still reaches its card');
});

test('facing a nearer landmark keeps its card reachable with a person in the view cone', () => {
  const pose = { x: 0, z: 0, yaw: 0 };
  const lm = createLandmarks({ items: [{ id: 'arch', label: 'arch', pos: [0, -2], radius: 8 }], found: { has: () => true } });
  const pr = createPrompter({ places: [], pose: () => pose, providers: [lm.provider(),
    talkProvider(() => [{ id: 'slim', name: 'Slim', x: 1, z: -2.5 }])] });
  pr.update();
  assert.equal(pr.kind(), 'landmark');
  pose.yaw = Math.atan2(-1, 2.5);
  pr.update();
  assert.equal(pr.kind(), 'talk');
});
