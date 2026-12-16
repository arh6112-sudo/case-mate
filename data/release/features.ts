/**
 * Central feature registry: the only place that says which crowdfunding goal a feature belongs to.
 * Components, stores, services and tests ask engine/release/eligibility.ts about a feature id; none of them compare stages.
 *
 * stage       goal that schedules the feature; null = not assigned by the plan (stays internal until the owner assigns it)
 * readiness   'ready'            may go public as soon as its stage is authorized
 *             'needs-approval'   implemented, but an administrator must also approve it individually
 *             'not-implemented'  never available, whatever the stage
 */
import { FUNDING_CURRENCY, stageById, type StageId } from './stages';

export type Readiness = 'ready' | 'needs-approval' | 'not-implemented';
export type ImplementationStatus = 'full' | 'partial' | 'none' | 'unverified' | 'blocked';
export type RequiredAction = 'keep-active' | 'correct' | 'lock' | 'implement' | 'preserve' | 'owner-decision';
/** 'any': every plan; 'complete': plans with complete access (the limited-access matrix is an open owner decision) */
export type PlanAccess = 'any' | 'complete';

export interface FeatureDef {
  id: string;
  name: string;
  description: string;
  stage: StageId | null;
  readiness: Readiness;
  status: ImplementationStatus;
  action: RequiredAction;
  /** 'public': may be announced as Coming Soon; 'internal': never shown publicly while unavailable */
  visibility: 'public' | 'internal';
  access: PlanAccess;
  routes: string[];
  ui: string[];
  backend: string[];
  dependsOn: string[];
  sources: string[];
  tests: string[];
  /** preview picture for the Coming Soon window */
  image?: string;
}

type Input = Pick<FeatureDef, 'id' | 'name' | 'description' | 'stage'> & Partial<FeatureDef>;

function f(x: Input): FeatureDef {
  const released = x.stage !== null && x.stage <= 1;
  return {
    readiness: released ? 'ready' : 'needs-approval', status: 'full', action: x.stage === null ? 'owner-decision' : released ? 'keep-active' : 'lock',
    visibility: x.stage === null ? 'internal' : 'public', access: 'any', routes: [], ui: [], backend: [], dependsOn: [], sources: [], tests: [], ...x,
  };
}
/** scheduled by the plan, no code yet: informational only */
const planned = (x: Input): FeatureDef => f({ ...x, readiness: 'not-implemented', status: 'none', action: 'preserve' });

const CP = 'components/panels/CategoryPanels.tsx', AP = 'components/panels/AdvancedPanels.tsx', CT = 'components/panels/controls.tsx';
const GATE = 'tests/release.test.ts', E2E = 'e2e/preview.spec.ts';

