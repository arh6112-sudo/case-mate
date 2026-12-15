# Feature inventory

Generated from `data/release/features.ts` by `node scripts/release-inventory.mjs`. Do not edit by hand.

Availability is shown for the public preview (stage 0) and for the official launch (stage 1, without individual approvals).

## 0. Public preview

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| studio.design | 3D design studio | full | ready | available | available | keep-active | any | /studio, StudioShell | – | – | components/editor/StudioShell.tsx, store/editor.ts | tests/release.test.ts, e2e/preview.spec.ts, tests/store.test.ts |
| projects.local | Saved designs | full | ready | available | available | keep-active | any | /projects, /account, TopBar save | projects table, supabase/migrations/006_accounts.sql | – | store/sync.ts, services/projects.ts, services/cloudProjects.ts, services/auth.ts | e2e/preview.spec.ts, tests/cloud-sync.test.ts, tests/accounts-sql.test.ts, e2e/accounts.spec.ts |
| catalog.preview | Preview phones | full | ready | available | available | keep-active | any | /phones, Phone panel | – | – | data/release/devices.ts | tests/release.test.ts, tests/launch-catalog.test.ts |
| styles.basic | Case styles | full | ready | available | available | keep-active | any | Style panel | – | – | data/case-styles/index.ts, components/panels/CategoryPanels.tsx | tests/geometry.test.ts |
| appearance.colours | Colours and finishes | full | ready | available | available | keep-active | any | Colours panel | – | – | components/panels/CategoryPanels.tsx | e2e/preview.spec.ts |
| materials.core | PLA, PETG and TPU | full | ready | available | available | keep-active | any | /materials, Material panel | – | – | data/materials/index.ts | tests/construction.test.ts |
| patterns.basic | Basic back patterns | full | ready | available | available | keep-active | any | Patterns panel | – | – | engine/geometry/patterns.ts, components/panels/controls.tsx | tests/release.test.ts |
| textures.basic | Surface textures | full | ready | available | available | keep-active | any | Patterns panel | – | – | components/panels/controls.tsx | tests/release.test.ts |
| validation.basic | Printability check | full | ready | available | available | keep-active | any | Checks panel, StatusBar | – | – | engine/validation/validate.ts, engine/validation/exportBlockers.ts | tests/v2.test.ts |
| printers.selection | Printer selection | full | ready | available | available | keep-active | any | /printers, Printer panel | – | – | components/panels/AdvancedPanels.tsx, data/printers/index.ts | tests/release.test.ts |
| export.stl | STL export | full | ready | available | available | keep-active | any | /export, Export panel | authorize_export (metered only) | – | engine/export/stl.ts, services/download.ts | tests/export.test.ts, tests/qa-export.test.ts, e2e/exports.spec.ts |
| export.3mf | Multicolour 3MF export | full | ready | available | available | keep-active | any | /export, Export panel | authorize_export (metered only) | – | engine/export/threemf.ts, services/download.ts | tests/export.test.ts, tests/qa-export.test.ts, e2e/exports.spec.ts |
| export.visual | OBJ, GLB and PNG export | full | ready | available | available | keep-active | any | /export, Export panel | – | – | services/download.ts, engine/export/glb.ts, engine/export/obj.ts | tests/release.test.ts, tests/exporters.test.ts, e2e/exports.spec.ts |
| export.project | Project file export | full | ready | available | available | keep-active | any | /export, Export panel | – | – | engine/export/project.ts | tests/release.test.ts, tests/exporters.test.ts, e2e/exports.spec.ts |
| export.drawing | Drawing export | full | ready | available | available | keep-active | any | /export, Export panel, 2D viewer | – | engineering.drawing-2d | components/drawing/exportDrawing.ts | tests/release.test.ts, tests/drawing-export.test.ts, e2e/exports.spec.ts |
| engineering.drawing-2d | 2D engineering viewer | full | ready | available | available | keep-active | any | TopBar 3D / 2D / Split, Views, Dimensions | – | – | components/drawing/DrawingWorkspace.tsx, engine/drawing/dimensions.ts | tests/release.test.ts, tests/drawing.test.ts, e2e/preview.spec.ts |
| multipart.view | Separate case parts | full | ready | available | available | keep-active | any | Parts panel, Exploded view | – | – | services/multipartAccess.ts, components/panels/ComponentsPanel.tsx, engine/assembly | tests/release.test.ts, tests/assembly.test.ts, e2e/multipart.spec.ts |
| multipart.export | Separate part files | full | ready | available | available | keep-active | any | /export, Export panel, Parts panel downloads | authorize_export (metered only) | multipart.view | services/multipartExport.ts, engine/export/multipart.ts | tests/release.test.ts, tests/assembly-export.test.ts, tests/billing.test.ts |

