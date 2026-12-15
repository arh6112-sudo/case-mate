'use client';
import { useFeature } from '@/store/release';

interface Entry { q: string; a: string; /** only while exports are closed / open */ when?: 'preview' | 'launched' }

const FAQ: Entry[] = [
  { q: 'What can I do in the preview?', a: 'Pick a phone, design a case in 3D and save it. The Roadmap shows what comes next.', when: 'preview' },
  { q: 'Can I print my case now?', a: 'Downloads are closed at the moment. The Export page shows what your package will contain. Your saved designs stay.', when: 'preview' },
  { q: 'How do I print the exported file?', a: 'Unpack the ZIP and follow the assembly guide inside. Open the 3MF (all parts on one plate) or the single STL files in Bambu Studio, OrcaSlicer, PrusaSlicer or Cura. For TPU, use your slicer’s TPU profile.', when: 'launched' },
  { q: 'Which files can I download?', a: 'For printing: the ZIP with the complete case, 3MF and STL. For other uses: OBJ and GLB models, drawings as PDF, SVG, DXF or PNG, pictures, and the editable CASEVO project. STEP files are not available, because the case is calculated as a mesh and not as a CAD solid.', when: 'launched' },
  { q: 'Do I need an account?', a: 'No. You can design and save in your browser without one. With an account, your designs save online and open on your other devices.' },
  { q: 'What is in the ZIP package?', a: 'One STL file for each part of your case, a 3MF file with the complete case, a list of the parts with their materials and colours, and an assembly guide.' },
  { q: 'What can I do in the 2D view?', a: 'See your case from every side with its measurements, next to the 3D view if you like. Click a dimension to see its value. Dimensions you can change are editable right there; the others are shown for reference and say with which goal editing opens.' },
  { q: 'Where are my designs saved?', a: 'Without an account: in this browser, automatically. Clearing your browser data deletes them. When you are signed in, every change saves to your account and you find your designs under My Designs on any device.' },
  { q: 'My older design opens as read-only. Why?', a: 'It uses a feature that is not released yet. The original stays untouched. You can look at it, or continue on a copy without that feature.' },
  { q: 'My phone is not in the list.', a: 'We start with a few popular models. The official launch and later goals add more; see the Roadmap.' },
  { q: 'Which material should I choose?', a: 'TPU is the easiest for everyday use: it flexes over the phone and absorbs impacts. PETG is tougher and stiffer. PLA suits decorative cases, but softens in a hot car.' },
  { q: 'Why does my PLA case have openings on the side?', a: 'PLA barely bends. A closed frame could crack when you push the phone in, so CASEVO opens the side at the buttons and adds a notch to take the phone out. TPU cases do not need this.' },
  { q: 'What is the difference between a finish and a texture?', a: 'A finish (matte, satin, glossy) only changes how the preview looks. Textures and patterns are part of the printed case.' },
  { q: 'Is the fit guaranteed?', a: 'No. The studio checks the design, but only a test print confirms the fit on your phone and printer.' },
  { q: 'Can you print the case for me?', a: 'This is planned, but not available yet.' },
  { q: 'What will it cost?', a: 'Designing is free. The export prices are on the Pricing page.' },
  { q: 'Keyboard shortcuts', a: 'Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z or Ctrl+Y redo · Ctrl/Cmd+S save · 1–4 camera views · F focus mode · Esc clears the selection.' },
];

export function HelpFaq() {
  const launched = useFeature('export.stl');
  return (
    <div className="space-y-2">
      {FAQ.filter((f) => !f.when || f.when === (launched ? 'launched' : 'preview')).map((f) => (
        <details key={f.q} className="glass rounded-[20px] px-6 py-4">
          <summary className="cursor-pointer text-[15px] font-medium">{f.q}</summary>
          <p className="mt-3 max-w-3xl text-[14px] leading-relaxed ink-2">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
