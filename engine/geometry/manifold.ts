/**
 * Manifold WASM loader + automatic memory scoping.
 *
 * Every Manifold / CrossSection lives in WASM memory and must be `delete()`d. Instead of
 * tracking each intermediate by hand, the prototypes are patched once so that every object
 * created while a scope is open is recorded and freed when the scope ends.
 */
import Module from 'manifold-3d';
import type { ManifoldToplevel } from 'manifold-3d';

export type Wasm = ManifoldToplevel;
export type M = InstanceType<ManifoldToplevel['Manifold']>;
export type CS = InstanceType<ManifoldToplevel['CrossSection']>;

let loading: Promise<Wasm> | null = null;
const scopes: Set<{ delete(): void }>[] = [];

function track<T>(value: T): T {
  const scope = scopes[scopes.length - 1];
  if (!scope) return value;
  if (Array.isArray(value)) value.forEach(track);
  else if (value && typeof (value as { delete?: unknown }).delete === 'function') scope.add(value as unknown as { delete(): void });
  return value;
}

const NOT_PATCHED = new Set(['constructor', 'delete', 'isDeleted', 'deleteLater', 'isAliasOf']);

/**
 * Wraps every method so returned WASM objects are tracked by the current scope.
 * NOTE: `ctor.prototype` of the exported classes is NOT where instance methods live — instances get
 * them from the embind class prototype — so that prototype is taken from a real instance.
 */
function patch(ctor: { prototype: object } & Record<string, unknown>, sample: object) {
  const proto = Object.getPrototypeOf(sample) as Record<string, unknown>;
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (NOT_PATCHED.has(name)) continue;
    const desc = Object.getOwnPropertyDescriptor(proto, name);
    if (!desc || typeof desc.value !== 'function') continue;
    const orig = desc.value as (...a: unknown[]) => unknown;
    proto[name] = function (this: unknown, ...args: unknown[]) {
      return track(orig.apply(this, args));
    };
  }
  for (const name of Object.getOwnPropertyNames(ctor)) {
    if (['prototype', 'length', 'name', 'caller', 'arguments'].includes(name)) continue;
    const fn = ctor[name];
    if (typeof fn !== 'function') continue;
    ctor[name] = (...args: unknown[]) => track((fn as (...a: unknown[]) => unknown).apply(ctor, args));
  }
}

export function loadManifold(wasmUrl?: string): Promise<Wasm> {
  if (!loading) {
    loading = Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined).then((wasm) => {
      wasm.setup();
      const m = wasm.Manifold.cube([1, 1, 1]);
      const cs = wasm.CrossSection.square(1);
      patch(wasm.Manifold as unknown as { prototype: object } & Record<string, unknown>, m);
      patch(wasm.CrossSection as unknown as { prototype: object } & Record<string, unknown>, cs);
      m.delete();
      cs.delete();
      return wasm;
    });
  }
  return loading;
}

/**
 * Run `fn` and free every Manifold/CrossSection it created. Results must be converted to
 * plain data (MeshData, numbers) before returning. Objects created with `new` must be passed to `own()`.
 */
export function scoped<T>(fn: (own: <O>(o: O) => O) => T): T {
  const scope = new Set<{ delete(): void }>();
  scopes.push(scope);
  try {
    return fn((o) => {
      if (o && typeof (o as { delete?: unknown }).delete === 'function') scope.add(o as unknown as { delete(): void });
      return o;
    });
  } finally {
    scopes.pop();
    for (const o of scope) {
      try {
        o.delete();
      } catch {
        /* already freed */
      }
    }
  }
}
