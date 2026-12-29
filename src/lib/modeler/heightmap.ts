/**
 * STAR Labs Modeler — relief engine
 *
 * Image → height field → closed, watertight, printable mesh.
 *
 * The outline (rounded rectangle, ellipse, holes) is an inside/outside field.
 * Grid triangles crossing the outline are clipped along it, so edges are smooth
 * instead of stair-stepped. Side walls are built from every top edge that has no
 * neighbour, which is what guarantees the solid is closed.
 *
 * Coordinates: mm, X right, Y up (image top = high Y), Z out of the build plate.
 */

export type HoleSpec = {
  /** Hole radius in mm. */
  radius: number;
  /** Distance from the top edge to the hole centre, in mm. */
  fromTop: number;
  /** Distance from the left edge to the hole centre. Omit to centre it. */
  fromLeft?: number;
};

export type ShapeMask = { kind: 'ellipse' } | { kind: 'rounded'; cornerRadiusMM: number };

export type HeightmapOptions = {
  widthMM: number;
  heightMM: number;
  /** Solid floor under the relief. */
  baseMM: number;
  /** Height range of the relief on top of the floor. */
  reliefMM: number;
  /** Grid density: the grid holds about resolution² points. */
  resolution: number;
  /** True: dark areas stand tall (lithophane). */
  invert: boolean;
  /** Raised rim following the outline and holes. 0 = none. */
  borderMM: number;
  shape: ShapeMask;
  holes: HoleSpec[];
};

/** Grid of relief values: 0 = floor, 1 = full relief. Row 0 is the TOP of the image. */
export type HeightField = { cols: number; rows: number; data: Float32Array };

export type Mesh = {
  vertices: Float32Array;
  indices: Uint32Array;
  normals: Float32Array;
};

export function gridSize(o: Pick<HeightmapOptions, 'widthMM' | 'heightMM' | 'resolution'>) {
  const s = Math.sqrt(o.widthMM / o.heightMM);
  return {
    cols: Math.max(8, Math.round(o.resolution * s)),
    rows: Math.max(8, Math.round(o.resolution / s)),
  };
}

/** Signed distance to the outline in mm: positive inside, negative outside. */
function makeInsideField(o: HeightmapOptions) {
  const { widthMM: w, heightMM: h, shape } = o;
  const r = shape.kind === 'rounded' ? Math.min(Math.max(0, shape.cornerRadiusMM), w / 2, h / 2) : 0;
  const holes = o.holes.map((k) => ({
    x: k.fromLeft ?? w / 2,
    y: h - k.fromTop,
    r: k.radius,
  }));
  return (x: number, y: number) => {
    let d: number;
    if (shape.kind === 'ellipse') {
      d = (1 - Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2))) * (Math.min(w, h) / 2);
    } else {
      const qx = Math.abs(x - w / 2) - (w / 2 - r);
      const qy = Math.abs(y - h / 2) - (h / 2 - r);
      d = r - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
    }
    for (const k of holes) d = Math.min(d, Math.hypot(x - k.x, y - k.y) - k.r);
    return d;
  };
}

