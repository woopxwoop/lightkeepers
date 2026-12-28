/**
 * Writes a made-up paimon.moe export: the same sheets, columns and text cells,
 * zipped as Excel does. No `#lib` imports, so browser tests can use it.
 */
import { deflateRawSync } from "node:zlib";

export type PaimonRow = {
  name: string;
  time: string;
  rank: number;
  /** Left out, it counts up. */
  roll?: number;
};

const COLUMNS = ["Type", "Name", "Time", "⭐", "Pity", "#Roll", "Group"];

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/'/g, "&apos;");

/** Files are packed unless their name ends in `.rels`, to have both kinds. */
export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let at = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path);
    const packed = !path.endsWith(".rels");
    const raw = Buffer.from(text);
    const data = packed ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(packed ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(local, name, data);
    directory.push(entry, name);
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

export function paimonFile(sheets: Record<string, PaimonRow[]>): Buffer {
  const shared: string[] = [];
  const cell = (column: number, row: number, value: string | number) => {
    const ref = `r="${String.fromCharCode(65 + column)}${row}"`;
    if (typeof value === "number") return `<c ${ref} s="2"><v>${value}</v></c>`;
    let index = shared.indexOf(value);
    if (index < 0) index = shared.push(value) - 1;
    return `<c ${ref} s="1" t="s"><v>${index}</v></c>`;
  };
  const row = (n: number, values: (string | number)[]) =>
    `<row r="${n}" spans="1:9">${values.map((v, i) => cell(i, n, v)).join("")}</row>`;
  const names = [...Object.keys(sheets), "Information"];
  const files: Record<string, string> = {};
  names.forEach((name, i) => {
    const rows = (sheets[name] ?? []).map((pull, r) =>
      row(r + 2, [
        "Weapon",
        pull.name,
        pull.time,
        pull.rank,
        1,
        pull.roll ?? r + 1,
        1,
      ]),
    );
    const head = sheets[name]
      ? row(1, COLUMNS)
      : row(1, ["Paimon.moe Wish History Export"]);
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      `<worksheet><sheetData>${head}${rows.join("")}</sheetData></worksheet>`;
  });
  const items = shared.map((t) => `<si><t>${escape(t)}</t></si>`).join("");
  return zip({
    "xl/workbook.xml": `<workbook><sheets>${names
      .map(
        (name, i) =>
          `<sheet sheetId="${i + 1}" name="${escape(name)}" state="visible" r:id="rId${i + 1}"/>`,
      )
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${names
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("")}</Relationships>`,
    "xl/sharedStrings.xml": `<sst>${items}</sst>`,
    ...files,
  });
}
