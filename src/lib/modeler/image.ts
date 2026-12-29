/**
 * STAR Labs Modeler — image → height field
 *
 * Crops to the product's shape (never stretches), levels, smooths, and adds text.
 * `toneToField` is pure so it can be tested without a browser.
 */
import type { HeightField } from './heightmap';

export type ImageAdjust = {
  zoom: number;
  /** Crop position, -1…1 across the spare image. */
  panX: number;
  panY: number;
  autoLevels: boolean;
  /** 0.5…2, 1 = unchanged. */
  contrast: number;
  /** Smoothing radius in grid points. */
  smooth: number;
  /** Two flat levels instead of a gradient: logos, calligraphy, line art. */
  logo: boolean;
  threshold: number;
  text: string;
};

export const DEFAULT_ADJUST: ImageAdjust = {
  zoom: 1,
  panX: 0,
  panY: 0,
  autoLevels: true,
  contrast: 1,
  smooth: 1,
  logo: false,
  threshold: 0.5,
  text: '',
};

/** Share of the height taken by the text strip. */
const TEXT_BAND = 0.19;

type Source = CanvasImageSource & { width: number; height: number };

/** Source rectangle that fills a target of the given aspect ratio, without stretching. */
export function coverCrop(sw: number, sh: number, aspect: number, a: Pick<ImageAdjust, 'zoom' | 'panX' | 'panY'>) {
  let w = sw, h = sw / aspect;
  if (h > sh) {
    h = sh;
    w = sh * aspect;
  }
  w /= Math.max(1, a.zoom);
  h /= Math.max(1, a.zoom);
  return {
    x: ((sw - w) / 2) * (1 + a.panX),
    y: ((sh - h) / 2) * (1 + a.panY),
    w,
    h,
  };
}

function boxBlur(src: Float32Array, cols: number, rows: number, r: number): Float32Array {
  const pass = (input: Float32Array, len: number, lines: number, step: number, jump: number) => {
    const out = new Float32Array(input.length);
    for (let l = 0; l < lines; l++) {
      const o = l * jump;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += input[o + Math.min(len - 1, Math.max(0, k)) * step];
      for (let i = 0; i < len; i++) {
        out[o + i * step] = sum / (2 * r + 1);
        sum += input[o + Math.min(len - 1, i + r + 1) * step] - input[o + Math.max(0, i - r) * step];
      }
    }
    return out;
  };
  let d = src;
  for (let k = 0; k < 2; k++) d = pass(pass(d, cols, rows, 1, cols), rows, cols, cols, 1);
  return d;
}

export function toneToField(
  lum: Float32Array,
  alpha: Float32Array,
  cols: number,
  rows: number,
  a: ImageAdjust,
  invert: boolean,
): HeightField {
  let lo = 0, hi = 1;
  if (a.autoLevels) {
    // Stretch the 1st–99th percentile of visible pixels to the full range.
    const hist = new Uint32Array(256);
    let total = 0;
    for (let i = 0; i < lum.length; i++) {
      if (alpha[i] < 0.5) continue;
      hist[Math.min(255, Math.max(0, Math.round(lum[i] * 255)))]++;
      total++;
    }
    const at = (q: number) => {
      let seen = 0;
      for (let b = 0; b < 256; b++) if ((seen += hist[b]) > total * q) return b / 255;
      return 1;
    };
    if (total > 0) {
      lo = at(0.01);
      hi = at(0.99);
    }
    if (hi - lo < 0.02) {
      lo = 0;
      hi = 1;
    }
  }
  let out = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    let v = Math.min(1, Math.max(0, (lum[i] - lo) / (hi - lo)));
    v = a.logo ? (v > a.threshold ? 1 : 0) : Math.min(1, Math.max(0, (v - 0.5) * a.contrast + 0.5));
    // Transparent areas are always floor level, inverted or not.
    out[i] = (invert ? 1 - v : v) * alpha[i];
  }
  const r = Math.round(a.smooth);
  if (r > 0) out = boxBlur(out, cols, rows, r) as Float32Array<ArrayBuffer>;
  return { cols, rows, data: out };
}

export function imageToField(
  image: Source,
  cols: number,
  rows: number,
  aspect: number,
  a: ImageAdjust,
  invert: boolean,
): HeightField {
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Your browser could not read the image.');
  ctx.imageSmoothingQuality = 'high';
  const c = coverCrop(image.width, image.height, aspect, a);
  ctx.drawImage(image, c.x, c.y, c.w, c.h, 0, 0, cols, rows);
  const px = ctx.getImageData(0, 0, cols, rows).data;
  const lum = new Float32Array(cols * rows);
  const alpha = new Float32Array(cols * rows);
  for (let i = 0; i < lum.length; i++) {
    lum[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
    alpha[i] = px[i * 4 + 3] / 255;
  }
  const field = toneToField(lum, alpha, cols, rows, a, invert);

  const text = a.text.trim();
  if (text) {
    const top = Math.round(rows * (1 - TEXT_BAND));
    const bandH = rows - top;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cols, rows);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let size = bandH * 0.52;
    const font = (s: number) => `700 ${s}px system-ui, "Segoe UI", Tahoma, Arial, sans-serif`;
    ctx.font = font(size);
    const room = cols * 0.84;
    const w = ctx.measureText(text).width;
    if (w > room) size *= room / w;
    ctx.font = font(size);
    // Centre the ink itself: Arabic letters reach much further below the line than Latin ones.
    // A little above the middle, because the rim covers the bottom edge.
    const m = ctx.measureText(text);
    ctx.fillText(text, cols / 2, top + bandH * 0.44 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const tp = ctx.getImageData(0, top, cols, bandH).data;
    for (let k = 0; k < cols * bandH; k++) field.data[top * cols + k] = tp[k * 4] / 255;
  }
  return field;
}
