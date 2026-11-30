import fs from "node:fs";
import { probeRaw, type RawProbe } from "../media/probe";

export type Category = "location" | "device" | "datetime" | "software" | "identity" | "embedded" | "rights" | "technical" | "other";
export type Finding = {
  category: Category;
  key: string;
  value: string;
  source: string; // onde foi encontrado
  /** private = será removido; rights = preservado (direitos autorais); technical = estrutural, não é dado pessoal */
  level: "private" | "rights" | "technical";
};
export type MetadataReport = {
  findings: Finding[];
  counts: Record<string, number>;
  privateCount: number;
  hasLocation: boolean;
  hasDevice: boolean;
  hasDates: boolean;
  formats: { exif: boolean; xmp: boolean; iptc: boolean };
};

const ISO6709 = /[+-]\d{1,3}(\.\d+)?[+-]\d{1,3}(\.\d+)?([+-]\d+(\.\d+)?)?\/?/;
const TECHNICAL_KEYS = /^(major_brand|minor_version|compatible_brands|language|vendor_id|handler_name|encoder_options)$/i;

export function classify(key: string, value: string): { category: Category; level: Finding["level"] } {
  const k = key.toLowerCase();
  if (/copyright|license|licence|rights|cprt|attribution/.test(k)) return { category: "rights", level: "rights" };
  if (/location|gps|xyz|geo|latitude|longitude|iso6709|altitude|coordinates/.test(k) || (ISO6709.test(value) && /^[+-]\d/.test(value)))
    return { category: "location", level: "private" };
  if (/(^|[._:])(make|model|manufacturer|lens|serial|device|camera|handset|firmware|hardware|android|smta|samsung)/.test(k) || /quicktime\.(make|model)/.test(k))
    return { category: "device", level: "private" };
  if (/date|time|creation|encoded_date|tagged_date|©day|createdate|modifydate|metadatadate/.test(k)) return { category: "datetime", level: "private" };
  if (/software|encoder|writing_?app|writing_?library|creatortool|tool|muxing|application/.test(k)) return { category: "software", level: "private" };
  if (/artist|author|creator|owner|user|name|comment|description|title|album|composer|performer|©nam|©art|©cmt|©des|©aut/.test(k) && !TECHNICAL_KEYS.test(k))
    return { category: "identity", level: "private" };
  if (TECHNICAL_KEYS.test(k)) return { category: "technical", level: "technical" };
  return { category: "other", level: "private" };
}

function addTags(out: Finding[], tags: Record<string, any> | undefined, source: string) {
  for (const [key, v] of Object.entries(tags ?? {})) {
    const value = String(v);
    const c = classify(key, value);
    out.push({ ...c, key, value: value.length > 200 ? value.slice(0, 200) + "…" : value, source });
  }
}

// ── varredura estrutural de MP4/MOV (caixas "atoms") ────────────────────────────
const XMP_UUID = "be7acfcb97a942e89c71999491e3afac";
const CONTAINERS = new Set(["moov", "udta", "meta", "ilst", "trak", "mdia", "minf", "stbl"]);

type Atom = { type: string; start: number; size: number; header: number };

function readAtoms(fd: number, start: number, end: number, depth: number, visit: (a: Atom, d: number) => void) {
  let pos = start;
  const head = Buffer.alloc(16);
  while (pos + 8 <= end) {
    fs.readSync(fd, head, 0, 16, pos);
    let size = head.readUInt32BE(0);
    const type = head.toString("latin1", 4, 8);
    let header = 8;
    if (size === 1) {
      size = Number(head.readBigUInt64BE(8));
      header = 16;
    } else if (size === 0) size = end - pos;
    if (size < header || pos + size > end + 1) break;
    visit({ type, start: pos, size, header }, depth);
    if (CONTAINERS.has(type) && depth < 6) {
      const inner = type === "meta" ? pos + header + 4 : pos + header; // "meta" tem 4 bytes de versão/flags
      readAtoms(fd, inner, pos + size, depth + 1, visit);
    }
    pos += size;
  }
}

