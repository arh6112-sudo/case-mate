'use client';
/**
 * CONTRACT PLACEHOLDER (owner: 2D viewer workstream). The real 2D engineering drawing workspace replaces this file.
 * Self-contained: reads the editor store (design, geometry, selection) and its own drawing store.
 * Mounted by the studio shell when workspaceView is '2d' or 'split'.
 */
export function DrawingWorkspace() {
  return <div data-testid="drawing-workspace" className="flex h-full w-full items-center justify-center text-[13px] ink-3">2D drawing</div>;
}
export default DrawingWorkspace;
