// 小さな .xlsx 書き出し。外部のライブラリを使わず、ブラウザの中だけで作る。
// 必要なもの（文字・数値、罫線、塗り、太字、セルの結合、列幅、行の高さ、印刷の用紙設定）だけを持つ。

export type BorderWeight = 'thin' | 'medium' | 'thick';

export interface CellStyle {
  bold?: boolean;
  size?: number;
  color?: string; // 'RRGGBB'
  fill?: string; // 'RRGGBB'
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'center';
  wrap?: boolean;
  vertical?: boolean; // 縦書き
  border?: { top?: BorderWeight; bottom?: BorderWeight; left?: BorderWeight; right?: BorderWeight };
}

export interface Cell {
  v: string | number | null;
  s?: CellStyle;
}

export interface Sheet {
  name: string;
  rows: Cell[][];
  merges?: { r1: number; c1: number; r2: number; c2: number }[];
  colWidths?: number[]; // 文字数の目安
  rowHeights?: (number | undefined)[]; // ポイント
  /** 先頭の何行・何列を固定するか。 */
  freeze?: { rows: number; cols: number };
  page?: { paper: 'A3' | 'A4'; landscape: boolean; fitOnePage?: boolean; fitWidth?: boolean; title?: string };
  /** この行の前で改ページする（0始まりの行番号）。 */
  rowBreaks?: number[];
}