## 1. Official launch ($5,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| catalog.launch | 30+ phones | full | ready | coming-soon | available | keep-active | any | /phones, Phone panel | – | – | data/release/devices.ts | tests/release.test.ts, tests/launch-catalog.test.ts |
| materials.additional | ABS, ASA and Nylon | full | ready | coming-soon | available | keep-active | any | Material panel | – | – | data/materials/index.ts | tests/construction.test.ts |
| patterns.extended | More back patterns | full | ready | coming-soon | available | keep-active | any | Patterns panel | – | – | engine/geometry/patterns.ts | tests/release.test.ts |
| commerce.subscriptions | Subscriptions and export purchases | blocked | needs-approval | coming-soon | awaiting-approval | implement | any | /pricing, /account | create-checkout, stripe-webhook, authorize_export | – | services/billing.ts, data/commerce/plans.ts, supabase/migrations/005_commerce.sql | tests/billing.test.ts, tests/sql.test.ts |

## 2. Advanced customization ($7,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| catalog.stage2 | 20 more phones | unverified | needs-approval | coming-soon | coming-soon | lock | any | Phone panel | – | – | data/release/devices.ts | tests/release.test.ts |
| shell.thickness | Wall and back thickness | full | needs-approval | coming-soon | coming-soon | lock | any | Style panel, Properties panel | – | – | components/panels/CategoryPanels.tsx, components/panels/PropertiesPanel.tsx | tests/release.test.ts |
| shell.edges | Edge forms | full | needs-approval | coming-soon | coming-soon | lock | any | Style panel, Properties panel | – | – | components/panels/CategoryPanels.tsx | tests/release.test.ts |
| camera.protection-shape | Camera protection shapes | full | needs-approval | coming-soon | coming-soon | lock | any | Camera panel, Style panel, Properties panel | – | – | components/panels/controls.tsx, components/panels/CameraEditor.tsx | tests/release.test.ts |
| multipart.dimensions | Part dimensions | full | needs-approval | coming-soon | coming-soon | lock | any | Parts panel dimensions | – | multipart.view | store/assembly.ts, engine/assembly/tolerance.ts | tests/release.test.ts, tests/assembly.test.ts |

## 3. Personalization ($10,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| personalization.images | Photos, silhouettes and logos | full | needs-approval | coming-soon | coming-soon | lock | any | Images panel, Layer editor | – | – | components/panels/CategoryPanels.tsx, components/panels/imageImport.ts, engine/images/raster.ts | tests/release.test.ts |
| personalization.text | Custom text | full | needs-approval | coming-soon | coming-soon | lock | any | Text panel, Layer editor | – | – | components/panels/CategoryPanels.tsx, engine/text/text.ts | tests/release.test.ts |
| personalization.layers | Layers | full | needs-approval | coming-soon | coming-soon | lock | any | Layers panel | – | – | components/panels/CategoryPanels.tsx | tests/release.test.ts |

## 4. iPads and tablets ($15,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| tablets.ipad | iPad cases | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| tablets.galaxy-tab | Galaxy Tab cases | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |

## 5. Engraving and embossing ($18,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| catalog.stage5 | Another 20 phones | unverified | needs-approval | coming-soon | coming-soon | lock | any | Phone panel | – | – | data/release/devices.ts | tests/release.test.ts |
| geometry.engrave-emboss | Engraving and embossing | full | needs-approval | coming-soon | coming-soon | lock | any | Patterns panel, Layer editor | – | – | components/panels/controls.tsx, components/panels/LayerEditor.tsx, engine/geometry/features.ts | tests/release.test.ts |
| personalization.shapes | Decorative shapes | full | needs-approval | coming-soon | coming-soon | lock | any | Shapes panel | – | – | components/panels/CategoryPanels.tsx | tests/release.test.ts |

## 6. Accessories ($22,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accessories.lanyard | Necklace, keychain and charm slots | full | needs-approval | coming-soon | coming-soon | lock | any | Add-ons panel | – | – | components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| accessories.ring | Back ring grip | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| accessories.kickstand | Kickstand | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| accessories.card-holder | Card holder | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |

## 7. AI guidance and customer service ($27,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ai.guidance | AI design guide | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| support.247 | 24/7 customer service | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |

## 8. Slicer integration and print reports ($30,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| slicer.presets | Bambu Studio and OrcaSlicer presets | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| reports.manufacturing | Print report | partial | needs-approval | coming-soon | coming-soon | lock | any | Checks panel (details), Print preparation | – | – | components/panels/CategoryPanels.tsx, components/panels/AdvancedPanels.tsx | tests/release.test.ts |

## 9. Premium surface effects ($33,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| effects.carbon-fiber | Carbon fibre effect | partial | needs-approval | coming-soon | coming-soon | lock | any | Patterns panel | – | – | engine/geometry/patterns.ts | tests/release.test.ts |
| effects.galaxy | Galaxy effect | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| effects.starry | Starry effect | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| effects.diamond | Premium diamond effect | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |

## 10. AI works for you ($40,000)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ai.design | AI design | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |

## Not assigned by the plan (owner decision)

| Id | Feature | Implementation | Release rule | Preview | Launch | Action | Plan access | Routes / UI | Backend | Depends on | Sources | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| engineering.advanced-mode | Engineering workspace | full | needs-approval | unassigned | unassigned | owner-decision | any | TopBar workspace switch | – | – | components/navigation/TopBar.tsx, components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| engineering.inspection | Sections, measuring and heatmaps | full | needs-approval | unassigned | unassigned | owner-decision | any | Inspect panel, ViewToolbar | – | – | components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| engineering.calibration | Calibration test prints | full | needs-approval | unassigned | unassigned | owner-decision | any | Calibrate panel | – | – | engine/calibration.ts, components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| engineering.precision-fit | Precision fit | full | needs-approval | unassigned | unassigned | owner-decision | any | Fit panel | – | – | components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| engineering.construction | Construction overrides | full | needs-approval | unassigned | unassigned | owner-decision | any | Build panel, Properties panel | – | – | components/panels/controls.tsx | tests/release.test.ts |
| engineering.camera-openings | Per-lens camera editing | full | needs-approval | unassigned | unassigned | owner-decision | any | Camera panel | – | – | components/panels/CameraEditor.tsx | tests/release.test.ts |
| devices.custom | Custom phone editor | full | needs-approval | unassigned | unassigned | owner-decision | any | /phones/new | – | – | app/phones/new/page.tsx | tests/release.test.ts, e2e/preview.spec.ts |
| devices.unassigned | Phones without a release group | full | needs-approval | unassigned | unassigned | owner-decision | any | – | – | – | data/release/devices.ts | tests/release.test.ts |
| styles.magnetic | Magnetic style | full | needs-approval | unassigned | unassigned | owner-decision | any | Style panel | – | – | components/panels/CategoryPanels.tsx, components/panels/MagnetGuide.tsx | tests/release.test.ts |
| patterns.perforated | Perforated patterns | full | needs-approval | unassigned | unassigned | owner-decision | any | Patterns panel | – | – | components/panels/controls.tsx | tests/release.test.ts |
| personalization.qr | QR codes | full | needs-approval | unassigned | unassigned | owner-decision | any | Shapes panel | – | – | engine/geometry/vector.ts | tests/release.test.ts |
| projects.history | Version history | full | needs-approval | unassigned | unassigned | owner-decision | any | TopBar history | – | – | services/history.ts, components/editor/HistoryDialog.tsx | tests/release.test.ts |
| materials.custom | Custom materials | full | needs-approval | unassigned | unassigned | owner-decision | any | – | – | – | data/registry.ts | tests/release.test.ts |
| reports.cost | Cost estimate | full | needs-approval | unassigned | unassigned | owner-decision | any | Export panel | – | – | engine/cost.ts, components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| export.calibration | Calibration export | full | needs-approval | unassigned | unassigned | owner-decision | any | – | – | engineering.calibration | components/panels/AdvancedPanels.tsx | tests/release.test.ts |
| export.phone-profile | Phone profile export | full | needs-approval | unassigned | unassigned | owner-decision | any | – | – | devices.custom | app/phones/new/page.tsx | tests/release.test.ts |
| sharing.links | Design sharing | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| fulfilment.printing | We print it for you | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |
| design.freehand | Freehand drawing and model import | none | not-implemented | not-implemented | not-implemented | preserve | any | – | – | – | – | – |

