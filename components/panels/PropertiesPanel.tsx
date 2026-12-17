'use client';
import { MousePointerClick, X } from 'lucide-react';
import { useEditor } from '@/store/editor';
import type { CaseRegion } from '@/types/design';
import {  findPhone , phoneOf } from '@/data/registry';
import { useFeature } from '@/store/release';
import { useViewer } from '@/store/viewer';
import { LockedGroup } from '@/components/release';
import { IconButton, Section, StatusDot } from '@/components/glass-ui';
import { AccentTarget, CameraControls, ConstructionControls, ConstructionSummary, Note, ParamSegmented, ParamSelect, ParamSlider, SurfaceControls } from './controls';
import { LayerEditor } from './LayerEditor';
import { CameraEditor } from './CameraEditor';
import { openingLabel, useCameraLayout } from './cameraUi';

/** Feature ids (types/drawing.ts) → the region editor that owns their parameters. */
function regionForFeature(id: string): CaseRegion | null {
  if (id.startsWith('btn:')) return 'buttons';
  if (id.startsWith('port:')) return 'ports';
  if (id.startsWith('relief:')) return 'relief';
  if (id === 'lip') return 'lip';
  if (id === 'shell' || id === 'cavity') return 'case';
  return null;
}

function FeatureEditor({ id }: { id: string }) {
  const select = useEditor((s) => s.select);
  const layout = useCameraLayout();
  const editOpenings = useFeature('engineering.camera-openings');
  const opening = id.startsWith('cam:') ? layout.openings.find((o) => o.id === id) : undefined;
  const region = regionForFeature(id);
  const title = opening ? openingLabel(opening) : region ? REGION_META[region].title : id;
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <p className="mt-0.5 text-[12px] ink-3">{opening ? 'Camera opening in the case. Selected in the 3D view, the drawing and here.' : region ? REGION_META[region].blurb : 'Selected feature.'}</p>
        </div>
        <IconButton label="Clear selection (Esc)" onClick={() => select(null)}><X size={16} /></IconButton>
      </div>
      {opening ? (editOpenings ? <CameraEditor focusId={opening.id} /> : <RegionEditor region="camera" />) : region ? <RegionEditor region={region} /> : <Note>This feature has no editable parameters here.</Note>}
    </div>
  );
}

const REGION_META: Record<CaseRegion, { title: string; blurb: string }> = {
  case: { title: 'Case body', blurb: 'Overall shell parameters.' },
  back: { title: 'Back panel', blurb: 'Back thickness, patterns, printable textures and magnet recess.' },
  sidewall: { title: 'Sidewalls', blurb: 'Frame thickness, corner protection, edge profile and grip.' },
  lip: { title: 'Screen lip', blurb: 'How the case rises above and retains the screen.' },
  camera: { title: 'Camera', blurb: 'Opening shape, separate lens holes, lens protection and clearance.' },
  buttons: { title: 'Buttons', blurb: 'Button covers or cutouts (material-aware).' },
  relief: { title: 'Removal relief', blurb: 'Openings that let a rigid case be installed and removed.' },
  ports: { title: 'Ports and openings', blurb: 'Charging port, speakers and microphones.' },
};