/** XML に書けない制御文字（タブ・改行以外）。貼り付けた文字に混じると、Excel がファイルを開けなくなる。 */
// eslint-disable-next-line no-control-regex
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const esc = (s: string) => s.replace(XML_INVALID, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (c: number) => {
  let s = '';
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};
const ref = (r: number, c: number) => `${colName(c)}${r + 1}`;

/** 書式を番号にまとめる（同じ書式は同じ番号）。 */
class StyleBook {
  fonts: string[] = ['<font><sz val="10"/><name val="BIZ UDPGothic"/><family val="3"/><charset val="128"/></font>'];
  fills: string[] = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders: string[] = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  xfs: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private idx = new Map<string, number>();
  private pick(list: string[], xml: string) {
    const i = list.indexOf(xml);
    if (i >= 0) return i;
    list.push(xml);
    return list.length - 1;
  }
  id(s?: CellStyle): number {
    if (!s) return 0;
    const key = JSON.stringify(s);
    const got = this.idx.get(key);
    if (got !== undefined) return got;
    const font = this.pick(
      this.fonts,
      `<font>${s.bold ? '<b/>' : ''}<sz val="${s.size ?? 10}"/>${s.color ? `<color rgb="FF${s.color}"/>` : ''}<name val="BIZ UDPGothic"/><family val="3"/><charset val="128"/></font>`,
    );
    const fill = s.fill ? this.pick(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const b = s.border ?? {};
    const side = (tag: string, w?: BorderWeight) => (w ? `<${tag} style="${w}"><color rgb="FF333333"/></${tag}>` : `<${tag}/>`);
    const border = s.border ? this.pick(this.borders, `<border>${side('left', b.left)}${side('right', b.right)}${side('top', b.top)}${side('bottom', b.bottom)}<diagonal/></border>`) : 0;
    const align =
      s.align || s.valign || s.wrap || s.vertical
        ? `<alignment${s.align ? ` horizontal="${s.align}"` : ''} vertical="${s.valign ?? 'center'}"${s.wrap ? ' wrapText="1"' : ''}${s.vertical ? ' textRotation="255"' : ''}/>`
        : '';
    const xf = `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1"${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${align ? ' applyAlignment="1"' : ''}>${align}</xf>`;
    const id = this.pick(this.xfs, xf);
    this.idx.set(key, id);
    return id;
  }
  xml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join('')}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

function sheetXml(sh: Sheet, book: StyleBook): string {
  const rows = sh.rows
    .map((row, r) => {
      const h = sh.rowHeights?.[r];
      const cells = row
        .map((cell, c) => {
          const s = book.id(cell.s);
          const at = ref(r, c);
          if (cell.v === null || cell.v === '') return s ? `<c r="${at}" s="${s}"/>` : '';
          if (typeof cell.v === 'number') return `<c r="${at}" s="${s}"><v>${cell.v}</v></c>`;
          return `<c r="${at}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cells}</row>`;
    })
    .join('');
  const cols = sh.colWidths?.length ? `<cols>${sh.colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const f = sh.freeze;
  const pane =
    f && (f.rows || f.cols)
      ? `<pane${f.cols ? ` xSplit="${f.cols}"` : ''}${f.rows ? ` ySplit="${f.rows}"` : ''} topLeftCell="${ref(f.rows, f.cols)}" activePane="bottomRight" state="frozen"/>`
      : '';
  const merges = sh.merges?.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${ref(m.r1, m.c1)}:${ref(m.r2, m.c2)}"/>`).join('')}</mergeCells>` : '';
  const p = sh.page;
  const fit = p?.fitOnePage || p?.fitWidth;
  const setup = p
    ? `<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.3" header="0.2" footer="0.2"/><pageSetup paperSize="${p.paper === 'A3' ? 8 : 9}" orientation="${p.landscape ? 'landscape' : 'portrait'}"${fit ? ` fitToWidth="1" fitToHeight="${p.fitOnePage ? 1 : 0}"` : ''}/>${p.title ? `<headerFooter><oddHeader>&amp;L${esc(p.title)}&amp;R&amp;D</oddHeader></headerFooter>` : ''}`
    : '';
  const breaks = sh.rowBreaks?.length
    ? `<rowBreaks count="${sh.rowBreaks.length}" manualBreakCount="${sh.rowBreaks.length}">${sh.rowBreaks.map((r) => `<brk id="${r}" max="16383" man="1"/>`).join('')}</rowBreaks>`
    : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    (fit ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : '') +
    `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    cols +
    `<sheetData>${rows}</sheetData>` +
    merges +
    setup +
    breaks +
    '</worksheet>'
  );
}

/** シート名に使えない文字を除き、31文字までにする。 */
const safeName = (n: string, used: Set<string>) => {
  const base = n.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet';
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base.slice(0, 28)}(${i})`;
  used.add(name);
  return name;
};

export function buildXlsx(sheets: Sheet[]): Uint8Array {
  const book = new StyleBook();
  const used = new Set<string>();
  const names = sheets.map((s) => safeName(s.name, used));
  const files: [string, string][] = [];
  files.push([
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>',
  ]);
  files.push([
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  ]);
  files.push([
    'xl/workbook.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets>' +
      // 印刷タイトル（各ページに見出し行を繰り返す）
      (sheets.some((s) => s.freeze?.rows)
        ? '<definedNames>' +
          sheets
            .map((s, i) => (s.freeze?.rows ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(names[i].replace(/'/g, "''"))}'!$1:$${s.freeze.rows}</definedName>` : ''))
            .join('') +
          '</definedNames>'
        : '') +
      '</workbook>',
  ]);
  files.push([
    'xl/_rels/workbook.xml.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>',
  ]);
  sheets.forEach((s, i) => files.push([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, book)]));
  files.push(['xl/styles.xml', book.xml()]);
  return zip(files.map(([n, t]) => [n, new TextEncoder().encode(t)]));
}

// ---- zip（無圧縮） ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: [string, Uint8Array][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nb = enc.encode(name);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nb.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true); // UTF-8 のファイル名
    v.setUint16(8, 0, true); // 無圧縮
    v.setUint16(10, 0, true);
    v.setUint16(12, 0x21, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, nb.length, true);
    v.setUint16(28, 0, true);
    local.set(nb, 30);
    parts.push(local, data);

    const cd = new Uint8Array(46 + nb.length);
    const w = new DataView(cd.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x0800, true);
    w.setUint16(10, 0, true);
    w.setUint16(12, 0, true);
    w.setUint16(14, 0x21, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, data.length, true);
    w.setUint32(24, data.length, true);
    w.setUint16(28, nb.length, true);
    w.setUint32(42, offset, true);
    cd.set(nb, 46);
    central.push(cd);
    offset += local.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const b of all) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
