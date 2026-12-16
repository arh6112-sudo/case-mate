'use client';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import type { EngineResult } from '@/types/engine';
import type { Design } from '@/types/design';
import { generateGeometry } from '@/services/geometryClient';
import {  findMaterial, findPhone , phoneOf } from '@/data/registry';
import { load } from '@/services/load';

const CaseScene = dynamic(() => load(() => import('@/components/editor/CaseScene')), { ssr: false });

const VIEW = { showPhone: true, exploded: false, wireframe: false, autoRotate: true, printPreview: false, showHelpers: false };

/** A real engine-generated case (not a static model), auto-rotating for presentation. */
export function HeroCase({ design }: { design: Design }) {
  const [result, setResult] = useState<EngineResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    generateGeometry(design).then((r) => { if (live && r) setResult(r); }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [design]);
  const phone = useMemo(() => phoneOf(design), [design.phoneId]);
  const material = findMaterial(design.materialId);
  return (
    <div className="relative h-full w-full">
      <CaseScene result={result} design={design} phone={phone} view={VIEW} layerHeight={0.2} flexible={material.flexibility === 'flexible'} initialView="three-quarter" />
      {!result && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-[56%] w-[26%] min-w-[140px] animate-pulse rounded-[42px] bg-[var(--field-hover)]" />
        </div>
      )}
    </div>
  );
}
