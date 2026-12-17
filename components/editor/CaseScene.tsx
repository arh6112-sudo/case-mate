'use client';
/**
 * Visual rendering of the engine output. This component never builds printable geometry itself:
 * every printable surface comes from the geometry engine (worker). The only things drawn here that
 * the engine does not produce are selection proxies, "visual" (non-printed) layer previews, section
 * caps, measurement annotations and heatmap colouring, all of which are view-only.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Html, Lightformer, Line, OrbitControls, Text } from '@react-three/drei';
import type { CaseRegion, Design, ImageLayer, Layer, Selection, TextLayer } from '@/types/design';
import type { EngineResult, Part } from '@/types/engine';
import type { PhoneProfile } from '@/types/profiles';
import { DEFAULT_VIEW, type LightingPreset, type Measurement, type ViewState } from '@/store/editor';
import { makeCaseMaterial } from '@/engine/rendering/materials';
import { LIGHTING } from '@/engine/rendering/lighting';
import { registerRenderBridge } from '@/engine/rendering/bridge';
import { fontKey, fontUrl } from '@/data/fonts';
import type { CameraLayoutResult, CameraOpening } from '@/types/camera';
import { openingAt } from '@/components/panels/cameraUi';
import { componentVisible, useAssemblyView } from '@/store/assembly';

export interface CaseSceneProps {
  result: EngineResult | null;
  /** render these parts instead of the case (e.g. calibration coupons) */
  partsOverride?: Part[] | null;
  design: Design;
  phone: PhoneProfile;
  view: Partial<ViewState>;
  layerHeight: number;
  flexible: boolean;
  interactive?: boolean;
  selection?: Selection;
  hovered?: string | null;
  cameraPreset?: { name: string; nonce: number } | null;
  measurements?: Measurement[];
  onMeasure?: (m: Omit<Measurement, 'id'>) => void;
  onSelect?: (s: Selection) => void;
  onHover?: (id: string | null) => void;
  /** `gesture` identifies one drag, so the whole drag becomes a single undo step */
  onMoveLayer?: (id: string, pos: [number, number], gesture: string) => void;
  registerBridge?: boolean;
  initialView?: 'three-quarter' | 'back';
  /** camera openings (engine layout) for per-opening picking and highlighting */
  cameraLayout?: CameraLayoutResult | null;
  /** stop the render loop (canvas hidden, e.g. pure 2D workspace); manual renders (PNG, thumbnails) still work */
  paused?: boolean;
  /** rises when the browser restored the graphics context: what exists only on the graphics card is drawn again */
  epoch?: number;
  /** the renderer draws / could not be created / lost its graphics context / has it back */
  onReady?: () => void;
  onInitError?: (error: Error) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

type Props = Omit<CaseSceneProps, 'view'> & { view: ViewState };

const ACCENT = new THREE.Color('#ff7a1a');
const DIST = 440;
export const VIEW_PRESETS: Record<string, [number, number, number]> = {
  back: [0, 0, -DIST],
  front: [0, 0, DIST],
  left: [-DIST, 0, 0],
  right: [DIST, 0, 0],
  side: [DIST, 0, 0],
  top: [0, DIST, -1],
  bottom: [0, -DIST, -1],
  iso: [-0.58 * DIST, 0.58 * DIST, -0.58 * DIST],
  'three-quarter': [-0.55 * DIST, 0.22 * DIST, -0.8 * DIST],
};

function toGeometry(part: Part) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.mesh.positions, 3));
  if (part.mesh.normals) g.setAttribute('normal', new THREE.BufferAttribute(part.mesh.normals, 3));
  g.setIndex(new THREE.BufferAttribute(part.mesh.indices, 1));
  if (!part.mesh.normals) g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Signed distance from p to the phone body (rounded box; edge rounding included). Approximate, view-only. */
function phoneSDF(phone: PhoneProfile, x: number, y: number, z: number) {
  const { width: W, height: H, thickness: T, cornerRadius: R, edgeRadius: e } = phone.body;
  const qx = Math.abs(x) - (W / 2 - R), qy = Math.abs(y) - (H / 2 - R);
  const d2 = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R;
  const dz = Math.abs(z - T / 2) - T / 2;
  const a = d2 + e, b = dz + e;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - e;
}

const C_BAD = new THREE.Color('#e5484d'), C_WARN = new THREE.Color('#e8a317'), C_OK = new THREE.Color('#2fb36b'), C_NEUTRAL = new THREE.Color('#8a909c');