## Phones by release group

| Group | Phones | Dimension-verified | Models |
| --- | --- | --- | --- |
| Public preview | 12 | 10 | iPhone 17 Pro Max, iPhone 17 Pro, iPhone Air, iPhone 17, iPhone 16 Pro Max, iPhone 16 Pro, iPhone 16, iPhone 15 Pro, iPhone 15, iPhone 14, Galaxy S26 Ultra, Galaxy S25 Ultra |
| Official launch | 20 | 16 | iPhone 16 Plus, iPhone 16e, iPhone 15 Pro Max, iPhone 15 Plus, iPhone 14 Pro Max, iPhone 14 Pro, iPhone 14 Plus, iPhone 13 Pro Max, iPhone 13 Pro, iPhone 13, iPhone 13 mini, iPhone 12 Pro Max, iPhone 12 Pro, iPhone 12, iPhone 12 mini, iPhone SE (2nd/3rd gen), Galaxy S26+, Galaxy S26, Galaxy S25+, Galaxy S25 |
| Goal 2 (+20 phones) | 20 | 0 | iPhone 11 Pro Max, iPhone 11 Pro, iPhone 11, Galaxy S26 FE, Galaxy S25 Edge, Galaxy S25 FE, Galaxy S24 Ultra, Galaxy S24+, Galaxy S24, Galaxy S24 FE, Galaxy S23 Ultra, Galaxy S23+, Galaxy S23, Pixel 10 Pro XL, Pixel 10 Pro, Pixel 10, Pixel 9 Pro XL, Pixel 9 Pro, Pixel 9, Pixel 9a |
| Goal 4 (tablets) | 0 | 0 | – |
| Goal 5 (+20 phones) | 20 | 0 | Galaxy S23 FE, Galaxy S22 Ultra, Galaxy S22+, Galaxy S22, Galaxy A56, Galaxy A36, Galaxy A55, Galaxy A35, Pixel 8 Pro, Pixel 8, Pixel 8a, Xiaomi 15 Ultra, Xiaomi 15, Xiaomi 14 Ultra, Xiaomi 14T Pro, Xiaomi 14T, Xiaomi 14, OnePlus 13, OnePlus 13R, OnePlus 12 |
| Not scheduled | 20 | 0 | Galaxy S21 Ultra, Galaxy S21+, Galaxy S21, Galaxy A16, Galaxy A54, Pixel 7 Pro, Pixel 7, Pixel 7a, Xiaomi 13 Pro, Xiaomi 13, Redmi Note 14 Pro 5G, Redmi Note 13 Pro+, Redmi Note 13 Pro, OnePlus 13s, OnePlus 12R, OnePlus 11, OnePlus Nord 4, Edge 50 Ultra, Edge 50, Xperia 1 VI |