export function buildMesh(field: HeightField, o: HeightmapOptions): Mesh {
  const { cols, rows, data } = field;
  const n = cols * rows;
  const dx = o.widthMM / (cols - 1);
  const dy = o.heightMM / (rows - 1);
  const inside = makeInsideField(o);
  const EPS = 1e-6;

  const f = new Float64Array(n);
  const z = new Float64Array(n);
  const soft = Math.max(dx, dy) * 1.5;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const g = j * cols + i;
      const d = inside(i * dx, j * dy);
      f[g] = Math.abs(d) < EPS ? 0 : d;
      // Flip rows: image row 0 is the top, mesh y=0 is the bottom.
      let v = data[(rows - 1 - j) * cols + i];
      if (o.borderMM > 0) {
        const k = Math.min(1, Math.max(0, (o.borderMM + soft - d) / soft));
        v = v * (1 - k) + k;
      }
      z[g] = o.baseMM + Math.min(1, Math.max(0, v)) * o.reliefMM;
    }
  }

  // Top vertices, created on demand.
  const pos: number[] = [];
  const gridVert = new Int32Array(n).fill(-1);
  const cutVert = new Map<number, number>();
  const point = (g: number) => {
    if (gridVert[g] < 0) {
      gridVert[g] = pos.length / 3;
      pos.push((g % cols) * dx, Math.floor(g / cols) * dy, z[g]);
    }
    return gridVert[g];
  };
  const cut = (a: number, b: number) => {
    // Always interpolate from the inside point, so both triangles sharing the edge agree.
    const [p, q] = f[a] >= 0 ? [a, b] : [b, a];
    const t = f[p] / (f[p] - f[q]);
    if (t < 0.02) return point(p); // avoid slivers
    const key = Math.min(a, b) * n + Math.max(a, b);
    let v = cutVert.get(key);
    if (v === undefined) {
      v = pos.length / 3;
      const px = (p % cols) * dx, py = Math.floor(p / cols) * dy;
      const qx = (q % cols) * dx, qy = Math.floor(q / cols) * dy;
      pos.push(px + (qx - px) * t, py + (qy - py) * t, z[p] + (z[q] - z[p]) * t);
      cutVert.set(key, v);
    }
    return v;
  };

  const top: number[] = [];
  const tri = (a: number, b: number, c: number) => {
    if (a !== b && b !== c && a !== c) top.push(a, b, c);
  };
  const poly: number[] = [];
  const clip = (a: number, b: number, c: number) => {
    const ia = f[a] >= 0, ib = f[b] >= 0, ic = f[c] >= 0;
    if (ia && ib && ic) return tri(point(a), point(b), point(c));
    if (!ia && !ib && !ic) return;
    poly.length = 0;
    const ring = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const p = ring[k], q = ring[(k + 1) % 3];
      if (f[p] >= 0) poly.push(point(p));
      if (f[p] >= 0 !== f[q] >= 0) poly.push(cut(p, q));
    }
    for (let k = 1; k + 1 < poly.length; k++) tri(poly[0], poly[k], poly[k + 1]);
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      clip(a, b, d);
      clip(a, d, c);
    }
  }
  if (top.length === 0) throw new Error('These settings leave nothing to print. Try a larger size.');

  const count = pos.length / 3;
  const vertices = new Float32Array(count * 6);
  vertices.set(pos);
  for (let v = 0; v < count; v++) {
    vertices[(count + v) * 3] = pos[v * 3];
    vertices[(count + v) * 3 + 1] = pos[v * 3 + 1];
  }

  // Directed top edges with no opposite are the outline: wall them.
  const edges = new Set<number>();
  const id = (a: number, b: number) => a * count + b;
  for (let t = 0; t < top.length; t += 3) {
    edges.add(id(top[t], top[t + 1]));
    edges.add(id(top[t + 1], top[t + 2]));
    edges.add(id(top[t + 2], top[t]));
  }
  const walls: number[] = [];
  for (const e of edges) {
    const b = e % count, a = (e - b) / count;
    if (edges.has(id(b, a))) continue;
    walls.push(b, a, a + count, b, a + count, b + count);
  }

  const indices = new Uint32Array(top.length * 2 + walls.length);
  indices.set(top);
  for (let t = 0, k = top.length; t < top.length; t += 3) {
    indices[k++] = top[t] + count;
    indices[k++] = top[t + 2] + count;
    indices[k++] = top[t + 1] + count;
  }
  indices.set(walls, top.length * 2);

  return { vertices, indices, normals: computeNormals(vertices, indices) };
}

export function computeNormals(v: Float32Array, idx: Uint32Array): Float32Array {
  const out = new Float32Array(v.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const p of [a, b, c]) {
      out[p] += nx;
      out[p + 1] += ny;
      out[p + 2] += nz;
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l;
    out[i + 1] /= l;
    out[i + 2] /= l;
  }
  return out;
}

/** Enclosed volume in cm³. Positive only when the faces point outwards. */
export function meshVolumeCM3({ vertices: v, indices: idx }: Mesh): number {
  let sum = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    sum +=
      v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) -
      v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) +
      v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return sum / 6000;
}
