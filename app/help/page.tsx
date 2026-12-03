import type { Metadata } from 'next';
import Link from 'next/link';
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
  { q: 'Basic and Engineering modes', a: 'Basic mode shows the everyday tools with recommended settings. Engineering mode (top bar) adds Printer, Precision Fit, Calibration and Engineering inspection, plus section, measure and orthographic tools in the view toolbar. Switching never changes your design.' },
  { q: 'Precision Fit: per-side or total clearance?', a: 'All clearance values are per side. X and Y open two opposite walls, so the cavity grows by twice the value. Z is the gap between the phone and the retaining lip. The Fit panel shows per-side and total values side by side. There is no universal correct value; calibrate on your printer.' },
  { q: 'How do calibration prints work?', a: 'Engineering mode → Calibrate. CaseStudio cuts small coupons (corner, buttons/relief, port, camera, lip) from your actual case at several clearances and marks them with 1–6 engraved dots. Print them, test-fit them on the phone, record the result and apply the best offset. A coupon tests one region, not the whole case. See docs/CALIBRATION.md in the repository.' },
  { q: 'What do the phone verification levels mean?', a: 'Demonstration: published body size, estimated feature positions. Dimension-verified: backed by measurements or mechanical drawings. Print-tested: a documented print with installation, removal and retention tests for one stated configuration. Levels are never raised automatically. All built-in phones are currently demonstration profiles.' },
  { q: 'Can I add my own phone?', a: 'Yes: Phones → Custom phone (or Duplicate on any library entry). Enter calliper measurements, check the drawings and 3D preview, and save. Plausibility checks catch impossible values, but a custom profile is never marked as verified.' },
  { q: 'Will a printed QR code scan?', a: 'The editor decodes the generated module pattern digitally and checks the module size against your nozzle. Whether the printed code scans depends on contrast (an inlay in a contrasting colour works best) and print quality, so test it with your phone.' },
  { q: 'Are the heatmaps a stress analysis?', a: 'No. The overhang heatmap colours faces by angle; the phone-gap heatmap measures distance to a rounded-box model of the phone. They are geometric indicators, not finite element analysis.' },
  { q: 'Version history', a: 'The clock icon in the studio top bar lists automatic snapshots (taken on save and at most every 3 minutes while editing) and named versions. Restore, duplicate as a new project, or compare with the current design. History is stored in this browser.' },
  { q: 'Keyboard shortcuts', a: 'Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z or Ctrl+Y redo · Ctrl/Cmd+S save · Delete removes the selected layer · Ctrl/Cmd+D duplicates it · arrow keys nudge (Shift for 5 mm) · 1–4 camera views · F focus mode · Esc clears the selection.' },
];

export default function HelpPage() {
  return (
    <PageShell title="Help center" subtitle="Printing and customisation guidance." actions={<Link href="/studio?tour" className="field inline-flex h-9 items-center rounded-full px-4 text-sm font-medium">Restart the guided tour</Link>}>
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