/** Per-vertex heatmap colours (approximate indicators, not simulation). */
function heatColors(g: THREE.BufferGeometry, mode: ViewState['heatmap'], phone: PhoneProfile, minZ: number) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (mode === 'overhang') {
      // printed back-down: build direction +Z; faces steeper than 50° from vertical facing down overhang
      const nz = nor ? nor.getZ(i) : 0;
      const onBed = z < minZ + 0.3;
      if (onBed || nz > -0.64) c.copy(C_NEUTRAL);
      else c.copy(C_WARN).lerp(C_BAD, Math.min(1, (-nz - 0.64) / 0.3));
    } else {
      const d = phoneSDF(phone, x, y, z);
      if (d < -0.02) c.copy(C_BAD);
      else if (d < 0.15) c.copy(C_WARN);
      else if (d < 0.8) c.copy(C_OK).lerp(C_NEUTRAL, (d - 0.15) / 0.65);
      else c.copy(C_NEUTRAL);
    }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  return col;
}

/** Maps a hit on the case body to the sub-region the user most likely meant. */
function regionFromHit(point: THREE.Vector3, normal: THREE.Vector3 | undefined, phone: PhoneProfile): CaseRegion {
  const n = normal ?? new THREE.Vector3(0, 0, 1);
  if (n.z < -0.6) return 'back';
  if (point.z > phone.body.thickness - 0.4) return 'lip';
  if (point.y < -phone.body.height / 2 + 1 && n.y < -0.5) return 'ports';
  return 'sidewall';
}

function isPartSelected(part: Part, sel: Selection | undefined) {
  if (!sel) return false;
  if (sel.kind === 'layer') return part.layerId === sel.id;
  if (sel.kind === 'feature') return false; // individual features are highlighted by their own overlay
  if (part.region === sel.region) return true;
  return part.role === 'body' && ['back', 'sidewall', 'lip', 'ports', 'case'].includes(sel.region);
}

function sectionPlanes(view: ViewState): THREE.Plane[] {
  if (!view.section.enabled) return [];
  const axis = new THREE.Vector3(view.section.axis === 'x' ? 1 : 0, view.section.axis === 'y' ? 1 : 0, view.section.axis === 'z' ? 1 : 0);
  // keep the side where n·p + c >= 0
  return view.section.flip ? [new THREE.Plane(axis, -view.section.pos)] : [new THREE.Plane(axis.negate(), view.section.pos)];
}

/** Multipart view of one part: its exploded offset, whether it is the selected component, see-through body for inspection. */
interface PartAssembly { offsetZ: number; selected: boolean; ghost: boolean; componentId: string | null }
const NO_ASSEMBLY: PartAssembly = { offsetZ: 0, selected: false, ghost: false, componentId: null };

