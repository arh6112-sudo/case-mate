'use client';
/**
 * Visual rendering of the engine output. This component never builds printable geometry itself:
 * every printable surface comes from the geometry engine (worker). The only things drawn here that
 * the engine does not produce are selection proxies and "visual" (non-printed) layer previews.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, Line, OrbitControls, Text } from '@react-three/drei';
import type { CaseRegion, Design, ImageLayer, Layer, Selection, TextLayer } from '@/types/design';
import type { EngineResult, Part } from '@/types/engine';
import type { PhoneProfile } from '@/types/profiles';
import type { ViewState } from '@/store/editor';
import { makeCaseMaterial } from '@/engine/rendering/materials';
import { registerRenderBridge } from '@/engine/rendering/bridge';
import { fontKey, fontUrl } from '@/data/fonts';

export interface CaseSceneProps {
  result: EngineResult | null;
  design: Design;
  phone: PhoneProfile;
  view: ViewState;
  layerHeight: number;
  flexible: boolean;
  interactive?: boolean;
  selection?: Selection;
  hovered?: string | null;
  cameraPreset?: { name: string; nonce: number } | null;
  onSelect?: (s: Selection) => void;
  onHover?: (id: string | null) => void;
  onMoveLayer?: (id: string, pos: [number, number]) => void;
  registerBridge?: boolean;
  initialView?: 'three-quarter' | 'back';
}

const ACCENT = new THREE.Color('#ff7a1a');
const DIST = 440;
const PRESETS: Record<string, [number, number, number]> = {
  back: [0, 0, -DIST],
  front: [0, 0, DIST],
  side: [DIST, 0, 0],
  'three-quarter': [-0.55 * DIST, 0.22 * DIST, -0.8 * DIST],
  top: [0, DIST, -1],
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
  if (part.region === sel.region) return true;
  return part.role === 'body' && ['back', 'sidewall', 'lip', 'ports', 'case'].includes(sel.region);
}

function PartMesh({ part, props, explodeZ }: { part: Part; props: CaseSceneProps; explodeZ: number }) {
  const { design, view, layerHeight, flexible, interactive, selection, hovered, onSelect, onHover } = props;
  const geometry = useMemo(() => toGeometry(part), [part]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const isPhone = part.role === 'phone';
  const isHelper = part.role === 'helper';
  const layer = part.layerId ? design.layers.find((l) => l.id === part.layerId) : undefined;
  const opacity = layer?.type === 'image' ? layer.opacity : 1;

  const material = useMemo(() => {
    if (isPhone) {
      return new THREE.MeshPhysicalMaterial({ color: '#1a1b1f', roughness: 0.25, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.1, wireframe: view.wireframe });
    }
    if (isHelper) {
      return new THREE.MeshStandardMaterial({ color: part.color, transparent: true, opacity: 0.32, depthWrite: false, emissive: part.color, emissiveIntensity: 0.35, wireframe: view.wireframe });
    }
    const m = makeCaseMaterial(part.color, design.appearance.finish, {
      layerLines: view.printPreview || design.appearance.layerLines ? layerHeight : 0,
      flexible,
      wireframe: view.wireframe,
    });
    if (opacity < 1) { m.transparent = true; m.opacity = Math.max(0.15, opacity); }
    return m;
  }, [isPhone, isHelper, part.color, design.appearance.finish, design.appearance.layerLines, view.printPreview, view.wireframe, layerHeight, flexible, opacity]);
  useEffect(() => () => material.dispose(), [material]);

  const selected = isPartSelected(part, selection);
  const isHovered = hovered === part.id;
  useEffect(() => {
    if (!(material instanceof THREE.MeshStandardMaterial) || isHelper) return;
    material.emissive.copy(selected || isHovered ? ACCENT : new THREE.Color(0, 0, 0));
    material.emissiveIntensity = selected ? 0.16 : isHovered ? 0.09 : 0;
  }, [material, selected, isHovered, isHelper]);

  const pickable = interactive && !isPhone;
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[0, 0, isPhone ? explodeZ : 0]}
      castShadow={!isHelper}
      receiveShadow
      renderOrder={isHelper ? 2 : 0}
      onPointerOver={pickable ? (e) => { e.stopPropagation(); onHover?.(part.id); document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={pickable ? () => { onHover?.(null); document.body.style.cursor = ''; } : undefined}
      onClick={pickable ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 4) return; // was an orbit drag
        if (part.layerId) onSelect?.({ kind: 'layer', id: part.layerId });
        else if (part.role === 'body') onSelect?.({ kind: 'region', region: regionFromHit(e.point, e.face?.normal, props.phone) });
        else if (part.region) onSelect?.({ kind: 'region', region: part.region });
      } : undefined}
    />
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
  const texture = useMemo(() => {
    const t = new THREE.TextureLoader().load(layer.preview);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [layer.preview]);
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

function LayerProxy({ layer, props, backZ }: { layer: Layer; props: CaseSceneProps; backZ: number }) {
  const { interactive, selection, hovered, onSelect, onHover, onMoveLayer } = props;
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const drag = useRef<{ offset: [number, number]; plane: THREE.Plane } | null>(null);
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
      {interactive && (
        <mesh
          onPointerOver={(e) => { e.stopPropagation(); onHover?.(`proxy:${layer.id}`); document.body.style.cursor = layer.locked ? 'pointer' : 'grab'; }}
          onPointerOut={() => { onHover?.(null); document.body.style.cursor = ''; }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onSelect?.({ kind: 'layer', id: layer.id });
            if (layer.locked || !onMoveLayer) return;
            const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), backZ);
            if (!e.ray.intersectPlane(plane, hit)) return;
            drag.current = { plane, offset: [-hit.x - layer.position[0], hit.y - layer.position[1]] };
            (e.target as Element).setPointerCapture?.(e.pointerId);
            if (controls) controls.enabled = false;
            document.body.style.cursor = 'grabbing';
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !e.ray.intersectPlane(d.plane, hit)) return;
            const u = Math.round((-hit.x - d.offset[0]) * 10) / 10;
            const v = Math.round((hit.y - d.offset[1]) * 10) / 10;
            onMoveLayer?.(layer.id, [u, v]);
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

// ---------- Camera, bridge, scene ----------

/**
 * Camera presets orbit around the case (spherical interpolation, so the path never cuts through the
 * model) and are driven by elapsed time, so they always complete, even at low frame rates.
 */
