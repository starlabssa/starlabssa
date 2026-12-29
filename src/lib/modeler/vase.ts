/**
 * STAR Labs Modeler — parametric vase
 *
 * A smooth profile through four radii, revolved with optional vertical ridges
 * that twist on the way up. Closed solid: outer wall, inner wall, rim, and floor.
 */
import { computeNormals, type Mesh } from './heightmap';

export type VaseOptions = {
  heightMM: number;
  baseRadiusMM: number;
  bellyRadiusMM: number;
  neckRadiusMM: number;
  rimRadiusMM: number;
  wallMM: number;
  /** Number of vertical ridges. 0 = smooth. */
  ridges: number;
  ridgeDepthMM: number;
  /** Rotation of the ridges from base to rim. */
  twistDeg: number;
  segments: number;
  rings: number;
};

export function buildVaseMesh(o: VaseOptions): Mesh {
  const ridges = Math.round(o.ridges);
  const segs = Math.max(24, Math.floor(o.segments), ridges * 10);
  const rings = Math.max(8, Math.floor(o.rings));
  const wall = Math.max(0.6, o.wallMM);
  const floor = Math.max(1.2, wall);
  const twist = (o.twistDeg * Math.PI) / 180;
  const pos: number[] = [];
  const idx: number[] = [];

  const ring = (height: number, inset: number) => {
    const t = height / o.heightMM;
    const R = profileRadius(t, o);
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ridge = ridges ? (o.ridgeDepthMM / 2) * Math.cos(ridges * (a - twist * t)) : 0;
      const r = Math.max(1, R + ridge - inset);
      pos.push(Math.cos(a) * r, Math.sin(a) * r, height);
    }
  };
  for (let r = 0; r < rings; r++) ring((r / (rings - 1)) * o.heightMM, 0);
  for (let r = 0; r < rings; r++) ring(floor + (r / (rings - 1)) * (o.heightMM - floor), wall);
  const inner = rings * segs;
  const under = pos.length / 3;
  pos.push(0, 0, 0, 0, 0, floor);

  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  for (let s = 0; s < segs; s++) {
    const n = (s + 1) % segs;
    for (let r = 0; r < rings - 1; r++) {
      const lo = r * segs, hi = lo + segs;
      quad(lo + s, lo + n, hi + n, hi + s);
      quad(inner + lo + n, inner + lo + s, inner + hi + s, inner + hi + n);
    }
    const rim = (rings - 1) * segs;
    quad(rim + s, rim + n, inner + rim + n, inner + rim + s);
    idx.push(under, n, s);
    idx.push(under + 1, inner + s, inner + n);
  }
  const vertices = new Float32Array(pos);
  const indices = new Uint32Array(idx);
  return { vertices, indices, normals: computeNormals(vertices, indices) };
}

/** Catmull-Rom through base (0), belly (0.4), neck (0.75), rim (1). */
function profileRadius(t: number, o: VaseOptions): number {
  const p: [number, number][] = [
    [0, o.baseRadiusMM],
    [0.4, o.bellyRadiusMM],
    [0.75, o.neckRadiusMM],
    [1, o.rimRadiusMM],
  ];
  let i = 0;
  while (i < 2 && t > p[i + 1][0]) i++;
  const [t0, r0] = p[i], [t1, r1] = p[i + 1];
  const u = (t - t0) / (t1 - t0);
  const m0 = (r1 - p[Math.max(0, i - 1)][1]) / 2;
  const m1 = (p[Math.min(3, i + 2)][1] - r0) / 2;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * r0 + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * r1 + (u3 - u2) * m1;
}
