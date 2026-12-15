/**
 * Metadata/model_settings.config: the names and filament numbers of the parts of a 3MF, as Bambu Studio and OrcaSlicer
 * read them. The 3MF standard has colours but no filament slots: without this file these slicers show the parts as
 * "name_2", "name_3" and put all of them on filament 1. Readers that do not know the file ignore it.
 */
import { strToU8 } from 'fflate';

export interface SlicerObject { /** id of the build item's object */ id: number; name: string; parts: { /** id of the mesh object */ id: number; name: string; /** 1-based */ filament: number }[] }

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
const meta = (key: string, value: string | number) => `<metadata key="${key}" value="${esc(String(value))}"/>`;

export const SLICER_SETTINGS_PATH = 'Metadata/model_settings.config';
export const slicerSettings = (objects: SlicerObject[]): Uint8Array => strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<config>
${objects.map((o) => `<object id="${o.id}">${meta('name', o.name)}${meta('extruder', o.parts[0]?.filament ?? 1)}
${o.parts.map((p) => `<part id="${p.id}" subtype="normal_part">${meta('name', p.name)}${meta('extruder', p.filament)}</part>`).join('\n')}
</object>`).join('\n')}
</config>`);