function CameraRig({ preset, initial }: { preset?: { name: string; nonce: number } | null; initial: string }) {
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const anim = useRef<{ from: THREE.Spherical; to: THREE.Spherical; fromTarget: THREE.Vector3; t: number } | null>(null);
  useEffect(() => {
    camera.position.set(...PRESETS[initial]);
    camera.lookAt(0, 0, 0);
  }, [camera, initial]);
  useEffect(() => {
    if (!preset) return;
    const fromTarget = controls?.target.clone() ?? new THREE.Vector3();
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromTarget));
    const to = new THREE.Spherical().setFromVector3(new THREE.Vector3(...(PRESETS[preset.name] ?? PRESETS['three-quarter'])));
    const dTheta = to.theta - from.theta;
    if (dTheta > Math.PI) to.theta -= 2 * Math.PI;
    else if (dTheta < -Math.PI) to.theta += 2 * Math.PI;
    anim.current = { from, to, fromTarget, t: 0 };
    // controls is intentionally not a dependency: only a new preset request starts an animation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, camera]);
  useFrame((_, dt) => {
    const a = anim.current;
    if (!a) return;
    a.t = Math.min(1, a.t + Math.min(dt, 0.25) / 0.75);
    const e = 1 - Math.pow(1 - a.t, 3);
    const mix = (x: number, y: number) => x + (y - x) * e;
    const s = new THREE.Spherical(mix(a.from.radius, a.to.radius), mix(a.from.phi, a.to.phi), mix(a.from.theta, a.to.theta));
    const target = a.fromTarget.clone().multiplyScalar(1 - e);
    camera.position.setFromSpherical(s).add(target);
    camera.lookAt(target);
    if (controls) { controls.target.copy(target); controls.update(); }
    if (a.t >= 1) anim.current = null;
  });
  return null;
}

