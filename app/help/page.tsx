import type { Metadata } from 'next';
import { PageShell } from '@/components/navigation/SiteNav';

export const metadata: Metadata = { title: 'Help' };

const FAQ: { q: string; a: string }[] = [
  { q: 'Why does my PLA case have open sections on the side?', a: 'PLA, ABS, ASA and stiff PETG barely flex. A closed frame with a continuous lip cannot be pushed over the phone without cracking. In rigid construction mode, CaseStudio opens the sidewall at the volume buttons (or power button, or both), interrupts the retaining lip there and adds a removal notch, so the phone can be inserted and taken out. You can change the slot position, length, depth and edge radius under Construction, or click the orange relief area on the 3D case.' },
  { q: 'Which material should I start with?', a: 'TPU 95A is the most forgiving for everyday cases: it flexes over the phone, absorbs impacts and allows closed button covers. It needs a direct-drive extruder and slow printing. PLA is fine for prototypes and decorative cases but softens in a hot car.' },
  { q: 'How do I print the exported file?', a: 'Open the 3MF (preferred) or STL in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura. Place the case back-down on the plate. For TPU, use the slicer\'s TPU profile and disable retraction tuning as your printer requires. CaseStudio does not create G-code; your slicer\'s validated profile does that.' },
  { q: 'What is the difference between a finish and a texture?', a: 'Finishes (matte, satin, glossy) and simulated layer lines only change how the preview looks. Physical textures (ribs, dots, knurl), patterns, engraving and embossing are real geometry and are included in STL and 3MF exports. Use print preview to see only what will be printed.' },
  { q: 'How are photos turned into something printable?', a: 'An FDM printer cannot print a photo\'s colours onto a surface. CaseStudio converts images into a traced silhouette (one shape), a stepped relief (brightness becomes height), or separate colour regions for multicolour printers. Each becomes engraved, embossed or inlaid geometry.' },
  { q: 'My text is flagged as too thin. Why?', a: 'A 0.4 mm nozzle lays down lines of about 0.45 mm. Strokes thinner than that disappear or print unreliably. Increase the size, choose a bolder weight, or use a smaller nozzle and select that printer.' },
  { q: 'Is the fit guaranteed?', a: 'No. Validation checks geometry (watertight, wall thickness, clearances, feature size) and estimates mechanics (insertion strain, retention, removal) from material models. Phone profiles marked "demonstration" come from public specifications and have not been fit-tested. Always print a test case and check fit, button access and removal before relying on it.' },
  { q: 'What does multicolour export do?', a: 'Accent parts, inlays and multicolour image regions are exported as separate objects in one 3MF, one per filament colour, so slicers with AMS/MMU/toolchanger support can assign a filament to each.' },
  { q: 'Keyboard shortcuts', a: 'Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z or Ctrl+Y redo · Ctrl/Cmd+S save · Delete removes the selected layer · Ctrl/Cmd+D duplicates it · arrow keys nudge (Shift for 5 mm) · 1–4 camera views · F focus mode · Esc clears the selection.' },
];

export default function HelpPage() {
  return (
    <PageShell title="Help center" subtitle="Printing and customisation guidance.">
      <div className="space-y-2">
        {FAQ.map((f) => (
          <details key={f.q} className="glass group rounded-[20px] px-6 py-4">
            <summary className="cursor-pointer list-none text-[15px] font-medium">{f.q}</summary>
            <p className="mt-3 text-[14px] leading-relaxed ink-2">{f.a}</p>
          </details>
        ))}
      </div>
    </PageShell>
  );
}