const ATOM_LABELS: Record<string, string> = {
  "©xyz": "Localização GPS (atom ©xyz)",
  "©mak": "Fabricante (©mak)", "©mod": "Modelo (©mod)", "©swr": "Software (©swr)",
  "©day": "Data (©day)", "©too": "Ferramenta de codificação (©too)", "©nam": "Título (©nam)",
  "©ART": "Artista (©ART)", "©cmt": "Comentário (©cmt)", "©des": "Descrição (©des)",
  smta: "Metadados Samsung (smta)", cprt: "Aviso de copyright (cprt)",
};

function parseXmp(xml: string, out: Finding[]) {
  const seen = new Set<string>();
  const push = (ns: string, name: string, value: string) => {
    const key = `${ns}:${name}`;
    if (!value.trim() || seen.has(key)) return;
    seen.add(key);
    const v = value.trim().slice(0, 200);
    const c = classify(name, v);
    out.push({ ...c, key, value: v, source: "XMP" });
  };
  for (const m of xml.matchAll(/\b(exif|xmp|tiff|photoshop|Iptc4xmpCore|dc|aux|xmpMM|xmpRights|crs|stDim)\s*:\s*([A-Za-z0-9]+)\s*=\s*"([^"]*)"/g)) push(m[1], m[2], m[3]);
  for (const m of xml.matchAll(/<(exif|xmp|tiff|photoshop|Iptc4xmpCore|aux|xmpRights):([A-Za-z0-9]+)[^>]*>([^<]+)</g)) push(m[1], m[2], m[3]);
  for (const m of xml.matchAll(/<dc:([A-Za-z0-9]+)[^>]*>\s*(?:<rdf:\w+>\s*<rdf:li[^>]*>)?([^<]+)</g)) push("dc", m[1], m[2]);
}

function scanContainerAtoms(file: string, out: Finding[], flags: MetadataReport["formats"]) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const first = Buffer.alloc(12);
    fs.readSync(fd, first, 0, 12, 0);
    if (first.toString("latin1", 4, 8) !== "ftyp") return;
    readAtoms(fd, 0, size, 0, (a) => {
      if (a.type === "uuid" && a.size >= 24) {
        const idBuf = Buffer.alloc(16);
        fs.readSync(fd, idBuf, 0, 16, a.start + a.header);
        const id = idBuf.toString("hex");
        const len = Math.min(a.size - a.header - 16, 2 * 1024 * 1024);
        if (id === XMP_UUID) {
          flags.xmp = true;
          const body = Buffer.alloc(len);
          fs.readSync(fd, body, 0, len, a.start + a.header + 16);
          const before = out.length;
          parseXmp(body.toString("utf8"), out);
          if (out.length === before) out.push({ category: "embedded", level: "private", key: "XMP", value: "Pacote XMP embutido", source: "atom uuid" });
        } else {
          out.push({ category: "embedded", level: "private", key: "uuid", value: `Caixa proprietária (${id.slice(0, 8)}…, ${a.size} bytes)`, source: "atom uuid" });
        }
      } else if (a.type === "Exif" || a.type === "exif") {
        flags.exif = true;
        out.push({ category: "embedded", level: "private", key: "EXIF", value: `Bloco EXIF (${a.size} bytes)`, source: `atom ${a.type}` });
      } else if (ATOM_LABELS[a.type]) {
        const len = Math.min(a.size - a.header, 300);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, a.start + a.header);
        const text = buf.toString("utf8").replace(/[^\x20-\x7E -￿]/g, " ").replace(/\s+/g, " ").trim();
        const c = classify(a.type, text);
        out.push({ ...c, key: ATOM_LABELS[a.type], value: text.slice(0, 160) || "(binário)", source: "atom " + a.type });
      } else if (a.type === "gps " || a.type === "gpsd") {
        out.push({ category: "location", level: "private", key: "Trilha GPS (atom)", value: `${a.size} bytes`, source: "atom " + a.type });
      }
    });
  } finally {
    fs.closeSync(fd);
  }
}

