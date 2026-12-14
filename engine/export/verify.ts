/**
 * Last look at a finished file before it reaches the user: the bytes must match the file type and must not be empty or cut
 * off. Returns what is wrong, or null. Cheap structural checks only; mesh validity is decided by the engine's checks.
 */
export function fileProblem(name: string, data: Uint8Array): string | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (!data.length) return 'the file is empty';
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const text = (from: number, n: number) => String.fromCharCode(...data.subarray(Math.max(0, from), Math.max(0, from) + n));
  const tail = text(data.length - 64, 64);
  switch (ext) {
    case 'stl': {
      if (data.length < 84 + 50) return 'the model has no triangles';
      const n = dv.getUint32(80, true);
      if (data.length !== 84 + n * 50) return 'the model is incomplete';
      for (let t = 0; t < n; t++) for (let k = 3; k < 12; k++) if (!Number.isFinite(dv.getFloat32(84 + t * 50 + k * 4, true))) return 'the model contains invalid coordinates';
      return null;
    }
    case '3mf': case 'zip': {
      if (data.length < 22 || dv.getUint32(0, true) !== 0x04034b50) return 'the archive is damaged';
      // end-of-central-directory record: the archive was written to its end
      for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) return dv.getUint16(i + 10, true) ? null : 'the archive is empty';
      return 'the archive is incomplete';
    }
    case 'glb': return data.length >= 20 && dv.getUint32(0, true) === 0x46546c67 && dv.getUint32(8, true) === data.length ? null : 'the model is incomplete';
    case 'pdf': return text(0, 5) === '%PDF-' && tail.includes('%%EOF') ? null : 'the document is incomplete';
    case 'svg': return tail.includes('</svg>') ? null : 'the drawing is incomplete';
    case 'dxf': return /EOF\s*$/.test(tail) ? null : 'the drawing is incomplete';
    case 'png': return data.length > 45 && dv.getUint32(0) === 0x89504e47 && tail.includes('IEND') ? null : 'the picture is incomplete';
    case 'json': try { JSON.parse(new TextDecoder().decode(data)); return null; } catch { return 'the project file is damaged'; }
    default: return null;
  }
}
