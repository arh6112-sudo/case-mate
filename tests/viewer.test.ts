import { describe, expect, it } from 'vitest';
import { createViewer, MAX_LOSSES, viewerProblem } from '@/store/viewer';
import { pngRatio } from '@/engine/rendering/bridge';
import type { WebGLSupport } from '@/engine/rendering/webgl';

const OK: WebGLSupport = { ok: true };
const NO: WebGLSupport = { ok: false, detail: 'disabled' };
/** a viewer whose browser answers from a list; the last answer stays */
function viewer(...answers: WebGLSupport[]) {
  let asked = 0;
  const v = createViewer(() => answers[Math.min(asked++, answers.length - 1)]);
  return { v, s: () => v.getState(), asked: () => asked };
}
const running = (...answers: WebGLSupport[]) => { const x = viewer(OK, ...answers); x.s().begin(); x.s().created(x.s().attempt); return x; };

describe('3D viewer state', () => {
  it('starts and draws', () => {
    const { s } = running(OK);
    expect(s()).toMatchObject({ status: 'ready', problem: null, attempt: 1 });
  });

  it('never tries an unsupported browser twice without being asked', () => {
    const { s, asked } = viewer(NO);
    s().begin(); s().end(); s().begin(); s().begin();
    expect(asked()).toBe(1);
    expect(s()).toMatchObject({ status: 'unavailable', problem: 'unsupported', detail: 'disabled', attempt: 0, retryFailed: false });
  });

  it('keeps a failed renderer off until retry, and a retry gets a new canvas', () => {
    const { s } = viewer(OK);
    s().begin(); s().failed(1, 'init-failed', 'x');
    expect(s()).toMatchObject({ status: 'unavailable', problem: 'init-failed' });
    s().retry();
    expect(s()).toMatchObject({ status: 'starting', attempt: 2, retrying: true });
    s().created(2);
    expect(s()).toMatchObject({ status: 'ready', retrying: false, problem: null });
  });

  it('says when a retry did not help and opens the message again', () => {
    const { s } = viewer(NO);
    s().begin(); s().setNoticeOpen(false); s().retry();
    expect(s()).toMatchObject({ status: 'unavailable', retryFailed: true, retrying: false, noticeOpen: true });
  });

  it('continues in the same canvas when the browser restores the context', () => {
    const { s } = running(OK);
    s().lost(1, 0);
    expect(s().status).toBe('lost');
    s().restored(1);
    expect(s()).toMatchObject({ status: 'ready', attempt: 1, epoch: 1 });
  });

  it('tries a new canvas when the context does not come back', () => {
    const { s } = running(OK);
    s().lost(1, 0); s().recreate();
    expect(s()).toMatchObject({ status: 'starting', attempt: 2 });
    s().created(2);
    expect(s()).toMatchObject({ status: 'ready', tries: 0 });
  });

  it('gives up after two refused recoveries', () => {
    const { s } = running(NO);
    s().lost(1, 0); s().recreate();
    expect(s().status).toBe('lost');
    s().recreate();
    expect(s()).toMatchObject({ status: 'unavailable', problem: 'context-lost' });
  });

  it('stops after repeated losses, but not for losses far apart', () => {
    const fast = running(OK), slow = running(OK);
    for (let i = 0; i <= MAX_LOSSES; i++) { fast.s().lost(1, i * 1000); fast.s().restored(1); slow.s().lost(1, i * 61_000); slow.s().restored(1); }
    expect(fast.s()).toMatchObject({ status: 'unavailable', problem: 'context-lost' });
    expect(slow.s().status).toBe('ready');
  });

  it('ignores events of a canvas that was replaced', () => {
    const { s } = running(OK);
    s().lost(1, 0); s().recreate(); s().created(2);
    s().lost(1, 1); s().failed(1, 'init-failed'); s().restored(1);
    expect(s()).toMatchObject({ status: 'ready', attempt: 2, epoch: 0 });
  });

  it('leaving the page resets a running viewer', () => {
    const { s } = running(OK);
    s().end();
    expect(s().status).toBe('idle');
    s().begin();
    expect(s()).toMatchObject({ status: 'starting', attempt: 2 });
  });

  it('explains only what needs the preview', () => {
    expect(viewerProblem('ready')).toBeNull();
    expect(viewerProblem('starting')).toBeNull();
    expect(viewerProblem('unavailable')).toMatch(/unavailable/);
  });
});

describe('picture size', () => {
  it('keeps the usual double resolution and limits only huge pictures', () => {
    expect(pngRatio(2, 1440, 900, 16384)).toBe(2);
    expect(pngRatio(4, 1440, 900, 16384)).toBe(4);
    const r = pngRatio(4, 3840, 2160, 16384);
    expect(r * 3840 * r * 2160).toBeLessThanOrEqual(24e6 + 1);
    expect(pngRatio(4, 1440, 900, 4096) * 1440).toBeLessThanOrEqual(4096);
  });
});
