/**
 * STAR Labs Modeler — AI depth
 *
 * Estimates how near each part of a photo is, so relief follows the real scene
 * instead of its brightness. Runs on the visitor's device: the model (about
 * 27 MB, Apache-2.0) is downloaded once and cached; the photo is never uploaded.
 */
const MODEL = 'onnx-community/depth-anything-v2-small';

type Estimator = (input: string) => Promise<{ depth: { width: number; height: number; data: ArrayLike<number> } }>;
let loading: Promise<Estimator> | null = null;

export async function estimateDepth(
  imageURL: string,
  onProgress: (percent: number) => void,
): Promise<HTMLCanvasElement> {
  loading ??= (async () => {
    const { pipeline } = await import('@huggingface/transformers');
    return (await pipeline('depth-estimation', MODEL, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (p: { status: string; file?: string; progress?: number }) => {
        if (p.status === 'progress' && p.file?.endsWith('.onnx')) onProgress(Math.round(p.progress ?? 0));
      },
    })) as unknown as Estimator;
  })();
  let run: Estimator;
  try {
    run = await loading;
  } catch (e) {
    loading = null; // let the visitor retry
    throw e;
  }
  onProgress(100);
  const { depth } = await run(imageURL);
  const canvas = document.createElement('canvas');
  canvas.width = depth.width;
  canvas.height = depth.height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(depth.width, depth.height);
  for (let i = 0; i < depth.width * depth.height; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = depth.data[i];
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