function RegionEditor({ region }: { region: CaseRegion }) {
  const style = useEditor((s) => s.design.style);
  const phone = phoneOf(useEditor((s) => s.design));
  const construction = useEditor((s) => s.geometry?.construction);
  const thickness = useFeature('shell.thickness');
  const edges = useFeature('shell.edges');
  const cameraShape = useFeature('camera.protection-shape');
  const openings = useFeature('engineering.camera-openings');
  const build = useFeature('engineering.construction');
  const fit = useFeature('engineering.precision-fit');
  const shellLock = <LockedGroup ids={['shell.thickness', 'shell.edges']} title="Thickness and edge forms" />;
  switch (region) {
    case 'case':
      return (
        <div className="space-y-4">
          {thickness && <ParamSlider k="wall" label="Wall thickness" min={0.6} max={4} />}
          {thickness && <ParamSlider k="back" label="Back thickness" min={0.8} max={4} />}
          <ParamSlider k="cornerReinforcement" label="Corner reinforcement" min={0} max={3} />
          {edges && <ParamSegmented k="edgeShape" label="Edge shape" options={[{ value: 'rounded', label: 'Rounded' }, { value: 'chamfer', label: 'Chamfer' }, { value: 'flat', label: 'Flat' }]} />}
          {shellLock}
        </div>
      );
    case 'back':
      return (
        <div className="space-y-4">
          {thickness && <ParamSlider k="back" label="Back thickness" min={0.8} max={4} />}
          {!thickness && shellLock}
          <SurfaceControls accentToggle />
          {style === 'magnetic' && <ParamSlider k="magnetRecessDepth" label="Magnet recess depth" min={0} max={1.5} step={0.05} />}
          {style === 'bumper' && <ParamSlider k="bumperRim" label="Bumper rim width" min={4} max={20} step={0.5} />}
        </div>
      );
    case 'sidewall':
      return (
        <div className="space-y-4">
          {thickness && <ParamSlider k="wall" label="Wall thickness" min={0.6} max={4} />}
          <ParamSlider k="cornerReinforcement" label="Corner reinforcement" min={0} max={3} />
          <AccentTarget k="bumpers" label="Corner bumpers in accent colour" />
          {edges && <ParamSegmented k="edgeShape" label="Edge shape" options={[{ value: 'rounded', label: 'Rounded' }, { value: 'chamfer', label: 'Chamfer' }, { value: 'flat', label: 'Flat' }]} />}
          {shellLock}
          <ParamSegmented k="grip" label="Side grip" options={[{ value: 'none', label: 'Smooth' }, { value: 'ribs', label: 'Ribs' }]} />
        </div>
      );
    case 'lip':
      return (
        <div className="space-y-4">
          {!build && <Note>The lip is set automatically for your phone and material.</Note>}
          {build && <><ParamSlider k="screenLip" label="Height above screen" min={0} max={2.5} step={0.05} />
          <ParamSlider k="lipOverhang" label="Retaining overhang" min={0} max={3} step={0.05} /></>}
          {construction && <p className="text-[12px] ink-2">Lip style in use: <b>{construction.lip}</b>.{build ? ' Change it under Construction.' : ''}</p>}
        </div>
      );
    case 'camera':
      return (
        <div className="space-y-5">
          {cameraShape ? <CameraControls /> : <><Note>The opening follows your phone's camera, with clearance around every lens.</Note><AccentTarget k="camera" label="Camera ring in accent colour" /><LockedGroup ids={['camera.protection-shape']} /></>}
          {openings && <Section title="Openings"><CameraEditor /></Section>}
        </div>
      );
    case 'buttons':
      return (
        <div className="space-y-4">
          {build ? <ConstructionControls compact /> : <ConstructionSummary />}
          <AccentTarget k="buttons" label="Button covers in accent colour" />
          <Section title={`${phone.model} buttons`}>
            <ul className="space-y-1 text-[12px] ink-2">
              {phone.buttons.map((b) => <li key={b.id} className="flex justify-between"><span className="capitalize">{b.kind.replace('-', ' ')}</span><span className="ink-3">{b.side} · {b.length} mm</span></li>)}
            </ul>
          </Section>
        </div>
      );
    case 'relief':
      return <div className="space-y-4"><ConstructionSummary />{build && <ConstructionControls compact />}</div>;
    case 'ports':
      return (
        <div className="space-y-4">
          <ul className="space-y-1 text-[12px] ink-2">
            {phone.bottom.map((b) => <li key={b.id} className="flex justify-between"><span className="uppercase">{b.kind}</span><span className="ink-3">{b.width} × {b.height} mm</span></li>)}
          </ul>
          <Note>Openings are sized from the phone profile plus its tolerance ({phone.tolerance} mm) and the fit clearance.</Note>
          {fit && <ParamSlider k="clearanceAdjust" label="Fit clearance adjustment" min={-0.3} max={0.6} step={0.05} />}
        </div>
      );
  }
}

export function PropertiesPanel() {
  const selection = useEditor((s) => s.selection);
  const layers = useEditor((s) => s.design.layers);
  const select = useEditor((s) => s.select);
  const checks = useEditor((s) => s.geometry?.checks) ?? [];
  const report = useFeature('reports.manufacturing');
  const no3D = useViewer((s) => s.status === 'unavailable');

  if (selection?.kind === 'layer') {
    const layer = layers.find((l) => l.id === selection.id);
    if (layer) return <LayerEditor key={layer.id} layer={layer} />;
  }
  if (selection?.kind === 'feature') return <FeatureEditor key={selection.id} id={selection.id} />;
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
  const issues = checks.filter((c) => c.status === 'fail' || (report && c.status === 'review'));
  return (
    <div className="space-y-5">
      <div className="field flex items-center gap-3 rounded-2xl p-4">
        <MousePointerClick size={20} className="shrink-0 ink-3" />
        <p className="text-[12.5px] ink-2">Click any part of the case (back, sidewalls, lip, camera ring, buttons, relief slots) to edit it here.</p>
      </div>
      <Section title="Construction"><ConstructionSummary /></Section>
      <Section title="Needs attention">
        {issues.length === 0 ? <p className="text-[12.5px] ink-2">No open issues.{no3D && ' This is about the case: the 3D preview is unavailable, your files are not affected.'}</p> : issues.slice(0, 6).map((c) => (
          <div key={c.id} className="flex items-start gap-2 text-[12.5px]"><span className="mt-1.5"><StatusDot status={c.status} /></span><span><b className="font-medium">{c.label}.</b> <span className="ink-2">{c.detail}</span></span></div>
        ))}
      </Section>
    </div>
  );
}
