'use client';
import { MousePointerClick, X } from 'lucide-react';
import { useEditor } from '@/store/editor';
import type { CaseRegion } from '@/types/design';
import { findPhone } from '@/data/registry';
import { IconButton, Section, StatusDot } from '@/components/glass-ui';
import { AccentTarget, ConstructionControls, ConstructionSummary, Note, ParamSegmented, ParamSelect, ParamSlider, SurfaceControls } from './controls';
import { LayerEditor } from './LayerEditor';

const REGION_META: Record<CaseRegion, { title: string; blurb: string }> = {
  case: { title: 'Case body', blurb: 'Overall shell parameters.' },
  back: { title: 'Back panel', blurb: 'Back thickness, patterns, printable textures and magnet recess.' },
  sidewall: { title: 'Sidewalls', blurb: 'Frame thickness, corner protection, edge profile and grip.' },
  lip: { title: 'Screen lip', blurb: 'How the case rises above and retains the screen.' },
  camera: { title: 'Camera surround', blurb: 'Lens protection and clearance around the camera island.' },
  buttons: { title: 'Buttons', blurb: 'Button covers or cutouts (material-aware).' },
  relief: { title: 'Removal relief', blurb: 'Openings that let a rigid case be installed and removed.' },
  ports: { title: 'Ports and openings', blurb: 'Charging port, speakers and microphones.' },
};

function RegionEditor({ region }: { region: CaseRegion }) {
  const style = useEditor((s) => s.design.style);
  const phone = findPhone(useEditor((s) => s.design.phoneId));
  const construction = useEditor((s) => s.geometry?.construction);
  switch (region) {
    case 'case':
      return (
        <div className="space-y-4">
          <ParamSlider k="wall" label="Wall thickness" min={0.6} max={4} />
          <ParamSlider k="back" label="Back thickness" min={0.8} max={4} />
          <ParamSlider k="cornerReinforcement" label="Corner reinforcement" min={0} max={3} />
          <ParamSegmented k="edgeShape" label="Edge shape" options={[{ value: 'rounded', label: 'Rounded' }, { value: 'chamfer', label: 'Chamfer' }, { value: 'flat', label: 'Flat' }]} />
        </div>
      );
    case 'back':
      return (
        <div className="space-y-4">
          <ParamSlider k="back" label="Back thickness" min={0.8} max={4} />
          <SurfaceControls accentToggle />
          {style === 'magnetic' && <ParamSlider k="magnetRecessDepth" label="Magnet recess depth" min={0} max={1.5} step={0.05} />}
          {style === 'bumper' && <ParamSlider k="bumperRim" label="Bumper rim width" min={4} max={20} step={0.5} />}
        </div>
      );
    case 'sidewall':
      return (
        <div className="space-y-4">
          <ParamSlider k="wall" label="Wall thickness" min={0.6} max={4} />
          <ParamSlider k="cornerReinforcement" label="Corner reinforcement" min={0} max={3} />
          <AccentTarget k="bumpers" label="Corner bumpers in accent colour" />
          <ParamSegmented k="edgeShape" label="Edge shape" options={[{ value: 'rounded', label: 'Rounded' }, { value: 'chamfer', label: 'Chamfer' }, { value: 'flat', label: 'Flat' }]} />
          <ParamSegmented k="grip" label="Side grip" options={[{ value: 'none', label: 'Smooth' }, { value: 'ribs', label: 'Ribs' }]} />
        </div>
      );
    case 'lip':
      return (
        <div className="space-y-4">
          <ParamSlider k="screenLip" label="Height above screen" min={0} max={2.5} step={0.05} />
          <ParamSlider k="lipOverhang" label="Retaining overhang" min={0} max={3} step={0.05} />
          {construction && <p className="text-[12px] ink-2">Lip style in use: <b>{construction.lip}</b>. Change it under Construction.</p>}
        </div>
      );
    case 'camera':
      return (
        <div className="space-y-4">
          <ParamSlider k="cameraProtection" label="Lip above lenses" min={0} max={2} step={0.05} />
          <ParamSlider k="cameraClearance" label="Clearance around island" min={0.2} max={3} step={0.05} />
          <ParamSlider k="cameraRingWidth" label="Ring width" min={0.8} max={4} step={0.1} />
          <AccentTarget k="camera" label="Accent colour" />
        </div>
      );
    case 'buttons':
      return (
        <div className="space-y-4">
          <ConstructionControls compact />
          <AccentTarget k="buttons" label="Button covers in accent colour" />
          <Section title={`${phone.model} buttons`}>
            <ul className="space-y-1 text-[12px] ink-2">
              {phone.buttons.map((b) => <li key={b.id} className="flex justify-between"><span className="capitalize">{b.kind.replace('-', ' ')}</span><span className="ink-3">{b.side} · {b.length} mm</span></li>)}
            </ul>
          </Section>
        </div>
      );
    case 'relief':
      return <div className="space-y-4"><ConstructionSummary /><ConstructionControls compact /></div>;
    case 'ports':
      return (
        <div className="space-y-4">
          <ul className="space-y-1 text-[12px] ink-2">
            {phone.bottom.map((b) => <li key={b.id} className="flex justify-between"><span className="uppercase">{b.kind}</span><span className="ink-3">{b.width} × {b.height} mm</span></li>)}
          </ul>
          <Note>Openings are sized from the phone profile plus its tolerance ({phone.tolerance} mm) and the fit clearance.</Note>
          <ParamSlider k="clearanceAdjust" label="Fit clearance adjustment" min={-0.3} max={0.6} step={0.05} />
        </div>
      );
  }
}

export function PropertiesPanel() {
  const selection = useEditor((s) => s.selection);
  const layers = useEditor((s) => s.design.layers);
  const select = useEditor((s) => s.select);
  const checks = useEditor((s) => s.geometry?.checks) ?? [];

  if (selection?.kind === 'layer') {
    const layer = layers.find((l) => l.id === selection.id);
    if (layer) return <LayerEditor key={layer.id} layer={layer} />;
  }
  if (selection?.kind === 'region') {
    const meta = REGION_META[selection.region];
    return (
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">{meta.title}</h2>
            <p className="mt-0.5 text-[12px] ink-3">{meta.blurb}</p>
          </div>
          <IconButton label="Clear selection (Esc)" onClick={() => select(null)}><X size={16} /></IconButton>
        </div>
        <RegionEditor region={selection.region} />
      </div>
    );
  }
  const issues = checks.filter((c) => c.status === 'fail' || c.status === 'review');
  return (
    <div className="space-y-5">
      <div className="field flex items-center gap-3 rounded-2xl p-4">
        <MousePointerClick size={20} className="shrink-0 ink-3" />
        <p className="text-[12.5px] ink-2">Click any part of the case (back, sidewalls, lip, camera ring, buttons, relief slots) or a text or image layer to edit it here.</p>
      </div>
      <Section title="Construction"><ConstructionSummary /></Section>
      <Section title="Needs attention">
        {issues.length === 0 ? <p className="text-[12.5px] ink-2">No open issues.</p> : issues.slice(0, 6).map((c) => (
          <div key={c.id} className="flex items-start gap-2 text-[12.5px]"><span className="mt-1.5"><StatusDot status={c.status} /></span><span><b className="font-medium">{c.label}.</b> <span className="ink-2">{c.detail}</span></span></div>
        ))}
      </Section>
    </div>
  );
}
