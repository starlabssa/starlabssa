'use client';

/**
 * STAR Labs Modeler — Studio
 *
 *   - heightmap templates: the visitor's image becomes a relief.
 *   - vase templates: shaped by sliders only.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Template, ParamSchema } from '@/lib/modeler/templates';
import { buildMesh, gridSize, meshVolumeCM3, type HeightmapOptions, type Mesh } from '@/lib/modeler/heightmap';
import { DEFAULT_ADJUST, imageToField, type ImageAdjust } from '@/lib/modeler/image';
import { estimateDepth } from '@/lib/modeler/depth';
import { buildVaseMesh, type VaseOptions } from '@/lib/modeler/vase';
import { meshToSTL, downloadSTL } from '@/lib/modeler/stl';

const NAVY = '#0a1628';
/** Longest side kept from an upload; far above the finest print grid. */
const MAX_SOURCE_PX = 1600;

export default function ModelerStudio({ template }: { template: Template }) {
  // key: switching template starts from that template's defaults.
  return template.kind === 'vase' ? (
    <VaseStudio key={template.id} template={template} />
  ) : (
    <HeightmapStudio key={template.id} template={template} />
  );
}

/* ────────── Image studio ────────── */

type Depth =
  | { state: 'off' }
  | { state: 'loading'; percent: number }
  | { state: 'on'; canvas: HTMLCanvasElement };