function PartMesh({ part, props, explodeZ, planes, minZ, onMeasurePoint, asm = NO_ASSEMBLY }: { part: Part; props: Props; explodeZ: number; planes: THREE.Plane[]; minZ: number; onMeasurePoint: (p: THREE.Vector3) => void; asm?: PartAssembly }) {
  const { design, view, layerHeight, flexible, interactive, selection, hovered, onSelect, onHover } = props;
  const geometry = useMemo(() => toGeometry(part), [part]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const isPhone = part.role === 'phone';
  const isHelper = part.role === 'helper';
  const layer = part.layerId ? design.layers.find((l) => l.id === part.layerId) : undefined;
  const opacity = layer?.type === 'image' ? layer.opacity : 1;
  const heat = !isPhone && !isHelper && view.heatmap !== 'none';

  useEffect(() => {
    if (!heat) { geometry.deleteAttribute('color'); return; }
    geometry.setAttribute('color', new THREE.BufferAttribute(heatColors(geometry, view.heatmap, props.phone, minZ), 3));
  }, [geometry, heat, view.heatmap, props.phone, minZ]);

  const material = useMemo(() => {
    let m: THREE.Material;
    if (isPhone) {
      m = new THREE.MeshPhysicalMaterial({ color: '#1c1e23', roughness: 0.34, metalness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#9aa4b8'), envMapIntensity: 1.15, wireframe: view.wireframe,
        transparent: view.ghostPhone, opacity: view.ghostPhone ? 0.28 : 1, depthWrite: !view.ghostPhone });
    } else if (isHelper) {
      m = new THREE.MeshStandardMaterial({ color: part.color, transparent: true, opacity: 0.32, depthWrite: false, emissive: part.color, emissiveIntensity: 0.35, wireframe: view.wireframe });
    } else if (heat) {
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, wireframe: view.wireframe });
    } else {
      const cm = makeCaseMaterial(part.color, design.appearance.finish, {
        layerLines: view.printPreview || design.appearance.layerLines ? layerHeight : 0,
        flexible,
        wireframe: view.wireframe,
      });
      if (opacity < 1) { cm.transparent = true; cm.opacity = Math.max(0.15, opacity); }
      if (asm.ghost) { cm.transparent = true; cm.opacity = 0.3; cm.depthWrite = false; }
      m = cm;
    }
    m.clippingPlanes = planes.length ? planes : null;
    if (planes.length && !isHelper) m.side = THREE.FrontSide;
    return m;
  }, [isPhone, isHelper, heat, part.color, design.appearance.finish, design.appearance.layerLines, view.printPreview, view.wireframe, view.ghostPhone, layerHeight, flexible, opacity, planes, asm.ghost]);
  useEffect(() => () => material.dispose(), [material]);

  // cut caps: the inside of a sectioned solid is drawn in a flat colour, so the section reads as material
  const capMaterial = useMemo(() => (planes.length && !isHelper ? new THREE.MeshBasicMaterial({ color: isPhone ? '#3a3d45' : '#ff9a4a', side: THREE.BackSide, clippingPlanes: planes }) : null), [planes, isHelper, isPhone]);
  useEffect(() => () => capMaterial?.dispose(), [capMaterial]);

  const selected = asm.componentId ? asm.selected : isPartSelected(part, selection);
  const isHovered = hovered === part.id;
  useEffect(() => {
    if (!(material instanceof THREE.MeshStandardMaterial) || isHelper || heat) return;
    material.emissive.copy(selected || isHovered ? ACCENT : new THREE.Color(0, 0, 0));
    material.emissiveIntensity = selected ? 0.16 : isHovered ? 0.09 : 0;
  }, [material, selected, isHovered, isHelper, heat]);

  const pickable = interactive && (!isPhone || view.measure);
  return (
    <group position={[0, 0, isPhone ? explodeZ : asm.offsetZ]}>
      <mesh
        geometry={geometry}
        material={material}
        castShadow={!isHelper}
        receiveShadow
        renderOrder={isHelper ? 2 : 0}
        onPointerOver={pickable ? (e) => { e.stopPropagation(); if (!view.measure) onHover?.(part.id); document.body.style.cursor = view.measure ? 'crosshair' : 'pointer'; } : undefined}
        onPointerOut={pickable ? () => { onHover?.(null); document.body.style.cursor = ''; } : undefined}
        onClick={pickable ? (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 4) return; // was an orbit drag
          if (view.measure) { onMeasurePoint(e.point.clone()); return; }
          // multipart: a separate component is selected as a whole (customised in the Parts panel)
          if (asm.componentId && asm.componentId !== 'main-body') { useAssemblyView.getState().set({ selected: asm.componentId }); return; }
          if (asm.componentId === 'main-body') useAssemblyView.getState().set({ selected: 'main-body' });
          const openings = props.cameraLayout?.openings ?? [];
          const facesBack = (e.face?.normal?.z ?? 0) < -0.6 || part.region === 'camera';
          const hitOpening = openings.length && facesBack && !part.layerId ? openingAt([-e.point.x, e.point.y], openings, part.region === 'camera' ? 4 : 1.5) : null;
          if (hitOpening) onSelect?.({ kind: 'feature', id: hitOpening.id });
          else if (part.layerId) onSelect?.({ kind: 'layer', id: part.layerId });
          else if (part.role === 'body') onSelect?.({ kind: 'region', region: regionFromHit(e.point, e.face?.normal, props.phone) });
          else if (part.region) onSelect?.({ kind: 'region', region: part.region });
        } : undefined}
      />
      {capMaterial && <mesh geometry={geometry} material={capMaterial} renderOrder={1} />}
    </group>
  );
}

// ---------- Layer proxies: selection, dragging and visual-only previews on the back surface ----------

function layerSize(layer: Layer): [number, number] {
  if (layer.type === 'shape') return layer.shape === 'circle' ? [layer.width, layer.width] : [layer.width, layer.shape === 'line' ? Math.max(1, layer.stroke) : layer.height];
  if (layer.type === 'qr') return [layer.size, layer.size];
  if (layer.type === 'image') {
    const c = layer.crop;
    const w = layer.raster.w * (1 - c.left - c.right);
    const h = layer.raster.h * (1 - c.top - c.bottom);
    return [layer.width, layer.width * (h / Math.max(1, w))];
  }
  const lines = layer.text.split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const w = longest * (layer.size * 0.62 + layer.letterSpacing);
  const h = lines.length * layer.size * layer.lineSpacing;
  return layer.orientation === 'vertical' ? [layer.size * 1.1, longest * layer.size * 1.05] : [Math.max(layer.size, w), Math.max(layer.size, h)];
}

