'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EngineResult } from '@/types/engine';
import type { Design } from '@/types/design';
import { generateGeometry } from '@/services/geometryClient';
import {  findMaterial, findPhone , phoneOf } from '@/data/registry';
import { createViewer } from '@/store/viewer';
import { SceneHost } from '@/components/editor/SceneHost';

const VIEW = { showPhone: true, exploded: false, wireframe: false, autoRotate: true, printPreview: false, showHelpers: false };

/** Without a 3D view: the back of the same generated case, drawn from its real size and camera openings. */
function FlatCase({ result, design }: { result: EngineResult; design: Design }) {
  const { min, max } = result.stats.bbox, w = max[0] - min[0], h = max[1] - min[1], r = phoneOf(design).body.cornerRadius + 2;
  return (
    <svg data-testid="hero-flat" viewBox={`${-w / 2 - 4} ${-h / 2 - 4} ${w + 8} ${h + 8}`} className="absolute inset-0 m-auto h-[78%] max-w-full drop-shadow-2xl" role="img" aria-label="Back of the case">
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} fill={design.appearance.primary} stroke="var(--ink-3)" strokeWidth={0.4} />
      {result.camera?.openings.map((o) => <polygon key={o.id} points={o.outline.map(([u, v]) => `${u},${-v}`).join(' ')} fill="#0c0d10" stroke={design.appearance.accent} strokeWidth={0.8} />)}
    </svg>
  );
}

/** A real engine-generated case (not a static model), auto-rotating for presentation. */
export function HeroCase({ design }: { design: Design }) {
  const [result, setResult] = useState<EngineResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [viewer] = useState(() => createViewer());
  // it turns all the time: stop drawing while it is scrolled out of view
  const box = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    generateGeometry(design).then((r) => { if (live && r) setResult(r); }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [design]);
  const phone = useMemo(() => phoneOf(design), [design.phoneId]);
  const material = findMaterial(design.materialId);
  return (
    <div ref={box} className="relative h-full w-full">
      <SceneHost viewer={viewer} paused={!onScreen} fallback={result && <FlatCase result={result} design={design} />} result={result} design={design} phone={phone} view={VIEW} layerHeight={0.2} flexible={material.flexibility === 'flexible'} initialView="three-quarter" />
      {!result && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-[56%] w-[26%] min-w-[140px] animate-pulse rounded-[42px] bg-[var(--field-hover)]" />
        </div>
      )}
    </div>
  );
}
