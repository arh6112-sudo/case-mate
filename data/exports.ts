/** What each download is for. Availability comes from the release registry; which formats exist: docs/EXPORTS.md. */
export type ExportGroup = 'print' | 'model' | 'drawing' | 'image' | 'project';

export interface ExportInfo { id: string; group: ExportGroup; title: string; desc: string; feature: string; /** needs a design that passed every manufacturing check, and a phone that is cleared for print files */ manufacturing?: boolean }

export const EXPORT_GROUPS: { id: ExportGroup; title: string; hint: string }[] = [
  { id: 'print', title: '3D printing', hint: 'Open these in your slicer, for example Bambu Studio, OrcaSlicer, PrusaSlicer or Cura.' },
  { id: 'model', title: '3D models', hint: 'For viewing and design tools, not for printing.' },
  { id: 'drawing', title: 'Engineering drawings', hint: 'All views with dimensions, at the sheet settings of the 2D view.' },
  { id: 'image', title: 'Images', hint: 'A picture of the case as you see it now.' },
  { id: 'project', title: 'Project files', hint: 'To keep working on the design later or on another computer.' },
];

const F = 'export.drawing';
/** one-piece printing files */
export const ONE_PIECE: ExportInfo[] = [
  { id: '3mf', group: 'print', title: '3MF', desc: 'One object with a part per colour, each on its own filament. For Bambu Studio, OrcaSlicer and PrusaSlicer.', feature: 'export.3mf', manufacturing: true },
  { id: 'stl', group: 'print', title: 'STL', desc: 'The one-piece case as one solid in millimetres. Opens in every slicer, carries no colours.', feature: 'export.stl', manufacturing: true },
];
/** printing files of a case with separate parts; single parts as STL are listed from the geometry */
export const MULTIPART: ExportInfo[] = [
  { id: '3mf-separate', group: 'print', title: 'Print plates (3MF)', desc: 'Optional: the separate parts side by side on the bed, one plate per material.', feature: 'multipart.export', manufacturing: true },
  { id: '3mf-assembled', group: 'model', title: 'Assembly reference (3MF)', desc: 'All parts in place, to look at. Not for printing: the parts would fuse.', feature: 'multipart.export', manufacturing: true },
];
export const OTHER: ExportInfo[] = [
  { id: 'obj', group: 'model', title: 'OBJ and MTL', desc: 'Final geometry with colours for modelling tools such as Blender. One ZIP; a case with separate parts gives one file per part.', feature: 'export.visual', manufacturing: true },
  { id: 'glb', group: 'model', title: 'GLB', desc: 'The assembled case with realistic materials, for 3D viewers and presentations.', feature: 'export.visual' },
  { id: 'drawing-pdf', group: 'drawing', title: 'PDF', desc: 'Printable sheet with title block and a 50 mm check bar.', feature: F },
  { id: 'drawing-svg', group: 'drawing', title: 'SVG', desc: 'The same sheet as vector graphics, for layout and illustration tools.', feature: F },
  { id: 'drawing-dxf', group: 'drawing', title: 'DXF', desc: 'Lines at 1:1 in millimetres for CAD programs.', feature: F },
  { id: 'drawing-png', group: 'drawing', title: 'PNG', desc: 'The sheet as a picture with 200 dpi.', feature: F },
  { id: 'png', group: 'image', title: 'PNG picture', desc: 'High-resolution picture of the 3D view, with its current angle and lighting.', feature: 'export.visual' },
  { id: 'project', group: 'project', title: 'CASEVO project', desc: 'The editable design with every setting. Open it again with “Open project file”.', feature: 'export.project' },
];

const LABEL: Record<string, string> = { package: 'Case package (ZIP)', part: 'Single part', 'calibration-stl': 'Calibration STL', 'calibration-3mf': 'Calibration 3MF', 'drawing-pdf': 'Drawing (PDF)', 'drawing-svg': 'Drawing (SVG)', 'drawing-dxf': 'Drawing (DXF)', 'drawing-png': 'Drawing (PNG)' };
export const exportLabel = (id: string) => LABEL[id] ?? [...ONE_PIECE, ...MULTIPART, ...OTHER].find((x) => x.id === id)?.title ?? id.toUpperCase();
