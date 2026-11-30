import { ExifTool } from "exiftool-vendored";
import { classify, type Finding } from "./inspect-shared";

/**
 * Integração com o ExifTool (https://github.com/exiftool/exiftool — via pacote npm `exiftool-vendored`).
 * É a referência de mercado para EXIF/XMP/IPTC/QuickTime/Matroska; aqui serve como SEGUNDA OPINIÃO independente
 * do FFprobe tanto antes (detectar mais) quanto depois da limpeza (verificar de verdade).
 */
declare global {
  // eslint-disable-next-line no-var
  var __vsExif: ExifTool | undefined;
  // eslint-disable-next-line no-var
  var __vsExifVersion: Promise<string | null> | undefined;
}

export function getExifTool() {
  return (globalThis.__vsExif ??= new ExifTool({ maxProcs: 1, taskTimeoutMillis: 120_000, spawnTimeoutMillis: 30_000, maxTasksPerProcess: 200 }));
}

export function exifToolVersion(): Promise<string | null> {
  return (globalThis.__vsExifVersion ??= getExifTool().version().then((v) => v, () => null));
}

// grupos que carregam metadados "de autor" (todo o conteúdo não-binário interessa)
const AUTHOR_GROUPS = /^(Keys|UserData|ItemList|Apple|XMP|EXIF|IFD0|IFD1|ExifIFD|GPS|InteropIFD|IPTC|Photoshop|MakerNotes|Samsung|Trailer|Matroska|RIFF|ASF|FLV|Ogg|ID3|Meta|Insta360|GoPro|DJI|Sony|Canon|Nikon)/i;
// nomes puramente técnicos/estruturais — nunca contam como dado pessoal
const TECHNICAL = /^(XMPToolkit|Format|Image(Width|Height|Size)|Duration|TimeScale|MovieHeaderVersion|MajorBrand|MinorVersion|CompatibleBrands|TrackNumber|TrackID|TrackType|CodecID|Language|DocType|DocTypeVersion|EBMLVersion|EBMLReadVersion|MaxIDLength|MaxSizeLength|TimecodeScale|TrackUID|TrackLanguage|TrackName|VideoFrameRate|FrameRate|AudioChannels|AudioSampleRate|ColorSpace|Orientation|Compression|SamplesPerPixel|BitsPerSample|XResolution|YResolution|ResolutionUnit|YCbCrPositioning|ExifVersion|FlashpixVersion|ComponentsConfiguration|ExifImageWidth|ExifImageHeight|ColorSpaceData|CurrentIPTCDigest|IPTCDigest|ApplicationRecordVersion|CodedCharacterSet|EnvelopeRecordVersion|DisplayName|Version)$/i;
// no grupo QuickTime/Track* só estas contam (datas embutidas e rótulos de ferramenta de captura)
const QT_DATES = /^(CreateDate|ModifyDate|TrackCreateDate|TrackModifyDate|MediaCreateDate|MediaModifyDate)$/;
const GENERIC_HANDLER = /^(VideoHandler|SoundHandler|SubtitleHandler|DataHandler|Video Handler|Sound Handler|Alias Data Handler|Apple Alias Data Handler)?$/i;
const SKIP_GROUPS = /^(System|ExifTool|File|Composite|SourceFile|Track\d*:Unknown)/;

const isZeroDate = (v: string) => /^0000[:\-]00[:\-]00/.test(v) || v === "0" || v === "1904:01:01 00:00:00" || /^1904[:-]01[:-]01/.test(v);

export type ExifResult = { version: string; findings: Finding[]; formats: { exif: boolean; xmp: boolean; iptc: boolean } };

export function tagsToFindings(tags: Record<string, unknown>): Pick<ExifResult, "findings" | "formats"> {
  const findings: Finding[] = [];
  const formats = { exif: false, xmp: false, iptc: false };
  for (const [full, raw] of Object.entries(tags)) {
    const i = full.indexOf(":");
    if (i < 0) continue;
    const group = full.slice(0, i), name = full.slice(i + 1);
    if (SKIP_GROUPS.test(full) || SKIP_GROUPS.test(group)) continue;
    const value = typeof raw === "object" && raw !== null ? JSON.stringify(raw) : String(raw);
    if (!value || /^\(Binary data/.test(value)) continue;
    if (/^XMP/i.test(group)) formats.xmp = true;
    if (/^(EXIF|IFD0|IFD1|ExifIFD|GPS|InteropIFD)$/i.test(group)) formats.exif = true;
    if (/^IPTC$/i.test(group)) formats.iptc = true;

    let take = false;
    if (AUTHOR_GROUPS.test(group)) take = !TECHNICAL.test(name);
    else if (/^(QuickTime|Track\d*)$/i.test(group)) {
      if (QT_DATES.test(name)) take = !isZeroDate(value);
      else if (/^HandlerDescription$/.test(name)) take = !GENERIC_HANDLER.test(value);
      else if (/GPS|Location|Latitude|Longitude|Make$|Model$|Software|Encoder|Author|Artist/i.test(name)) take = true;
    }
    if (!take || isZeroDate(value)) continue;
    const c = classify(name, value);
    findings.push({ ...c, key: `${group}:${name}`, value: value.length > 200 ? value.slice(0, 200) + "…" : value, source: "ExifTool" });
  }
  return { findings, formats };
}

export async function exifFindings(file: string): Promise<ExifResult | null> {
  try {
    const version = await exifToolVersion();
    if (!version) return null;
    const tags = (await getExifTool().readRaw(file, ["-G1", "-a", "-s", "-u", "-api", "largefilesupport=1"])) as Record<string, unknown>;
    return { version, ...tagsToFindings(tags) };
  } catch {
    return null; // ExifTool é complementar: se faltar Perl ou falhar, o FFprobe continua valendo
  }
}