/** Para MKV/WebM/AVI etc.: procura marcadores EXIF/XMP/IPTC nos primeiros/últimos MB. */
function scanBytes(file: string, out: Finding[], flags: MetadataReport["formats"]) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const N = Math.min(size, 2 * 1024 * 1024);
    const bufs = [Buffer.alloc(N)];
    fs.readSync(fd, bufs[0], 0, N, 0);
    if (size > 2 * N) {
      bufs.push(Buffer.alloc(N));
      fs.readSync(fd, bufs[1], 0, N, size - N);
    }
    for (const b of bufs) {
      const s = b.toString("latin1");
      const x = s.indexOf("<x:xmpmeta");
      if (x >= 0 && !flags.xmp) {
        flags.xmp = true;
        const end = s.indexOf("</x:xmpmeta>", x);
        parseXmp(b.subarray(x, end > 0 ? end + 12 : x + 65536).toString("utf8"), out);
      }
      if (s.includes("Exif\u0000\u0000") && !flags.exif) {
        flags.exif = true;
        out.push({ category: "embedded", level: "private", key: "EXIF", value: "Cabeçalho EXIF detectado", source: "varredura binária" });
      }
      if ((s.includes("Photoshop 3.0") || s.includes("8BIM")) && !flags.iptc) {
        flags.iptc = true;
        out.push({ category: "embedded", level: "private", key: "IPTC", value: "Bloco IPTC/Photoshop detectado", source: "varredura binária" });
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}

export function buildReport(findings: Finding[], flags: MetadataReport["formats"]): MetadataReport {
  const counts: Record<string, number> = {};
  for (const f of findings) counts[f.category] = (counts[f.category] ?? 0) + 1;
  return {
    findings,
    counts,
    privateCount: findings.filter((f) => f.level === "private").length,
    hasLocation: findings.some((f) => f.category === "location"),
    hasDevice: findings.some((f) => f.category === "device"),
    hasDates: findings.some((f) => f.category === "datetime"),
    formats: flags,
  };
}

export async function inspectMetadata(file: string, rawIn?: RawProbe, signal?: AbortSignal): Promise<MetadataReport> {
  const raw = rawIn ?? (await probeRaw(file, signal));
  const findings: Finding[] = [];
  const flags = { exif: false, xmp: false, iptc: false };
  addTags(findings, raw.format.tags, "container");
  raw.streams.forEach((s, i) => {
    const label = `fluxo ${i} (${s.codec_type})`;
    // handler_name/encoder são rótulos de ferramenta; language é estrutural
    addTags(findings, s.tags, label);
    if (s.codec_type === "data" || s.codec_type === "attachment" || s.disposition?.attached_pic) {
      const handler = String(s.tags?.handler_name ?? s.codec_tag_string ?? s.codec_name ?? "dados");
      const gps = /gpmd|gopro|camm|gps|loc|mebx|meta/i.test(handler + (s.codec_tag_string ?? ""));
      findings.push({
        category: gps ? "location" : "embedded",
        level: "private",
        key: s.disposition?.attached_pic ? "Imagem anexada (capa)" : "Faixa de dados/telemetria",
        value: handler,
        source: label,
      });
    }
  });
  raw.chapters.forEach((c, i) => {
    findings.push({ category: "identity", level: "private", key: `Capítulo ${i + 1}`, value: String(c.tags?.title ?? "(sem título)"), source: "capítulos" });
  });
  try {
    scanContainerAtoms(file, findings, flags);
    if (!/mov|mp4/.test(raw.format.format_name ?? "")) scanBytes(file, findings, flags);
    else {
      // MP4 também pode ter IPTC/Photoshop dentro de uuid/xmp; já tratado pelos atoms
    }
  } catch {
    /* varredura é complementar ao ffprobe */
  }
  // remove duplicatas exatas (ffprobe e atoms descrevem o mesmo dado)
  const seen = new Set<string>();
  const unique = findings.filter((f) => {
    const id = `${f.category}|${f.key.toLowerCase()}|${f.value}|${f.source}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return buildReport(unique, flags);
}