function ImageVisual({ layer, size }: { layer: ImageLayer; size: [number, number] }) {
  const invalidate = useThree((s) => s.invalidate);
  const texture = useMemo(() => {
    const t = new THREE.TextureLoader().load(layer.preview, () => invalidate());
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [layer.preview, invalidate]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[0, 0, 0.02]}>
      <planeGeometry args={size} />
      <meshStandardMaterial map={texture} transparent opacity={layer.opacity} roughness={0.6} depthWrite={false} />
    </mesh>
  );
}

function TextVisual({ layer }: { layer: TextLayer }) {
  return (
    <Text
      font={fontUrl(fontKey(layer.fontId, layer.weight))}
      fontSize={layer.size}
      letterSpacing={layer.letterSpacing / Math.max(1, layer.size)}
      lineHeight={layer.lineSpacing}
      textAlign={layer.align}
      anchorX="center"
      anchorY="middle"
      color={layer.color}
      position={[0, 0, 0.03]}
      rotation={[0, 0, layer.orientation === 'vertical' ? -Math.PI / 2 : 0]}
    >
      {layer.text}
    </Text>
  );
}

function LayerProxy({ layer, props, backZ }: { layer: Layer; props: Props; backZ: number }) {
  const { interactive, selection, hovered, onSelect, onHover, onMoveLayer } = props;
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const drag = useRef<{ offset: [number, number]; plane: THREE.Plane; gesture: string } | null>(null);
  const size = layerSize(layer);
  const selected = selection?.kind === 'layer' && selection.id === layer.id;
  const isHovered = hovered === `proxy:${layer.id}`;
  const lift = (layer.mode === 'emboss' ? layer.depth : 0) + 0.08;
  const [w, h] = size;
  const outline = useMemo(() => [[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], [-w / 2, -h / 2, 0]] as [number, number, number][], [w, h]);

  if (!layer.visible) return null;
  const hit = new THREE.Vector3();
  return (
    <group position={[layer.position[0], layer.position[1], lift]} rotation={[0, 0, (layer.rotation * Math.PI) / 180]}>
      {layer.mode === 'visual' && (layer.type === 'image' ? <ImageVisual layer={layer} size={size} /> : layer.type === 'text' ? <TextVisual layer={layer} /> : null)}
      {interactive && !props.view.measure && (
        <mesh
          onPointerOver={(e) => { e.stopPropagation(); onHover?.(`proxy:${layer.id}`); document.body.style.cursor = layer.locked ? 'pointer' : 'grab'; }}
          onPointerOut={() => { onHover?.(null); document.body.style.cursor = ''; }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onSelect?.({ kind: 'layer', id: layer.id });
            if (layer.locked || !onMoveLayer) return;
            const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), backZ);
            if (!e.ray.intersectPlane(plane, hit)) return;
            drag.current = { plane, offset: [-hit.x - layer.position[0], hit.y - layer.position[1]], gesture: Math.random().toString(36).slice(2, 9) };
            (e.target as Element).setPointerCapture?.(e.pointerId);
            if (controls) controls.enabled = false; // dragging a layer never orbits the camera
            document.body.style.cursor = 'grabbing';
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !e.ray.intersectPlane(d.plane, hit)) return;
            const u = Math.round((-hit.x - d.offset[0]) * 10) / 10;
            const v = Math.round((hit.y - d.offset[1]) * 10) / 10;
            onMoveLayer?.(layer.id, [u, v], d.gesture);
          }}
          onPointerUp={(e) => {
            if (!drag.current) return;
            drag.current = null;
            (e.target as Element).releasePointerCapture?.(e.pointerId);
            if (controls) controls.enabled = true;
            document.body.style.cursor = 'grab';
          }}
        >
          <planeGeometry args={[w + 2, h + 2]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {interactive && (selected || isHovered) && (
        <Line points={outline} color={selected ? '#ff7a1a' : '#9aa3b5'} lineWidth={1.4} dashed={!selected} dashSize={2} gapSize={1.4} position={[0, 0, 0.05]} />
      )}
    </group>
  );
}

// ---------- Camera openings: per-opening picking and highlight (view-only; outlines are the engine's cut outlines) ----------