function HeightmapStudio({ template }: { template: Extract<Template, { kind: 'heightmap' }> }) {
  const lithophane = template.id === 'portrait';
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [previewURL, setPreviewURL] = useState<string | null>(null);
  const [params, setParams] = useState<HeightmapOptions>(template.defaults);
  const [adjust, setAdjust] = useState<ImageAdjust>(DEFAULT_ADJUST);
  const [depth, setDepth] = useState<Depth>({ state: 'off' });
  const [backlit, setBacklit] = useState(lithophane);
  const [mesh, setMesh] = useState<Mesh | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imageId = useRef(0);

  const canvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useScene(canvasRef, !!image);

  const source = useMemo(() => {
    if (!image || depth.state !== 'on') return image;
    // Depth sets the form; a little of the photo on top keeps surface detail.
    const c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(depth.canvas, 0, 0, c.width, c.height);
    ctx.globalAlpha = 0.3;
    ctx.drawImage(image, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(image, 0, 0);
    return c;
  }, [image, depth]);

  useEffect(() => {
    if (!source) return;
    setGenerating(true);
    const t = setTimeout(() => {
      try {
        const { cols, rows } = gridSize(params);
        const invert = params.invert && depth.state !== 'on';
        const field = imageToField(source, cols, rows, params.widthMM / params.heightMM, adjust, invert);
        setMesh(buildMesh(field, params));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not build the model.');
      } finally {
        setGenerating(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [source, params, adjust, depth.state]);

  useEffect(() => {
    if (mesh) sceneRef.current?.update(mesh, backlit ? params : null);
    // params only matters together with the mesh it produced
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesh, backlit, sceneRef]);

  const onFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file: JPEG, PNG, or WebP.');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, MAX_SOURCE_PX / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      imageId.current++;
      setImage(c);
      setPreviewURL(c.toDataURL());
      setDepth({ state: 'off' });
      setAdjust((a) => ({ ...a, zoom: 1, panX: 0, panY: 0 }));
      setError(null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError('That image could not be opened. Try saving it as JPEG or PNG.');
    };
    img.src = url;
  }, []);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onFile(file);
  };
  const drop = {
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files?.[0];
      if (file) onFile(file);
    },
  };

  const toggleDepth = async () => {
    if (depth.state === 'on') return setDepth({ state: 'off' });
    if (depth.state === 'loading' || !previewURL) return;
    const id = imageId.current;
    setError(null);
    setDepth({ state: 'loading', percent: 0 });
    try {
      const canvas = await estimateDepth(previewURL, (percent) => {
        if (id === imageId.current) setDepth({ state: 'loading', percent });
      });
      if (id === imageId.current) setDepth({ state: 'on', canvas });
    } catch {
      if (id === imageId.current) {
        setDepth({ state: 'off' });
        setError('AI depth could not load. Check your connection and try again.');
      }
    }
  };

  const setParam = (key: string, v: number) =>
    setParams((p) => ({ ...p, [key]: v, ...(key === 'widthMM' && template.lockAspect ? { heightMM: v } : {}) }));
  const tweak = (patch: Partial<ImageAdjust>) => setAdjust((a) => ({ ...a, ...patch }));
  const crop = Math.abs((image ? image.width / image.height : 1) - params.widthMM / params.heightMM) > 0.01 || adjust.zoom > 1;

  return (
    <StudioLayout
      template={template}
      mesh={mesh}
      generating={generating}
      error={image ? error : null}
      canvasRef={canvasRef}
      dropProps={drop}
      empty={
        image ? null : (
          <div className="max-w-md text-center">
            <div className="mb-8 inline-flex items-center justify-center w-16 h-16 border border-neutral-300 bg-white">
              <UploadIcon />
            </div>
            <h2 className="font-serif text-2xl text-black mb-3">Begin with an image</h2>
            <p className="text-neutral-600 mb-8 leading-relaxed">
              Drop a photo here, or choose one from your device. Faces, logos, and calligraphy with
              strong contrast print best.
            </p>
            <label className="inline-block px-6 py-3 bg-black text-white text-sm font-mono uppercase tracking-wider cursor-pointer hover:bg-neutral-800 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#0a1628]">
              <input type="file" accept="image/*" onChange={onPick} className="sr-only" />
              Choose image
            </label>
            {error && <p role="alert" className="mt-6 text-sm text-red-700">{error}</p>}
          </div>
        )
      }
      overlay={
        previewURL && (
          <label className="absolute top-4 left-4 w-20 h-20 border border-neutral-300 bg-white overflow-hidden z-10 cursor-pointer focus-within:outline-2 focus-within:outline-[#0a1628]">
            <input type="file" accept="image/*" onChange={onPick} className="sr-only" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewURL} alt="Your image" className="w-full h-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-black/75 text-white text-center text-[10px] font-mono uppercase tracking-wider py-1">
              Replace
            </span>
          </label>
        )
      }
    >
      {image && (
        <Section title="Image">
          {!lithophane && (
            <div>
              <Toggle
                label={depth.state === 'loading' ? `Loading AI depth… ${depth.percent}%` : 'AI depth'}
                on={depth.state !== 'off'}
                onClick={toggleDepth}
                hint="Shapes the relief from what is near and far in the photo. Best for people, animals, and objects. Runs on your device; first use downloads about 27 MB."
              />
            </div>
          )}
          {depth.state !== 'on' && !lithophane && (
            <Toggle
              label="Logo mode"
              on={adjust.logo}
              onClick={() => tweak({ logo: !adjust.logo })}
              hint="Two clean levels instead of shading, for logos, line art, and calligraphy."
            />
          )}
          {adjust.logo && depth.state !== 'on' ? (
            <Slider label="Cut-off" value={adjust.threshold} min={0.05} max={0.95} step={0.05} digits={2} onChange={(threshold) => tweak({ threshold })} />
          ) : (
            <Slider label="Contrast" value={adjust.contrast} min={0.5} max={2} step={0.1} digits={1} onChange={(contrast) => tweak({ contrast })} />
          )}
          <Slider label="Smoothing" value={adjust.smooth} min={0} max={6} step={1} onChange={(smooth) => tweak({ smooth })} hint="Raise it if the surface looks noisy." />
          {depth.state !== 'on' && (
            <Toggle
              label="Dark areas raised"
              on={params.invert}
              onClick={() => setParams((p) => ({ ...p, invert: !p.invert }))}
              hint={lithophane ? 'Keep this on for a lithophane.' : undefined}
            />
          )}
        </Section>
      )}
      {image && (
        <Section title="Crop">
          <Slider label="Zoom" value={adjust.zoom} min={1} max={4} step={0.1} digits={1} unit="×" onChange={(zoom) => tweak({ zoom })} />
          {crop && (
            <>
              <Slider label="Left – right" value={adjust.panX} min={-1} max={1} step={0.05} digits={2} onChange={(panX) => tweak({ panX })} />
              <Slider label="Up – down" value={adjust.panY} min={-1} max={1} step={0.05} digits={2} onChange={(panY) => tweak({ panY })} />
            </>
          )}
        </Section>
      )}
      {template.defaults.shape.kind === 'rounded' && !lithophane && image && (
        <Section title="Text">
          <label className="block">
            <span className="font-mono text-[11px] uppercase tracking-wider text-black">Name or short line</span>
            <input
              type="text"
              dir="auto"
              maxLength={24}
              value={adjust.text}
              onChange={(e) => tweak({ text: e.target.value })}
              placeholder="Faisal / فيصل"
              className="mt-2 w-full border border-neutral-300 px-3 py-2 text-sm text-black placeholder-neutral-500 focus:outline-none focus:border-[#0a1628]"
            />
          </label>
        </Section>
      )}
      <Section title="Object">
        <ParamList params={template.adjustableParams} values={params} onChange={setParam} />
        {lithophane && (
          <Toggle label="Preview with backlight" on={backlit} onClick={() => setBacklit((b) => !b)} hint="Shows how it looks held against a light." />
        )}
      </Section>
    </StudioLayout>
  );
}

/* ────────── Vase studio ────────── */

function VaseStudio({ template }: { template: Extract<Template, { kind: 'vase' }> }) {
  const [params, setParams] = useState<VaseOptions>(template.defaults);
  const canvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useScene(canvasRef, true);
  const mesh = useMemo(() => buildVaseMesh(params), [params]);

  useEffect(() => {
    sceneRef.current?.update(mesh, null);
  }, [mesh, sceneRef]);

  return (
    <StudioLayout template={template} mesh={mesh} generating={false} error={null} canvasRef={canvasRef}>
      <Section title="Shape">
        <ParamList
          params={template.adjustableParams}
          values={params}
          onChange={(key, v) => setParams((p) => ({ ...p, [key]: v }))}
        />
      </Section>
    </StudioLayout>
  );
}

/* ────────── Layout ────────── */

function StudioLayout({
  template,
  mesh,
  generating,
  error,
  canvasRef,
  dropProps,
  empty,
  overlay,
  children,
}: {
  template: Template;
  mesh: Mesh | null;
  generating: boolean;
  error: string | null;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  dropProps?: React.HTMLAttributes<HTMLDivElement>;
  empty?: React.ReactNode;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}) {
  const stats = useMemo(() => {
    if (!mesh) return null;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < mesh.vertices.length; i++) {
      const v = mesh.vertices[i], k = i % 3;
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
    const size = max.map((v, k) => (v - min[k]).toFixed(1)).join(' × ');
    return {
      size: `${size} mm`,
      grams: `${(meshVolumeCM3(mesh) * 1.24).toFixed(0)} g`, // solid PLA, 1.24 g/cm³
      file: `${((84 + (mesh.indices.length / 3) * 50) / 1e6).toFixed(1)} MB`,
    };
  }, [mesh]);

  const quote = `mailto:starlabs.ksa@gmail.com?subject=${encodeURIComponent(`Print request: ${template.name}`)}&body=${encodeURIComponent(
    `Hello STAR Labs,\n\nPlease quote printing this ${template.name.toLowerCase()} (${stats?.size ?? ''}).\nI have attached the STL file.\n\nQuantity:\nColour:\nCity:\n`,
  )}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] bg-white">
      <div
        {...dropProps}
        className="relative h-[55vh] min-h-[340px] lg:h-[calc(100vh-112px)] lg:sticky lg:top-[69px] lg:border-r border-b lg:border-b-0 border-neutral-200"
      >
        {empty ? (
          <div className="h-full flex items-center justify-center p-6 lg:p-12">{empty}</div>
        ) : (
          <>
            <div ref={canvasRef} className="absolute inset-0" />
            {overlay}
            <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
              <span className="font-mono text-[11px] text-neutral-700 bg-white/90 px-2 py-1" aria-live="polite">
                {generating ? 'Building model…' : 'Drag to turn, scroll to zoom'}
              </span>
              {error && (
                <span role="alert" className="text-sm text-red-700 bg-white px-3 py-2 border border-red-200">
                  {error}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      <aside className="p-6 lg:p-8">
        <div className="mb-8">
          <h1 className="font-serif text-2xl text-black mb-2">{template.name}</h1>
          <p className="text-sm text-neutral-600 leading-relaxed">{template.tagline}</p>
        </div>
        {children}
        <div className="pt-6 border-t border-neutral-200">
          {stats && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 mb-5 font-mono text-[11px] text-neutral-600 tabular-nums">
              <dt>Size</dt>
              <dd className="text-right text-black">{stats.size}</dd>
              <dt>Plastic, if solid</dt>
              <dd className="text-right text-black">{stats.grams}</dd>
              <dt>File</dt>
              <dd className="text-right text-black">{stats.file}</dd>
            </dl>
          )}
          <button
            type="button"
            disabled={!mesh || generating}
            onClick={() => mesh && downloadSTL(meshToSTL(mesh), `starlabs-${template.id}`)}
            className="w-full py-3 bg-black text-white font-mono text-xs uppercase tracking-[0.2em] disabled:bg-neutral-200 disabled:text-neutral-500 hover:bg-neutral-800 transition-colors"
          >
            {generating ? 'Building…' : 'Download STL'}
          </button>
          <p className="text-xs text-neutral-600 mt-3 leading-relaxed">
            Free for personal use. Your image never leaves this device.
          </p>
          {mesh && (
            <p className="text-xs text-neutral-600 mt-3 leading-relaxed">
              No printer?{' '}
              <a href={quote} className="text-[#0a1628] underline underline-offset-2 hover:no-underline">
                Email us the STL for a print quote
              </a>
              .
            </p>
          )}
        </div>
        <div className="mt-8 pt-6 border-t border-neutral-200">
          <h2 className="font-serif text-lg text-black mb-3">Print notes</h2>
          <p className="text-xs text-neutral-700 mb-3 leading-relaxed">{template.printOrientation}</p>
          <ul className="list-disc pl-4 space-y-1.5 text-xs text-neutral-600 leading-relaxed">
            {template.printingTips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

/* ────────── Shared Three.js scene hook ────────── */

type SceneAPI = { cleanup: () => void; update: (mesh: Mesh, backlit: { baseMM: number; reliefMM: number } | null) => void };

function useScene(
  containerRef: React.RefObject<HTMLDivElement | null>,
  ready: boolean,
): React.MutableRefObject<SceneAPI | null> {
  const sceneRef = useRef<SceneAPI | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!containerRef.current) return;
    if (sceneRef.current) return;

    const container = containerRef.current;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0xffffff, 1);
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
    camera.position.set(120, 120, 180);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    };

    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-120, 60, -60);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xd8e0ec, 0.7);
    fill.position.set(80, 90, 80);
    scene.add(fill);

    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: 0xf1f3f6, roughness: 0.9, metalness: 0 }),
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = -0.5;
    scene.add(plate);

    const grid = new THREE.GridHelper(400, 40, 0xb8c0cc, 0xd5dae2);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.6;
    grid.position.y = -0.49;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 30, 0);

    let meshObj: THREE.Mesh | null = null;

    let framed = 0;

    const update: SceneAPI['update'] = (m, backlit) => {
      if (meshObj) {
        scene.remove(meshObj);
        meshObj.geometry.dispose();
        (meshObj.material as THREE.Material).dispose();
      }
      const geom = new THREE.BufferGeometry();
      // Copy: the preview is recentred, the exported mesh must not move.
      geom.setAttribute('position', new THREE.BufferAttribute(m.vertices.slice(), 3));
      geom.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      geom.setIndex(new THREE.BufferAttribute(m.indices, 1));
      geom.computeBoundingBox();
      const bbox = geom.boundingBox!;
      const cx = (bbox.max.x + bbox.min.x) / 2;
      const cy = (bbox.max.y + bbox.min.y) / 2;
      geom.translate(-cx, -cy, 0);

      let mat: THREE.Material;
      if (backlit) {
        // Light fades with thickness, as it does through white PLA.
        const col = new Float32Array(m.vertices.length);
        for (let i = 0; i < col.length; i += 3) {
          const t = Math.max(0, m.vertices[i + 2] - backlit.baseMM) / backlit.reliefMM;
          const g = Math.exp(-3 * t);
          col[i] = g;
          col[i + 1] = g * 0.93;
          col[i + 2] = g * 0.8;
        }
        geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
        mat = new THREE.MeshBasicMaterial({ vertexColors: true });
      } else {
        mat = new THREE.MeshStandardMaterial({ color: 0xc9d1dc, roughness: 0.55, metalness: 0 });
      }
      const obj = new THREE.Mesh(geom, mat);
      obj.rotation.x = -Math.PI / 2;
      scene.add(obj);
      meshObj = obj;

      const size = Math.max(
        bbox.max.x - bbox.min.x,
        bbox.max.y - bbox.min.y,
        bbox.max.z - bbox.min.z,
      );
      // Frame the object once; keep the visitor's view while they adjust it.
      if (Math.abs(size - framed) > framed * 0.25) {
        framed = size;
        const tall = bbox.max.z - bbox.min.z > size * 0.5;
        const dist = size * (tall ? 2.3 : 1.9);
        if (tall) camera.position.set(dist * 0.35, dist * 0.55, dist * 0.95);
        else camera.position.set(0, dist * 0.92, dist * 0.55);
        controls.target.set(0, tall ? size * 0.45 : 0, 0);
      }
      controls.update();
    };

    let raf = 0;
    const tick = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };

    requestAnimationFrame(() => {
      resize();
      tick();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    sceneRef.current = {
      update,
      cleanup: () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        controls.dispose();
        if (meshObj) {
          meshObj.geometry.dispose();
          (meshObj.material as THREE.Material).dispose();
        }
        renderer.dispose();
        if (renderer.domElement.parentNode) {
          renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
      },
    };

    return () => {
      sceneRef.current?.cleanup();
      sceneRef.current = null;
    };
  }, [ready, containerRef]);

  return sceneRef;
}

/* ────────── Controls ────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="py-6 border-t border-neutral-200">
      <h2 className="font-serif text-lg text-black mb-4">{title}</h2>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function ParamList({
  params,
  values,
  onChange,
}: {
  params: ParamSchema[];
  values: object;
  onChange: (key: string, v: number) => void;
}) {
  return params.map((p) => (
    <Slider
      key={p.key}
      label={p.label}
      unit={p.unit}
      min={p.min}
      max={p.max}
      step={p.step}
      digits={p.step < 1 ? 1 : 0}
      hint={p.hint}
      value={(values as Record<string, number>)[p.key]}
      onChange={(v) => onChange(p.key, v)}
    />
  ));
}

function Slider({
  label,
  unit,
  min,
  max,
  step,
  digits = 0,
  hint,
  value,
  onChange,
}: {
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  digits?: number;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between mb-2 font-mono text-[11px]">
        <span className="uppercase tracking-wider text-black">{label}</span>
        <span className="tabular-nums text-[#0a1628]">
          {value.toFixed(digits)}
          {unit && <span className="text-neutral-600 ml-1">{unit}</span>}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full cursor-pointer"
        style={{ accentColor: NAVY }}
      />
      {hint && <span className="block text-xs text-neutral-600 mt-1 leading-relaxed">{hint}</span>}
    </label>
  );
}

function Toggle({ label, on, onClick, hint }: { label: string; on: boolean; onClick: () => void; hint?: string }) {
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={onClick}
        className="w-full flex items-center justify-between gap-4 text-left"
      >
        <span className="font-mono text-[11px] uppercase tracking-wider text-black">{label}</span>
        <span className="relative shrink-0 w-10 h-5 transition-colors" style={{ backgroundColor: on ? NAVY : '#a3a3a3' }}>
          <span className={`absolute left-0 top-0.5 w-4 h-4 bg-white transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
        </span>
      </button>
      {hint && <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">{hint}</p>}
    </div>
  );
}

function UploadIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-neutral-600">
      <path d="M12 3v12m0-12l-4 4m4-4l4 4" />
      <path d="M3 17v2a2 2 0 002 2h14a2 2 0 002-2v-2" />
    </svg>
  );
}
