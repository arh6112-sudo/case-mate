/** Results table of the physical test kit as CSV and as a minimal Excel workbook (no library needed). */
import { strToU8, zipSync } from 'fflate';

export interface ResultRow { id: string; what: string; material: string; clearance: string }
export const COLUMNS = ['Sample', 'What it is', 'Material', 'Printer', 'Nozzle (mm)', 'Layer height (mm)', 'Nominal clearance (mm per side)', 'Measured clearance (mm per side)',
  'Fit result (too tight / good / loose)', 'Assembly force (none / light / firm / forced)', 'Retention (falls out / holds / holds firmly)', 'Cracking or deformation', 'Removal behaviour', 'Notes, photo numbers'];
const body = (rows: ResultRow[]) => rows.map((r) => [r.id, r.what, r.material, '', '', '', r.clearance, '', '', '', '', '', '', '']);

export const resultsCsv = (rows: ResultRow[]) => '﻿' + [COLUMNS, ...body(rows)].map((l) => l.map((c) => (/[",;\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n') + '\r\n';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function resultsXlsx(rows: ResultRow[]): Uint8Array {
  const col = (i: number) => String.fromCharCode(65 + i);
  const cell = (v: string, c: number, r: number, style: number) => (v !== '' && /^\d+(\.\d+)?$/.test(v) ? `<c r="${col(c)}${r}" s="${style === 2 ? 3 : style}"><v>${v}</v></c>` : `<c r="${col(c)}${r}" s="${style}"${v ? ` t="inlineStr"><is><t>${esc(v)}</t></is></c>` : '/>'}`);
  const lines = [COLUMNS, ...body(rows)].map((l, i) => `<row r="${i + 1}"${i ? ' ht="30" customHeight="1"' : ' ht="62" customHeight="1"'}>${l.map((v, c) => cell(v, c, i + 1, i ? 2 : 1)).join('')}</row>`).join('');
  const widths = [9, 40, 24, 16, 10, 10, 13, 13, 18, 18, 18, 18, 18, 26];
  const list = (c: string, opts: string) => `<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="${c}2:${c}${rows.length + 1}"><formula1>"${opts}"</formula1></dataValidation>`;
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const border = '<border><left style="thin"><color rgb="FFBFC5CC"/></left><right style="thin"><color rgb="FFBFC5CC"/></right><top style="thin"><color rgb="FFBFC5CC"/></top><bottom style="thin"><color rgb="FFBFC5CC"/></bottom></border>';
  const align = '<alignment vertical="center" wrapText="1"/>';
  return zipSync({
    '[Content_Types].xml': strToU8(`${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${x}<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`${x}<styleSheet ${ns}><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2B2F36"/></patternFill></fill></fills><borders count="2"><border/>${border}</borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf><xf borderId="1" applyBorder="1" applyAlignment="1">${align}</xf><xf numFmtId="2" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1">${align}</xf></cellXfs></styleSheet>`),
    'xl/worksheets/sheet1.xml': strToU8(`${x}<worksheet ${ns}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${lines}</sheetData><dataValidations count="3">${list('I', 'too tight,good,loose')}${list('J', 'none,light,firm,forced')}${list('K', 'falls out,holds,holds firmly')}</dataValidations><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`),
  }, { mtime: new Date(2026, 11, 14) });
}