function OpeningProxy({ o, z, props, conflicted }: { o: CameraOpening; z: number; props: Props; conflicted: boolean }) {
  const { selection, hovered, onSelect, onHover, interactive, view } = props;
  const selected = selection?.kind === 'feature' && selection.id === o.id;
  const isHovered = hovered === o.id;
  const pts = useMemo(() => {
    const p = o.outline.map(([u, v]) => [-u, v, z] as [number, number, number]);
    return p.length ? [...p, p[0]] : p;
  }, [o.outline, z]);
  const shape = useMemo(() => {
    if (o.outline.length < 3) return null;
    const s = new THREE.Shape(o.outline.map(([u, v]) => new THREE.Vector2(-u, v)));
    const g = new THREE.ShapeGeometry(s);
    g.translate(0, 0, z);
    return g;
  }, [o.outline, z]);
  useEffect(() => () => shape?.dispose(), [shape]);
  const pickable = interactive && !view.measure;
  return (
    <group>
      {shape && pickable && (
        <mesh geometry={shape}
          onPointerOver={(e) => { e.stopPropagation(); onHover?.(o.id); document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { onHover?.(null); document.body.style.cursor = ''; }}
          onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (e.delta > 4) return; onSelect?.({ kind: 'feature', id: o.id }); }}>
          <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {(selected || isHovered || conflicted) && pts.length > 1 && (
        <Line points={pts} color={selected ? '#ff7a1a' : conflicted ? '#e5484d' : '#9aa3b5'} lineWidth={selected ? 2.6 : 1.5}
          dashed={!selected && !conflicted} dashSize={1.2} gapSize={0.8} depthTest={false} renderOrder={12} />
      )}
      {selected && o.surround?.outline && o.surround.outline.length > 1 && (
        <Line points={[...o.surround.outline, o.surround.outline[0]].map(([u, v]) => [-u, v, z] as [number, number, number])} color="#ff7a1a" lineWidth={1} dashed dashSize={0.8} gapSize={0.8} depthTest={false} renderOrder={12} transparent opacity={0.7} />
      )}
    </group>
  );
}

function CameraOverlay({ props, z }: { props: Props; z: number }) {
  const layout = props.cameraLayout;
  if (!layout?.openings.length) return null;
  const errors = layout.conflicts.filter((c) => c.severity === 'error');
  const bad = new Set(errors.flatMap((c) => c.openings));
  return (
    <>
      {layout.openings.map((o) => <OpeningProxy key={o.id} o={o} z={z} props={props} conflicted={bad.has(o.id)} />)}
      {/* where each conflict is (thin wall, overlap, edge): red marker, view-only */}
      {errors.map((c) => (
        <mesh key={c.id} position={[-c.location[0], c.location[1], z]} renderOrder={13}>
          <ringGeometry args={[0.9, 1.4, 24]} />
          <meshBasicMaterial color="#e5484d" depthTest={false} side={THREE.DoubleSide} transparent opacity={0.95} />
        </mesh>
      ))}
    </>
  );
}

/** Centre of the camera region (front frame) for the enlarged camera view. */
function cameraFocus(layout: CameraLayoutResult | null | undefined, phone: PhoneProfile, z: number): THREE.Vector3 {
  const pts = layout?.openings.flatMap((o) => o.outline) ?? [];
  if (!pts.length) return new THREE.Vector3(-phone.camera.u, phone.camera.v, z);
  const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
  return new THREE.Vector3(-(Math.min(...us) + Math.max(...us)) / 2, (Math.min(...vs) + Math.max(...vs)) / 2, z);
}

// ---------- Measurements ----------

function MeasureAnnotations({ measurements, pending }: { measurements: Measurement[]; pending: THREE.Vector3 | null }) {
  return (
    <>
      {measurements.map((m) => {
        const a = new THREE.Vector3(...m.a), b = new THREE.Vector3(...m.b);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        return (
          <group key={m.id}>
            <Line points={[m.a, m.b]} color="#ff7a1a" lineWidth={2} depthTest={false} renderOrder={10} />
            {[a, b].map((p, i) => <mesh key={i} position={p} renderOrder={10}><sphereGeometry args={[0.6, 12, 12]} /><meshBasicMaterial color="#ff7a1a" depthTest={false} /></mesh>)}
            <Html position={mid} center zIndexRange={[20, 0]}>
              <div className="glass-strong whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums">{a.distanceTo(b).toFixed(2)} mm</div>
            </Html>
          </group>
        );
      })}
      {pending && <mesh position={pending} renderOrder={10}><sphereGeometry args={[0.7, 12, 12]} /><meshBasicMaterial color="#ffffff" depthTest={false} /></mesh>}
    </>
  );
}

// ---------- Camera, bridge, scene ----------

const lastCamera = { pos: null as THREE.Vector3 | null };

/**
 * Camera presets orbit around the case (spherical interpolation, so the path never cuts through the
 * model) and are driven by elapsed time, so they always complete, even at low frame rates.
 */
function CameraRig({ preset, initial, focus }: { preset?: { name: string; nonce: number } | null; initial: string; focus?: THREE.Vector3 }) {
  const { camera, invalidate } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const anim = useRef<{ from: THREE.Spherical; to: THREE.Spherical; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; fromZoom: number; toZoom: number; t: number; started?: boolean } | null>(null);
  useEffect(() => {
    // switching perspective <-> orthographic keeps the current viewpoint
    if (lastCamera.pos) camera.position.copy(lastCamera.pos);
    else camera.position.set(...VIEW_PRESETS[initial]);
    camera.lookAt(0, 0, 0);
  }, [camera, initial]);
  useEffect(() => {
    if (!preset) return;
    const fromTarget = controls?.target.clone() ?? new THREE.Vector3();
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromTarget));
    // 'camera-detail': look straight at the camera region from behind, close up
    const detail = preset.name === 'camera-detail';
    const toTarget = detail && focus ? focus.clone() : new THREE.Vector3();
    const to = new THREE.Spherical().setFromVector3(detail ? new THREE.Vector3(0, 0.001, -125) : new THREE.Vector3(...(VIEW_PRESETS[preset.name] ?? VIEW_PRESETS['three-quarter'])));
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
    const fromZoom = ortho ? (camera as THREE.OrthographicCamera).zoom : 1;
    const toZoom = ortho ? (detail ? 9 : Math.min(fromZoom, 2.6)) : 1;
    const dTheta = to.theta - from.theta;
    if (dTheta > Math.PI) to.theta -= 2 * Math.PI;
    else if (dTheta < -Math.PI) to.theta += 2 * Math.PI;
    anim.current = { from, to, fromTarget, toTarget, fromZoom, toZoom, t: 0 };
    // controls is intentionally not a dependency: only a new preset request starts an animation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, camera]);
  useFrame((_, dt) => {
    lastCamera.pos = camera.position.clone();
    const a = anim.current;
    if (!a) return;
    // the first dt covers the time in which the still view was not drawn
    a.t = Math.min(1, a.t + (a.started ? Math.min(dt, 0.25) : 0) / 0.75);
    a.started = true;
    invalidate();
    const e = 1 - Math.pow(1 - a.t, 3);
    const mix = (x: number, y: number) => x + (y - x) * e;
    const s = new THREE.Spherical(mix(a.from.radius, a.to.radius), mix(a.from.phi, a.to.phi), mix(a.from.theta, a.to.theta));
    const target = a.fromTarget.clone().lerp(a.toTarget, e);
    camera.position.setFromSpherical(s).add(target);
    camera.lookAt(target);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera && a.fromZoom !== a.toZoom) {
      (camera as THREE.OrthographicCamera).zoom = mix(a.fromZoom, a.toZoom);
      camera.updateProjectionMatrix();
    }
    if (controls) { controls.target.copy(target); controls.update(); }
    if (a.t >= 1) anim.current = null;
  });
  return null;
}

function Bridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    registerRenderBridge({ gl, scene, camera });
    return () => registerRenderBridge(null);
  }, [gl, scene, camera]);
  return null;
}

/**
 * Reports what happens to the graphics context. three.js brings its own state back after a restored context; its listeners
 * are older than these, so `onContextRestored` runs when it is ready again.
 */
function ContextGuard({ onReady, onContextLost, onContextRestored }: Pick<CaseSceneProps, 'onReady' | 'onContextLost' | 'onContextRestored'>) {
  const gl = useThree((s) => s.gl);
  const on = useRef({ onReady, onContextLost, onContextRestored });
  useEffect(() => { on.current = { onReady, onContextLost, onContextRestored }; });
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (e: Event) => { e.preventDefault(); on.current.onContextLost?.(); }; // without preventDefault it never comes back
    const restored = () => on.current.onContextRestored?.();
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    if (gl.getContext().isContextLost()) on.current.onContextLost?.(); else on.current.onReady?.();
    return () => { canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', restored); };
  }, [gl]);
  return null;
}

/** The view is drawn on demand: every change of the scene asks for enough frames for the shadows (40) to settle. */
function DrawAfterChange() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(60); });
  return null;
}

function Exposure({ value, clipping }: { value: number; clipping: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => { gl.toneMappingExposure = value; gl.localClippingEnabled = clipping; }, [gl, value, clipping]);
  return null;
}