function Bridge({ caseGroup }: { caseGroup: React.RefObject<THREE.Group | null> }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    registerRenderBridge({ gl, scene, camera, caseGroup: () => caseGroup.current });
    return () => registerRenderBridge(null);
  }, [gl, scene, camera, caseGroup]);
  return null;
}

function Studio() {
  return (
    <Environment resolution={256} frames={1}>
      <color attach="background" args={['#0c0d10']} />
      <Lightformer form="rect" intensity={3} position={[0, 6, 4]} scale={[10, 4, 1]} />
      <Lightformer form="rect" intensity={2.2} position={[-6, 1, -2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[6, 1, 2]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
      <Lightformer form="ring" color="#ffd2b0" intensity={1.2} position={[0, 2, -6]} scale={3} />
      <Lightformer form="rect" intensity={0.8} position={[0, -4, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
    </Environment>
  );
}

function SceneContent(props: CaseSceneProps) {
  const { result, design, phone, view } = props;
  const caseGroup = useRef<THREE.Group>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { if (result) setReady(true); }, [result]);

  const explodeZ = view.exploded ? phone.body.thickness + 26 : 0;
  const parts = result?.parts ?? [];
  const visible = parts.filter((p) => {
    if (p.role === 'phone') return view.showPhone && !view.printPreview;
    if (p.role === 'helper') return view.showHelpers && !view.printPreview;
    return true;
  });
  const casePartsOnly = visible.filter((p) => p.printable);
  const others = visible.filter((p) => !p.printable);
  const backZ = -design.params.back;
  const floorY = -phone.body.height / 2 - 14;

  return (
    <>
      <Studio />
      <ambientLight intensity={0.25} />
      {/* shadow camera sized to the scene in mm: three's default ±5 box shadowed only a 10 mm patch at the centre */}
      <directionalLight position={[120, 200, -160]} intensity={1.1} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-130} shadow-camera-right={130} shadow-camera-top={130} shadow-camera-bottom={-130}
        shadow-camera-near={10} shadow-camera-far={700} shadow-bias={-0.0004} shadow-normalBias={0.4} />
      <directionalLight position={[-160, 60, 180]} intensity={0.45} />
      <group>
        <group ref={caseGroup}>
          {casePartsOnly.map((p) => <PartMesh key={p.id} part={p} props={props} explodeZ={explodeZ} />)}
        </group>
        {others.map((p) => <PartMesh key={p.id} part={p} props={props} explodeZ={explodeZ} />)}
        {!view.printPreview && (
          <group rotation={[0, Math.PI, 0]} position={[0, 0, backZ - 0.02]}>
            {design.layers.map((l) => <LayerProxy key={l.id} layer={l} props={props} backZ={backZ} />)}
          </group>
        )}
      </group>
      {ready && <ContactShadows position={[0, floorY, 0]} opacity={0.38} scale={360} blur={2.6} far={120} resolution={512} frames={view.autoRotate ? Infinity : 40} />}
      {props.registerBridge && <Bridge caseGroup={caseGroup} />}
    </>
  );
}

export function CaseScene(props: CaseSceneProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, preserveDrawingBuffer: true, alpha: true }}
      camera={{ fov: 32, near: 1, far: 5000, position: PRESETS[props.initialView ?? 'three-quarter'] }}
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
        autoRotate={props.view.autoRotate}
        autoRotateSpeed={1.2}
      />
      <CameraRig preset={props.cameraPreset} initial={props.initialView ?? 'three-quarter'} />
    </Canvas>
  );
}

export default CaseScene;
