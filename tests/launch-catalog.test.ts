import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { DEFAULT_DEVICE_GROUP, type DeviceGroup } from '@/data/release/devices';
import { APPROVED_DEVICES, BASELINE, DEVELOPMENT } from '@/data/release/state';
import { deviceExportProblem, isDeviceAvailable, measuredProfile } from '@/engine/release/eligibility';

const ids = (g: DeviceGroup) => [...DEFAULT_DEVICE_GROUP].filter(([, x]) => x === g).map(([id]) => id);
const launch = [...ids('preview'), ...ids('launch')];

describe('launch catalog', () => {
  it('group sizes match the plan', () => {
    expect(ids('preview')).toHaveLength(12);
    expect(launch.length).toBeGreaterThanOrEqual(30);
    expect(ids('stage2')).toHaveLength(20);
    expect(ids('stage5')).toHaveLength(20);
    expect(ids('stage4-tablets')).toHaveLength(0); // no tablet profiles exist yet
  });

  it('every assigned id is a real profile, listed once', () => {
    const known = builtinPhones.map((p) => p.id);
    expect(new Set(known).size).toBe(known.length);
    for (const id of DEFAULT_DEVICE_GROUP.keys()) expect(known, id).toContain(id);
    // the map would hide a phone listed in two groups: the total would then be below the group sizes asserted above
    expect(DEFAULT_DEVICE_GROUP.size).toBe(72);
  });

  it('unassigned and unknown phones are not public at any stage', () => {
    const loose = builtinPhones.filter((p) => !DEFAULT_DEVICE_GROUP.has(p.id));
    expect(loose).toHaveLength(builtinPhones.length - 72);
    for (const id of loose.map((p) => p.id)) expect(isDeviceAvailable(id, { ...BASELINE, stage: 10 }), id).toBe(false);
  });

  it('verification is recorded as it is: 26 verified launch phones, the rest only estimated', () => {
    const phones = builtinPhones.filter((p) => launch.includes(p.id));
    const estimated = phones.filter((p) => p.verification === 'demonstration');
    expect(phones.length - estimated.length).toBe(26);
    expect(estimated.map((p) => p.id).sort()).toEqual([
      'samsung-galaxy-s25', 'samsung-galaxy-s25-plus', 'samsung-galaxy-s25-ultra', 'samsung-galaxy-s26', 'samsung-galaxy-s26-plus', 'samsung-galaxy-s26-ultra',
    ]);
    // nothing has been test-printed, and "verified" always rests on documented sources
    expect(phones.some((p) => p.verification === 'print-tested')).toBe(false);
    for (const p of phones.filter((x) => x.verification === 'dimension-verified')) expect(Object.values(p.dataStatus ?? { none: 'estimated' }), p.id).not.toContain('estimated');
  });

  it('the website releases files for the six Galaxy phones measured from the drawings, and for no estimated phone', () => {
    const released = builtinPhones.filter((p) => p.verification === 'demonstration' && !deviceExportProblem(p, DEVELOPMENT));
    expect(released.map((p) => p.id).sort()).toEqual([...APPROVED_DEVICES].sort());
    expect(released).toHaveLength(6);
    for (const p of released) expect(measuredProfile(p), p.id).toBe(true);
    for (const p of builtinPhones.filter((x) => isDeviceAvailable(x.id, DEVELOPMENT))) expect(deviceExportProblem(p, DEVELOPMENT), p.id).toBeNull();
  });

  it('reaching a stage never releases files for an estimated phone; the owner has to approve it', () => {
    for (const p of builtinPhones) {
      const st = { ...BASELINE, stage: 10 };
      if (p.verification === 'demonstration') {
        expect(deviceExportProblem(p, st), p.id).toMatch(/files for printing are not released/);
        expect(deviceExportProblem(p, { ...st, approvedDevices: [p.id] }), p.id).toBeNull();
      } else expect(deviceExportProblem(p, st), p.id).toBeNull();
    }
  });
});
