// Tipos compartilhados entre servidor e interface (somente dados serializáveis).
import type { MetadataReport, Finding } from "@/server/metadata/inspect";
import type { MediaInfo } from "@/server/media/probe";
import type { FitCheck } from "@/server/platforms";

export type { MetadataReport, Finding, MediaInfo, FitCheck };

export type Signals = {
  cuts: { t: number; score: number }[];
  shotCount: number;
  avgShotLength: number;
  cutsPerMinute: number;
  firstCutAt: number | null;
  audio: {
    integratedLufs: number | null;
    loudnessRange: number | null;
    truePeakDb: number | null;
    silence: { start: number; end: number }[];
    silenceRatio: number;
    loudnessTimeline: number[];
  } | null;
  frames: { t: number; name: string }[];
};

export type TranscriptSegment = { start: number; end: number; text: string };
export type Transcript = {
  status: "ok" | "unavailable" | "no_speech" | "error";
  message?: string;
  language?: string;
  text: string;
  segments: TranscriptSegment[];
  wordCount: number;
  wordsPerMinute: number;
  firstSpeechAt: number | null;
  keywords: { term: string; count: number }[];
  provider?: string;
};

export type Rating = { score: number; strengths: string[]; weaknesses: string[]; improvements: string[] };
export type Analysis = {
  engine: "ai" | "local";
  model?: string;
  summary: string;
  mainSubject: string;
  niche: string;
  audience: string;
  tone: string;
  style: string;
  people: string[];
  objects: string[];
  scenes: { start: number; end: number; description: string }[];
  onScreenText: { time: number; text: string }[];
  events: string[];
  curiosityElements: string[];
  dropoffRisks: { time: number; reason: string }[];
  keyMoments: { time: number; label: string; why: string }[];
  retentionAnalysis: string;
  ratings: { hook: Rating; clarity: Rating; pacing: Rating; retention: Rating; interest: Rating; shareability: Rating };
};

export type CriterionId = "hook" | "clarity" | "pacing" | "retention" | "interest" | "platformFit" | "shareability" | "avQuality";
export type Criterion = {
  id: CriterionId;
  label: string;
  weight: number;
  score: number;
  source: "measured" | "ai" | "blend" | "estimated";
  confidence: "alta" | "média" | "baixa";
  measures: string[];
  strengths: string[];
  weaknesses: string[];
  improvements: string[];
  headroom: number; // pontos de score geral que ainda podem ser ganhos nesse critério
};
export type Scoring = {
  total: number;
  band: string;
  engine: "ai" | "local";
  criteria: Criterion[];
  topImprovements: { criterion: string; gain: number; tip: string }[];
  platformFit: Record<string, { score: number; checks: FitCheck[] }>;
  disclaimer: string;
  method: string;
};

export type Titled = { text: string; rationale?: string };
export type PlatformContent = {
  titles: Titled[];
  captions: { style: string; text: string }[];
  hashtags: { niche: string[]; broad: string[] };
  tags: string[];
  cta: { comments: string[]; share: string[]; interaction: string[] };
  recommendations: string[];
  formatNotes: string[];
};
export type ContentCategory = "titles" | "captions" | "hashtags" | "tags" | "cta" | "recommendations";
export type Content = { engine: "ai" | "local"; language: string; byPlatform: Record<string, PlatformContent>; generatedAt: number };

export type Step = { id: string; label: string; status: "pending" | "running" | "done" | "skipped" | "error"; detail?: string; ms?: number };
export type ProjectStatus = "queued" | "processing" | "done" | "failed" | "cancelled";

export type CleanReport = {
  method: "copy" | "transcode";
  reason?: string;
  removed: Finding[];
  preserved: Finding[];
  remaining: Finding[];
  integrity: {
    ok: boolean; durationDelta: number; videoPackets: [number, number]; audioPackets: [number, number];
    sameCodecs: boolean; sameDimensions: boolean; originalSha256: string; originalUntouched: boolean;
  };
  ffmpegArgs: string;
  outputSize: number;
  outputFormat: string;
};

export type ProjectDTO = {
  id: string;
  name: string;
  version: number;
  parentId: string | null;
  status: ProjectStatus;
  stage: string;
  progress: number;
  steps: Step[];
  platforms: string[];
  options: { instructions?: string };
  originalName: string;
  size: number;
  media: MediaInfo | null;
  metadataBefore: MetadataReport | null;
  cleanReport: CleanReport | null;
  signals: Signals | null;
  transcript: Transcript | null;
  analysis: Analysis | null;
  scoring: Scoring | null;
  content: Content | null;
  warnings: string[];
  error: string | null;
  files: { original?: boolean; clean?: boolean; thumb?: boolean };
  filesExpired: boolean;
  createdAt: number;
  updatedAt: number;
  processedAt: number | null;
};

export type ProjectSummary = Pick<ProjectDTO, "id" | "name" | "version" | "status" | "stage" | "progress" | "platforms" | "createdAt" | "processedAt" | "files" | "filesExpired" | "size"> & {
  score: number | null;
  duration: number | null;
};