export const FEATURES: readonly FeatureDef[] = [
  // ---------------------------------------------------------------- stage 0: public preview
  f({ id: 'studio.design', name: '3D design studio', description: 'Design a case in real-time 3D: rotate, zoom, views, undo and redo, light and dark mode.', stage: 0, routes: ['/studio'], ui: ['StudioShell'], sources: ['components/editor/StudioShell.tsx', 'store/editor.ts'], tests: [GATE, E2E, 'tests/store.test.ts'] }),
  f({ id: 'projects.local', name: 'Saved designs', description: 'Designs save by themselves, in your browser or in your account.', stage: 0, routes: ['/projects', '/account'], ui: ['TopBar save'], backend: ['projects table', 'supabase/migrations/006_accounts.sql'], sources: ['store/sync.ts', 'services/projects.ts', 'services/cloudProjects.ts', 'services/auth.ts'], tests: [E2E, 'tests/cloud-sync.test.ts', 'tests/accounts-sql.test.ts', 'e2e/accounts.spec.ts'] }),
  f({ id: 'catalog.preview', name: 'Preview phones', description: 'The first phones you can design for.', stage: 0, routes: ['/phones'], ui: ['Phone panel'], sources: ['data/release/devices.ts'], tests: [GATE, 'tests/launch-catalog.test.ts'] }),
  f({ id: 'styles.basic', name: 'Case styles', description: 'Slim, Rugged, Bumper, Lattice and Designer.', stage: 0, ui: ['Style panel'], sources: ['data/case-styles/index.ts', CP], tests: ['tests/geometry.test.ts'] }),
  f({ id: 'appearance.colours', name: 'Colours and finishes', description: 'Filament colours, accent parts and preview finishes.', stage: 0, ui: ['Colours panel'], sources: [CP], tests: [E2E] }),
  f({ id: 'materials.core', name: 'PLA, PETG and TPU', description: 'The material decides how the case is built.', stage: 0, routes: ['/materials'], ui: ['Material panel'], sources: ['data/materials/index.ts'], tests: ['tests/construction.test.ts'] }),
  f({ id: 'patterns.basic', name: 'Basic back patterns', description: 'Honeycomb, Voronoi, waves, ripple, topographic and diamond, as flush inlays.', stage: 0, ui: ['Patterns panel'], sources: ['engine/geometry/patterns.ts', CT], tests: [GATE] }),
  f({ id: 'textures.basic', name: 'Surface textures', description: 'Smooth, ribbed, dotted and knurled surfaces.', stage: 0, ui: ['Patterns panel'], sources: [CT], tests: [GATE] }),
  f({ id: 'validation.basic', name: 'Printability check', description: 'Every design is checked for valid geometry.', stage: 0, ui: ['Checks panel', 'StatusBar'], sources: ['engine/validation/validate.ts', 'engine/validation/exportBlockers.ts'], tests: ['tests/v2.test.ts'] }),
  f({ id: 'printers.selection', name: 'Printer selection', description: 'Optional: adds build-volume and multicolour checks.', stage: 0, routes: ['/printers'], ui: ['Printer panel'], sources: [AP, 'data/printers/index.ts'], tests: [GATE] }),

  // exports: open from the preview, without payment (owner decision 2026-12-14, replaces the preview export lock). What an
  // export asks for (nothing / an account / a plan) is the release state's `exportAccess`. Validation still blocks files:
  // engine/validation/exportBlockers.ts, unapproved phone profiles (deviceExportProblem) and unreleased features in a design.
  f({ id: 'export.stl', name: 'STL export', description: 'A single watertight solid for any slicer.', stage: 0, routes: ['/export'], ui: ['Export panel'], backend: ['authorize_export (metered only)'], sources: ['engine/export/stl.ts', 'services/download.ts'], tests: ['tests/export.test.ts', 'tests/qa-export.test.ts', 'e2e/exports.spec.ts'] }),
  f({ id: 'export.3mf', name: 'Multicolour 3MF export', description: 'One object per filament colour.', stage: 0, routes: ['/export'], ui: ['Export panel'], backend: ['authorize_export (metered only)'], sources: ['engine/export/threemf.ts', 'services/download.ts'], tests: ['tests/export.test.ts', 'tests/qa-export.test.ts', 'e2e/exports.spec.ts'], image: '/plan/launch-patterns.jpg' }),
  f({ id: 'export.visual', name: 'OBJ, GLB and PNG export', description: '3D models and pictures of your case.', stage: 0, routes: ['/export'], ui: ['Export panel'], sources: ['services/download.ts', 'engine/export/glb.ts', 'engine/export/obj.ts'], tests: [GATE, 'tests/exporters.test.ts', 'e2e/exports.spec.ts'] }),
  f({ id: 'export.project', name: 'Project file export', description: 'Download the editable project.', stage: 0, routes: ['/export'], ui: ['Export panel'], sources: ['engine/export/project.ts'], tests: [GATE, 'tests/exporters.test.ts', 'e2e/exports.spec.ts'] }),
  f({ id: 'export.drawing', name: 'Drawing export', description: 'PDF, SVG, DXF and PNG drawings.', stage: 0, routes: ['/export'], ui: ['Export panel', '2D viewer'], dependsOn: ['engineering.drawing-2d'], sources: ['components/drawing/exportDrawing.ts'], tests: [GATE, 'tests/drawing-export.test.ts', 'e2e/exports.spec.ts'] }),

  // ---------------------------------------------------------------- stage 1: official launch
  f({ id: 'catalog.launch', name: '30+ phones', description: 'The official launch catalog.', stage: 1, routes: ['/phones'], ui: ['Phone panel'], sources: ['data/release/devices.ts'], tests: [GATE, 'tests/launch-catalog.test.ts'] }),
  f({ id: 'materials.additional', name: 'ABS, ASA and Nylon', description: 'Engineering materials for enclosed printers.', stage: 1, ui: ['Material panel'], sources: ['data/materials/index.ts'], tests: ['tests/construction.test.ts'] }),
  f({ id: 'patterns.extended', name: 'More back patterns', description: 'Grid, Kumiko, gyroid, art deco and more.', stage: 1, ui: ['Patterns panel'], sources: ['engine/geometry/patterns.ts'], tests: [GATE], image: '/plan/launch-patterns.jpg' }),
  f({ id: 'commerce.subscriptions', name: 'Subscriptions and export purchases', description: 'Standard, Pro and Ultimate plans and single exports.', stage: 1, readiness: 'needs-approval', status: 'blocked', action: 'implement', routes: ['/pricing', '/account'], backend: ['create-checkout', 'stripe-webhook', 'authorize_export'], sources: ['services/billing.ts', 'data/commerce/plans.ts', 'supabase/migrations/005_commerce.sql'], tests: ['tests/billing.test.ts', 'tests/sql.test.ts'] }),

  // ---------------------------------------------------------------- stage 2: advanced customization
  f({ id: 'catalog.stage2', name: '20 more phones', description: 'More Galaxy, Pixel and iPhone models.', stage: 2, readiness: 'needs-approval', status: 'unverified', ui: ['Phone panel'], sources: ['data/release/devices.ts'], tests: [GATE] }),
  f({ id: 'shell.thickness', name: 'Wall and back thickness', description: 'Set how thick the sidewalls and the back are.', stage: 2, ui: ['Style panel', 'Properties panel'], sources: [CP, 'components/panels/PropertiesPanel.tsx'], tests: [GATE] }),
  f({ id: 'shell.edges', name: 'Edge forms', description: 'Rounded, chamfered or flat edges.', stage: 2, ui: ['Style panel', 'Properties panel'], sources: [CP], tests: [GATE] }),
  f({ id: 'camera.protection-shape', name: 'Camera protection shapes', description: 'Choose the shape of the camera surround and its protection height.', stage: 2, ui: ['Camera panel', 'Style panel', 'Properties panel'], sources: [CT, 'components/panels/CameraEditor.tsx'], tests: [GATE] }),

  // ---------------------------------------------------------------- stage 3: personalization (inlay)
  f({ id: 'personalization.images', name: 'Photos, silhouettes and logos', description: 'Upload artwork and inlay it into the back of your case.', stage: 3, ui: ['Images panel', 'Layer editor'], sources: [CP, 'components/panels/imageImport.ts', 'engine/images/raster.ts'], tests: [GATE], image: '/plan/personalization.jpg' }),
  f({ id: 'personalization.text', name: 'Custom text', description: 'Names, initials and quotes, inlaid in a second colour.', stage: 3, ui: ['Text panel', 'Layer editor'], sources: [CP, 'engine/text/text.ts'], tests: [GATE], image: '/plan/personalization.jpg' }),
  f({ id: 'personalization.layers', name: 'Layers', description: 'Arrange the artwork on your case.', stage: 3, ui: ['Layers panel'], sources: [CP], tests: [GATE], image: '/plan/personalization.jpg' }),

  // ---------------------------------------------------------------- stage 4: tablets
  planned({ id: 'tablets.ipad', name: 'iPad cases', description: 'Up to 12 iPad models.', stage: 4, image: '/plan/tablets.jpg' }),
  planned({ id: 'tablets.galaxy-tab', name: 'Galaxy Tab cases', description: 'Up to 15 Samsung Galaxy Tab models.', stage: 4, image: '/plan/tablets.jpg' }),

  // ---------------------------------------------------------------- stage 5: engraving and embossing
  f({ id: 'catalog.stage5', name: 'Another 20 phones', description: 'More Galaxy, Pixel, Xiaomi and OnePlus models.', stage: 5, status: 'unverified', ui: ['Phone panel'], sources: ['data/release/devices.ts'], tests: [GATE] }),
  f({ id: 'geometry.engrave-emboss', name: 'Engraving and embossing', description: 'Recess artwork, text and patterns into the case, or raise them above it.', stage: 5, ui: ['Patterns panel', 'Layer editor'], sources: [CT, 'components/panels/LayerEditor.tsx', 'engine/geometry/features.ts'], tests: [GATE], image: '/plan/engrave-emboss.jpg' }),
  f({ id: 'personalization.shapes', name: 'Decorative shapes', description: 'Stars, hearts and geometric shapes on the back.', stage: 5, ui: ['Shapes panel'], sources: [CP], tests: [GATE], image: '/plan/engrave-emboss.jpg' }),

  // ---------------------------------------------------------------- stage 6: accessories
  f({ id: 'accessories.lanyard', name: 'Necklace, keychain and charm slots', description: 'Reinforced slots for a strap, keychain or charm.', stage: 6, ui: ['Add-ons panel'], sources: [AP], tests: [GATE], image: '/plan/accessories.jpg' }),
  planned({ id: 'accessories.ring', name: 'Back ring grip', description: 'A ring in the back for a secure hold.', stage: 6, image: '/plan/accessories.jpg' }),
  planned({ id: 'accessories.kickstand', name: 'Kickstand', description: 'Stand your phone up, horizontally or vertically.', stage: 6, image: '/plan/accessories.jpg' }),
  planned({ id: 'accessories.card-holder', name: 'Card holder', description: 'A pocket for a card in the back of the case.', stage: 6, image: '/plan/accessories.jpg' }),

  // ---------------------------------------------------------------- stage 7–10
  planned({ id: 'ai.guidance', name: 'AI design guide', description: 'A chatbot that advises you based on your idea.', stage: 7, image: '/plan/ai-guidance.jpg' }),
  planned({ id: 'support.247', name: '24/7 customer service', description: 'Help around the clock.', stage: 7, image: '/plan/ai-guidance.jpg' }),
  planned({ id: 'slicer.presets', name: 'Bambu Studio and OrcaSlicer presets', description: 'Ready-made slicer settings on the platform.', stage: 8, image: '/plan/slicer-reports.jpg' }),
  f({ id: 'reports.manufacturing', name: 'Print report', description: 'Weak walls, possible failures, support needs and number of pieces.', stage: 8, status: 'partial', ui: ['Checks panel (details)', 'Print preparation'], sources: [CP, AP], tests: [GATE], image: '/plan/slicer-reports.jpg' }),
  f({ id: 'effects.carbon-fiber', name: 'Carbon fibre effect', description: 'A fine woven inlay, flush with the surface.', stage: 9, status: 'partial', ui: ['Patterns panel'], sources: ['engine/geometry/patterns.ts'], tests: [GATE], image: '/plan/surface-effects.jpg' }),
  planned({ id: 'effects.galaxy', name: 'Galaxy effect', description: 'A stardust inlay.', stage: 9, image: '/plan/surface-effects.jpg' }),
  planned({ id: 'effects.starry', name: 'Starry effect', description: 'A starry-sky inlay.', stage: 9, image: '/plan/surface-effects.jpg' }),
  planned({ id: 'effects.diamond', name: 'Premium diamond effect', description: 'A faceted diamond inlay.', stage: 9, image: '/plan/surface-effects.jpg' }),
  planned({ id: 'ai.design', name: 'AI design', description: 'Describe a case and get an editable design.', stage: 10, image: '/plan/ai-design.jpg' }),

  // ---------------------------------------------------------------- not assigned by the plan: internal until the owner decides
  f({ id: 'engineering.advanced-mode', name: 'Engineering workspace', description: 'All mechanical and manufacturing controls.', stage: null, ui: ['TopBar workspace switch'], sources: ['components/navigation/TopBar.tsx', AP], tests: [GATE] }),
  // owner decisions 2026-12-14: the 2D viewer is public from the preview, and ordinary dimensions can be corrected in it
  // (which ones: engine/release/eligibility.ts › DIRECT_EDIT). The panels of those parameters stay locked.
  f({ id: 'engineering.drawing-2d', name: '2D engineering viewer', description: '3D, 2D and split view, orthographic views and dimensions.', stage: 0, ui: ['TopBar 3D / 2D / Split', 'Views', 'Dimensions'], sources: ['components/drawing/DrawingWorkspace.tsx', 'engine/drawing/dimensions.ts'], tests: [GATE, 'tests/drawing.test.ts', E2E] }),
  f({ id: 'engineering.dimension-edit', name: 'Dimension editing in the 2D viewer', description: 'Click a dimension in the drawing and type a new value: fit, camera, button and port openings, removal relief. Parameters a later goal unlocks stay locked here too.', stage: 0, dependsOn: ['engineering.drawing-2d'], ui: ['2D viewer dimensions', 'Dimension list'], sources: ['engine/drawing/edit.ts', 'store/dimensionEdit.ts'], tests: [GATE, 'tests/drawing-dimensions.test.ts', E2E] }),
  f({ id: 'engineering.inspection', name: 'Sections, measuring and heatmaps', description: 'Cross-sections, point-to-point measuring and heatmaps.', stage: null, ui: ['Inspect panel', 'ViewToolbar'], sources: [AP], tests: [GATE] }),
  f({ id: 'engineering.calibration', name: 'Calibration test prints', description: 'Coupons at several clearances.', stage: null, ui: ['Calibrate panel'], sources: ['engine/calibration.ts', AP], tests: [GATE] }),
  f({ id: 'engineering.precision-fit', name: 'Precision fit', description: 'Per-side clearances and compensation.', stage: null, ui: ['Fit panel'], sources: [AP], tests: [GATE] }),
  f({ id: 'engineering.construction', name: 'Construction overrides', description: 'Manual button, lip and removal-relief settings.', stage: null, ui: ['Build panel', 'Properties panel'], sources: [CT], tests: [GATE] }),
  f({ id: 'engineering.camera-openings', name: 'Per-lens camera editing', description: 'Edit each camera opening separately.', stage: null, ui: ['Camera panel'], sources: ['components/panels/CameraEditor.tsx'], tests: [GATE] }),
  // owner decision 2026-12-15: the custom phone generator is a current feature, not a later goal
  f({ id: 'devices.custom', name: 'Create custom phone', description: 'Enter the measurements of your own phone and design a printable case for it.', stage: 0, action: 'keep-active', routes: ['/phones/new'], ui: ['Phone panel'], sources: ['components/custom-phone/CustomPhonePanel.tsx', 'types/profiles.ts', 'engine/validation/phoneProfile.ts'], tests: [GATE, 'tests/custom-phone.test.ts'] }),
  f({ id: 'devices.unassigned', name: 'Phones without a release group', description: 'Profiles not scheduled by the plan.', stage: null, sources: ['data/release/devices.ts'], tests: [GATE] }),
  f({ id: 'styles.magnetic', name: 'Magnetic style', description: 'Recess for a magnet ring.', stage: null, ui: ['Style panel'], sources: [CP, 'components/panels/MagnetGuide.tsx'], tests: [GATE] }),
  f({ id: 'patterns.perforated', name: 'Perforated patterns', description: 'Patterns cut through the back.', stage: null, ui: ['Patterns panel'], sources: [CT], tests: [GATE] }),
  f({ id: 'personalization.qr', name: 'QR codes', description: 'Printable QR codes.', stage: null, ui: ['Shapes panel'], sources: ['engine/geometry/vector.ts'], tests: [GATE] }),
  f({ id: 'projects.history', name: 'Version history', description: 'Named versions and snapshots.', stage: null, ui: ['TopBar history'], sources: ['services/history.ts', 'components/editor/HistoryDialog.tsx'], tests: [GATE] }),
  f({ id: 'materials.custom', name: 'Custom materials', description: 'User-defined material profiles.', stage: null, sources: ['data/registry.ts'], tests: [GATE] }),
  f({ id: 'reports.cost', name: 'Cost estimate', description: 'Material and machine cost.', stage: null, ui: ['Export panel'], sources: ['engine/cost.ts', AP], tests: [GATE] }),
  f({ id: 'export.calibration', name: 'Calibration export', description: 'Coupon STL and 3MF files.', stage: null, dependsOn: ['engineering.calibration'], sources: [AP], tests: [GATE] }),
  f({ id: 'export.phone-profile', name: 'Phone profile export', description: 'Custom phone JSON.', stage: null, dependsOn: ['devices.custom'], sources: ['app/phones/new/page.tsx'], tests: [GATE] }),
  // multipart cases (owner request, 2026-12-14): separately printed main body, camera contours and flash contours.
  // Viewing and files are open in the preview (owner decisions, 2026-12-14). Dimensions also need an administrator approval.
  // Not the camera ring *grip* accessory ($22,000, accessories.ring): these are the camera and flash protection contours.
  f({ id: 'multipart.view', name: 'Separate case parts', description: 'See the case as main body, camera and flash contours: assembled or exploded, each part in its own colour and material.', stage: 0, action: 'keep-active', ui: ['Parts panel', 'Exploded view'], sources: ['services/multipartAccess.ts', 'components/panels/ComponentsPanel.tsx', 'engine/assembly'], tests: [GATE, 'tests/assembly.test.ts', 'e2e/multipart.spec.ts'], image: '/plan/launch-materials.jpg' }),
  f({ id: 'multipart.export', name: 'Separate part files', description: 'STL per part, multipart STL packages and multipart 3MF for multicolour printing.', stage: 0, action: 'keep-active', dependsOn: ['multipart.view'], routes: ['/export'], ui: ['Export panel', 'Parts panel downloads'], backend: ['authorize_export (metered only)'], sources: ['services/multipartExport.ts', 'engine/export/multipart.ts'], tests: [GATE, 'tests/assembly-export.test.ts', 'tests/billing.test.ts'] }),
  f({ id: 'multipart.dimensions', name: 'Part dimensions', description: 'Height, width, clearance and attachment of each separate part.', stage: 2, readiness: 'needs-approval', action: 'lock', dependsOn: ['multipart.view'], ui: ['Parts panel dimensions'], sources: ['store/assembly.ts', 'engine/assembly/tolerance.ts'], tests: [GATE, 'tests/assembly.test.ts'] }),
  planned({ id: 'sharing.links', name: 'Design sharing', description: 'Public links, gallery and marketplace.', stage: null, visibility: 'internal' }),
  planned({ id: 'fulfilment.printing', name: 'We print it for you', description: 'No printer? We make your case and send it to you.', stage: null, visibility: 'public' }),
  planned({ id: 'design.freehand', name: 'Freehand drawing and model import', description: 'Draw on the case or import a model.', stage: null, visibility: 'internal' }),
];

const BY_ID = new Map(FEATURES.map((x) => [x.id, x]));
export function feature(id: string): FeatureDef {
  const x = BY_ID.get(id);
  if (!x) throw new Error(`Unknown feature id "${id}"`);
  return x;
}
export const isFeatureId = (id: string) => BY_ID.has(id);

/** Funding target and currency come from the stage, so a feature can never disagree with its goal. */
export function fundingFor(x: FeatureDef): { amount: number; currency: typeof FUNDING_CURRENCY } | null {
  const amount = x.stage === null ? null : stageById(x.stage).fundingTarget;
  return amount === null ? null : { amount, currency: FUNDING_CURRENCY };
}
