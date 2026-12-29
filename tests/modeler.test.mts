/** Run: npm test. Checks every template is a closed, outward-facing solid, at default and extreme sizes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLATES } from '../src/lib/modeler/templates.ts';
import { buildMesh, gridSize, meshVolumeCM3, type Mesh, type HeightmapOptions } from '../src/lib/modeler/heightmap.ts';
import { buildVaseMesh } from '../src/lib/modeler/vase.ts';
import { coverCrop, toneToField, DEFAULT_ADJUST } from '../src/lib/modeler/image.ts';
import { meshToSTL } from '../src/lib/modeler/stl.ts';

function openEdges(m: Mesh) {
  const e = new Map<string, number>();
  const I = m.indices;
  for (let t = 0; t < I.length; t += 3)
    for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]])
      e.set(`${a}_${b}`, (e.get(`${a}_${b}`) ?? 0) + 1);
  let bad = 0;
  for (const [k, n] of e) {
    const [a, b] = k.split('_');
    if (n !== 1 || e.get(`${b}_${a}`) !== 1) bad++;
  }
  return bad;
}
const noise = (o: HeightmapOptions) => {
  const { cols, rows } = gridSize(o);
  return { cols, rows, data: Float32Array.from({ length: cols * rows }, (_, i) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) };
};

for (const t of Object.values(TEMPLATES)) {
  for (const which of ['default', 'min', 'max'] as const) {
    test(`${t.id} (${which}) is watertight`, () => {
      const set = Object.fromEntries(t.adjustableParams.map((p) => [p.key, p[which]]));
      if (t.kind === 'heightmap' && t.lockAspect) set.heightMM = set.widthMM;
      const m = t.kind === 'vase'
        ? buildVaseMesh({ ...t.defaults, ...set })
        : buildMesh(noise({ ...t.defaults, ...set }), { ...t.defaults, ...set });
      assert.equal(openEdges(m), 0);
      assert.ok(meshVolumeCM3(m) > 0);
      assert.ok(m.vertices.every(Number.isFinite));
    });
  }
}
test('image is not mirrored: top-left of the photo is top-left of the print', () => {
  const o = { ...(TEMPLATES.bookmark as any).defaults, holes: [] } as HeightmapOptions;
  const { cols, rows } = gridSize(o);
  const data = new Float32Array(cols * rows);
  data[Math.floor(rows * 0.2) * cols + Math.floor(cols * 0.2)] = 1;
  const m = buildMesh({ cols, rows, data }, o);
  let k = 0;
  for (let i = 0; i < m.vertices.length; i += 3) if (m.vertices[i + 2] > m.vertices[k + 2]) k = i;
  assert.ok(m.vertices[k] < o.widthMM * 0.3 && m.vertices[k + 1] > o.heightMM * 0.7);
});
test('volume matches a plain cylinder', () => {
  const o: HeightmapOptions = { widthMM: 100, heightMM: 100, baseMM: 4, reliefMM: 0, resolution: 300, invert: false, borderMM: 0, shape: { kind: 'ellipse' }, holes: [] };
  const v = meshVolumeCM3(buildMesh(noise(o), o));
  assert.ok(Math.abs(v - Math.PI * 25 * 0.4) < 0.05, `${v}`);
});
test('photos are cropped, not stretched', () => {
  const c = coverCrop(4000, 3000, 40 / 140, DEFAULT_ADJUST);
  assert.ok(Math.abs(c.w / c.h - 40 / 140) < 1e-9 && c.h === 3000);
});
test('transparent pixels stay at floor level in both modes', () => {
  for (const inv of [true, false]) {
    const f = toneToField(new Float32Array([1, 0, 0.5, 1]), new Float32Array(4), 2, 2, DEFAULT_ADJUST, inv);
    assert.ok(f.data.every((v) => v === 0));
  }
});
test('STL size matches its triangle count', async () => {
  const m = buildVaseMesh((TEMPLATES.vase as any).defaults);
  const b = await meshToSTL(m).arrayBuffer();
  assert.equal(new DataView(b).getUint32(80, true), m.indices.length / 3);
  assert.equal(b.byteLength, 84 + (m.indices.length / 3) * 50);
});
