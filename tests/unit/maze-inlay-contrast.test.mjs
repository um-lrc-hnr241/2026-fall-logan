import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBiome } from '../../js/world/biome.js';

const luminance = (c, i) => .2126 * c.getX(i) + .7152 * c.getY(i) + .0722 * c.getZ(i);

test('night maze inlay stays at least 3:1 against the hilltop after lighting and haze', () => {
  for (const tier of ['high', 'medium', 'low']) {
    const b = buildBiome({ tier });
    try {
      const g = b.silhouettes.geometry, colors = g.getAttribute('colorNight');
      const values = (tag) => Array.from(g.userData.tags, (t, i) =>
        g.userData.tagNames[t] === tag ? luminance(colors, i) : null).filter(v => v !== null);
      const inlay = values('inlay'), hill = values('hilltop');
      assert.ok(inlay.length && hill.length, 'both surfaces exist');
      const contrast = (Math.min(...inlay) + .05) / (Math.max(...hill) + .05);
      assert.ok(contrast >= 3, `${tier}: baked inlay/hilltop contrast ${contrast.toFixed(3)}:1 < 3:1`);
      assert.ok(Math.max(...inlay) < .55, 'stone stays muted rather than near white');
    } finally { b.group.traverse(o => { o.geometry?.dispose(); }); }
  }
});
