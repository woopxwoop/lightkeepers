/**
 * Reads the text of an Excel file's sheets. An `.xlsx` is a zip of XML, and
 * browsers can unzip on their own, so this needs no library. It reads values
 * only: no dates, formulas or styles.
 */

/** One row, by column letter. */
export type SheetRow = Record<string, string>;

/** Many times a long history. A small zip can hold gigabytes. */
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;

export class XlsxError extends Error {}

const END_OF_ZIP = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;

export function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

type ZipEntry = { packed: boolean; data: Uint8Array };

function zipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END_OF_ZIP) end--;
  if (end < 0) throw new XlsxError("no zip directory");
  const entries = new Map<string, ZipEntry>();
  const text = new TextDecoder();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== ZIP_ENTRY) throw new XlsxError("bad zip");
    const nameLength = view.getUint16(at + 28, true);
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const local = view.getUint32(at + 42, true);
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    entries.set(name, {
      packed: view.getUint16(at + 10, true) !== 0,
      data: bytes.subarray(start, start + view.getUint32(at + 20, true)),
    });
    at +=
      46 +
      nameLength +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return entries;
}

/** Unzips one file at a time and stops once they add up to too much. */
function unzipper(entries: ReadonlyMap<string, ZipEntry>) {
  let room = MAX_UNZIPPED_BYTES;
  return async (name: string): Promise<string | null> => {
    const entry = entries.get(name);
    if (!entry) return null;
    const { data, packed } = entry;
    let stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream();
    if (packed) {
      stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
    }
    const text = new TextDecoder();
    const reader = stream.getReader();
    let out = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return out + text.decode();
      room -= value.length;
      if (room < 0) {
        await reader.cancel();
        throw new XlsxError("too large once unzipped");
      }
      out += text.decode(value, { stream: true });
    }
  };
}

const NAMED: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  amp: "&",
};

function unescape(xml: string): string {
  return xml.replace(
    /&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi,
    (all, hex, dec, name) => {
      if (name) return NAMED[name] ?? all;
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    },
  );
}

function attribute(tag: string, name: string): string {
  return unescape(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
}

type Element = { tag: string; body: string };

/**
 * Every `<name>` element, going forward once. Refuses one that never ends: a
 * regular expression would look for each end again, and hang on a broken file.
 */
function elements(xml: string, name: string): Element[] {
  const out: Element[] = [];
  const open = `<${name}`;
  const close = `</${name}>`;
  let at = xml.indexOf(open);
  while (at >= 0) {
    const after = at + open.length;
    let next = after;
    if (/[\s/>]/.test(xml.charAt(after))) {
      const tagEnd = xml.indexOf(">", after);
      const empty = xml[tagEnd - 1] === "/";
      const end = empty ? tagEnd + 1 : xml.indexOf(close, tagEnd);
      if (tagEnd < 0 || end < 0) throw new XlsxError(`unclosed ${name}`);
      out.push({
        tag: xml.slice(at, tagEnd + 1),
        body: empty ? "" : xml.slice(tagEnd + 1, end),
      });
      next = empty ? end : end + close.length;
    }
    at = xml.indexOf(open, next);
  }
  return out;
}

/** All text in a cell, which may be split over pieces of formatting. */
function textIn(xml: string): string {
  return unescape(
    elements(xml, "t")
      .map(({ body }) => body)
      .join(""),
  );
}

function readRows(xml: string, shared: readonly string[]): SheetRow[] {
  return elements(xml, "row").map(({ body: cells }) => {
    const row: SheetRow = {};
    for (const { tag, body } of elements(cells, "c")) {
      const column = /^[A-Z]+/.exec(attribute(tag, "r"))?.[0];
      if (!column) continue;
      const type = attribute(tag, "t");
      const value = unescape(/<v>([^<]*)<\/v>/.exec(body)?.[1] ?? "");
      if (type === "s") row[column] = shared[Number(value)] ?? "";
      else row[column] = type === "inlineStr" ? textIn(body) : value;
    }
    return row;
  });
}

/** The rows of each sheet, by the sheet's name. */
export async function readXlsx(
  bytes: Uint8Array,
): Promise<Map<string, SheetRow[]>> {
  const unzip = unzipper(zipEntries(bytes));
  const workbook = await unzip("xl/workbook.xml");
  const links = await unzip("xl/_rels/workbook.xml.rels");
  if (!workbook || !links) throw new XlsxError("no workbook");
  const shared = elements(
    (await unzip("xl/sharedStrings.xml")) ?? "",
    "si",
  ).map(({ body }) => textIn(body));
  const targets = new Map(
    elements(links, "Relationship").map(({ tag }) => [
      attribute(tag, "Id"),
      attribute(tag, "Target").replace(/^\/?(?:xl\/)?/, ""),
    ]),
  );
  const sheets = new Map<string, SheetRow[]>();
  for (const { tag } of elements(workbook, "sheet")) {
    const xml = await unzip(`xl/${targets.get(attribute(tag, "r:id")) ?? ""}`);
    // Left out, its pulls would be missing and nobody would know.
    if (xml === null) throw new XlsxError("missing sheet");
    sheets.set(attribute(tag, "name"), readRows(xml, shared));
  }
  return sheets;
}