function Studio({ preset }: { preset: LightingPreset }) {
  const L = LIGHTING[preset];
  return (
    <Environment resolution={256} frames={1} environmentIntensity={L.env}>
      <color attach="background" args={['#0c0d10']} />
      <Lightformer form="rect" intensity={3} color={L.tint} position={[0, 6, 4]} scale={[10, 4, 1]} />
      <Lightformer form="rect" intensity={2.2} position={[-6, 1, -2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[6, 1, 2]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
      <Lightformer form="ring" color="#ffd2b0" intensity={1.2} position={[0, 2, -6]} scale={3} />
      <Lightformer form="rect" intensity={0.8} position={[0, -4, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      {/* edge highlights for dark materials: long strip lights behind the model */}
      <Lightformer form="rect" intensity={1.8 * L.rim} position={[-5, 0, -7]} rotation-y={Math.PI / 4} scale={[1.2, 9, 1]} />
      <Lightformer form="rect" intensity={1.8 * L.rim} position={[5, 0, -7]} rotation-y={-Math.PI / 4} scale={[1.2, 9, 1]} />
    </Environment>
  );
}

function SceneContent(props: Props) {
  const { result, design, phone, view, partsOverride } = props;
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<THREE.Vector3 | null>(null);
  useEffect(() => { if (result || partsOverride) setReady(true); }, [result, partsOverride]);
  useEffect(() => { if (!view.measure) setPending(null); }, [view.measure]);
  const L = LIGHTING[view.lighting] ?? LIGHTING.neutral;

  const onMeasurePoint = (p: THREE.Vector3) => {
    if (!pending) { setPending(p); return; }
    props.onMeasure?.({ a: pending.toArray() as [number, number, number], b: p.toArray() as [number, number, number] });
    setPending(null);
  };

  const planes = useMemo(() => sectionPlanes(view), [view]);
  const asmView = useAssemblyView();
  const assembly = partsOverride ? undefined : result?.assembly;
  const multiExploded = !!assembly && asmView.exploded;
  const explodeZ = multiExploded ? phone.body.thickness + 48 : view.exploded && !assembly ? phone.body.thickness + 26 : 0;
  const parts = partsOverride ?? result?.parts ?? [];
  const compOf = (p: Part) => (!assembly || !p.printable ? null : p.componentId ?? 'main-body');
  const asmOf = (p: Part): PartAssembly | undefined => {
    const id = compOf(p);
    if (!id) return undefined;
    const c = assembly!.components.find((k) => k.id === id);
    return { componentId: id, offsetZ: multiExploded ? c?.explode ?? 0 : 0, selected: asmView.selected === id, ghost: asmView.inspect && id === 'main-body' };
  };
  const visible = parts.filter((p) => {
    const cid = compOf(p);
    if (cid && !componentVisible(cid, asmView)) return false;
    if (p.role === 'phone') return view.showPhone && !view.printPreview && view.heatmap === 'none';
    if (p.role === 'helper') return view.showHelpers && !view.printPreview;
    return true;
  });
  const casePartsOnly = visible.filter((p) => p.printable);
  const others = visible.filter((p) => !p.printable);
  const backZ = -design.params.back;
  const floorY = -phone.body.height / 2 - 14;
  const minZ = result?.stats.bbox.min[2] ?? -design.params.back;
  // outer face of the camera lip / surround (or the back), where opening outlines are drawn and picked
  const camZ = useMemo(() => {
    const ring = parts.find((p) => p.region === 'camera' && p.printable);
    if (!ring) return backZ - 0.06;
    let m = Infinity;
    const pos = ring.mesh.positions;
    for (let i = 2; i < pos.length; i += 3) if (pos[i] < m) m = pos[i];
    return (Number.isFinite(m) ? m : backZ) - 0.06;
  }, [parts, backZ]);
  const focus = useMemo(() => cameraFocus(props.cameraLayout, phone, camZ), [props.cameraLayout, phone, camZ]);

  return (
    <>
      <Studio key={`studio-${props.epoch ?? 0}`} preset={view.lighting} />
      <Exposure value={view.exposure} clipping={planes.length > 0} />
      <ambientLight intensity={L.ambient} />
      {/* shadow camera sized to the scene in mm: three's default ±5 box shadowed only a 10 mm patch at the centre */}
      <directionalLight position={[120, 200, -160]} intensity={L.key} color={L.tint} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-130} shadow-camera-right={130} shadow-camera-top={130} shadow-camera-bottom={-130}
        shadow-camera-near={10} shadow-camera-far={700} shadow-bias={-0.0004} shadow-normalBias={0.4} />
      <directionalLight position={[-160, 60, 180]} intensity={L.fill} />
      {/* rim lights: keep silhouettes of dark cases visible against dark backgrounds */}
      <directionalLight position={[-180, 120, 220]} intensity={0.55 * L.rim} color="#cfe0ff" />
      <directionalLight position={[200, -40, 200]} intensity={0.4 * L.rim} color="#ffe3cc" />
      <group>
        <group>
          {casePartsOnly.map((p) => <PartMesh key={p.id} part={p} props={props} explodeZ={explodeZ} planes={planes} minZ={minZ} onMeasurePoint={onMeasurePoint} asm={asmOf(p)} />)}
        </group>
        {others.map((p) => <PartMesh key={p.id} part={p} props={props} explodeZ={explodeZ} planes={planes} minZ={minZ} onMeasurePoint={onMeasurePoint} />)}
        {!view.printPreview && !partsOverride && (
          <group rotation={[0, Math.PI, 0]} position={[0, 0, backZ - 0.02]}>
            {design.layers.map((l) => <LayerProxy key={l.id} layer={l} props={props} backZ={backZ} />)}
          </group>
        )}
        {!view.printPreview && !partsOverride && !multiExploded && <CameraOverlay props={props} z={camZ} />}
        <MeasureAnnotations measurements={props.measurements ?? []} pending={pending} />
      </group>
      <CameraRig preset={props.cameraPreset} initial={props.initialView ?? 'three-quarter'} focus={focus} />
      {view.grid && <Grid position={[0, floorY + 0.05, 0]} args={[400, 400]} cellSize={5} sectionSize={50} cellColor="#6b7280" sectionColor="#ff7a1a" cellThickness={0.6} sectionThickness={1} fadeDistance={700} infiniteGrid />}
      {ready && <ContactShadows key={`shadows-${props.epoch ?? 0}`} position={[0, floorY, 0]} opacity={0.38} scale={360} blur={2.6} far={120} resolution={512} frames={view.autoRotate ? Infinity : 40} />}
      {props.registerBridge && <Bridge />}
      <ContextGuard onReady={props.onReady} onContextLost={props.onContextLost} onContextRestored={props.onContextRestored} />
      <DrawAfterChange />
    </>
  );
}

export function CaseScene(input: CaseSceneProps) {
  const props: Props = { ...input, view: { ...DEFAULT_VIEW, showHelpers: false, ...input.view } as ViewState };
  const start = VIEW_PRESETS[props.initialView ?? 'three-quarter'];
  const initError = useRef(props.onInitError);
  useEffect(() => { initError.current = props.onInitError; });
  // Canvas creates the renderer in a promise nobody waits for and tries again on every render, so an error thrown there is
  // never seen by React. Here it is reported once, and the promise stays open until the owner removes this component.
  const createRenderer = useMemo(() => {
    const made = new WeakMap<object, THREE.WebGLRenderer | null>();
    return (defaults: { canvas: unknown }): THREE.WebGLRenderer => {
      const canvas = defaults.canvas as HTMLCanvasElement;
      if (!made.has(canvas)) {
        try { made.set(canvas, new THREE.WebGLRenderer({ ...defaults, canvas, antialias: true, preserveDrawingBuffer: true, alpha: true })); }
        catch (e) { made.set(canvas, null); initError.current?.(e as Error); }
      }
      return made.get(canvas) ?? (new Promise(() => {}) as unknown as THREE.WebGLRenderer); // Canvas awaits the result
    };
  }, []);
  return (
    <Canvas
      // switching projection remounts the canvas; CameraRig restores the previous viewpoint
      key={props.view.ortho ? 'ortho' : 'persp'}
      shadows
      frameloop={props.paused ? 'never' : props.view.autoRotate ? 'always' : 'demand'}
      dpr={[1, 2]}
      orthographic={props.view.ortho}
      camera={props.view.ortho ? { position: lastCamera.pos?.toArray() ?? start, zoom: 2.6, near: -2000, far: 5000 } : { position: lastCamera.pos?.toArray() ?? start, fov: 32, near: 1, far: 5000 }}
      gl={createRenderer}
      onPointerMissed={() => props.onSelect?.(null)}
      style={{ touchAction: 'none' }}
    >
      <SceneContent {...props} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={!!props.interactive}
        enableZoom={!!props.interactive}
        enableRotate
        minDistance={110}
        maxDistance={900}
        minZoom={0.8}
        maxZoom={14}
        autoRotate={props.view.autoRotate}
        autoRotateSpeed={1.2}
      />
    </Canvas>
  );
}

export default CaseScene;
