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
  /** ferramentas que inspecionaram o arquivo (ex.: "FFprobe", "ExifTool 13.64") */
  tools?: string[];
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

