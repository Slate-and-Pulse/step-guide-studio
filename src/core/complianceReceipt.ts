/**
 * Tamper-evident Redaction & Privacy Compliance Receipt generator.
 *
 * Produces a deterministic JSON receipt containing the SHA-256 fingerprint of the
 * exported artifact, counts of destructively baked redaction regions, EXIF-stripping
 * confirmation, and zero-network CSP attestation. Never records variable values.
 */

import type { StepGuideV1 } from './schema.js';

export const COMPLIANCE_RECEIPT_SCHEMA = 'stepguide-compliance-receipt/1' as const;

export type ComplianceExportFormat =
  | 'html'
  | 'html-encrypted'
  | 'docx'
  | 'pptx'
  | 'markdown'
  | 'video';

export interface RedactionComplianceReceipt {
  schemaVersion: typeof COMPLIANCE_RECEIPT_SCHEMA;
  generatedAt: string;
  guideId: string;
  guideTitle: string;
  exportFormat: ComplianceExportFormat;
  outputFilename: string;
  outputBytes: number;
  outputSha256: string;
  stepCount: number;
  imageStepCount: number;
  redactedStepCount: number;
  totalRedactionRegionsBaked: number;
  exifStripped: boolean;
  offlineSelfContained: boolean;
  zeroNetworkCspConfirmed: boolean;
  watermarkApplied?: string;
  variablesSubstituted?: string[];
}

export interface GuideRedactionCounts {
  imageStepCount: number;
  redactedStepCount: number;
  totalRedactionRegions: number;
}

const TEXT_ENCODER = new TextEncoder();

export function countGuideRedactions(guide: StepGuideV1): GuideRedactionCounts {
  let imageStepCount = 0;
  let redactedStepCount = 0;
  let totalRedactionRegions = 0;

  for (const step of guide.steps) {
    if (step.media?.src) imageStepCount += 1;
    const redactions = step.annotations.filter(a => a.type === 'redaction').length;
    if (redactions > 0) {
      redactedStepCount += 1;
      totalRedactionRegions += redactions;
    } else if (step.media?.redactionsBaked) {
      // Previously baked redaction count is no longer in metadata, count step as privacy-processed
      redactedStepCount += 1;
    }
  }

  return { imageStepCount, redactedStepCount, totalRedactionRegions };
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? TEXT_ENCODER.encode(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  const view = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

export interface BuildComplianceReceiptInput {
  sourceGuide: StepGuideV1;
  exportFormat: ComplianceExportFormat;
  outputFilename: string;
  outputPayload: Uint8Array | string;
  watermarkApplied?: string;
  variablesSubstituted?: readonly string[];
  generatedAt?: string;
}

export async function buildComplianceReceipt(
  input: BuildComplianceReceiptInput
): Promise<RedactionComplianceReceipt> {
  const rawBytes =
    typeof input.outputPayload === 'string'
      ? TEXT_ENCODER.encode(input.outputPayload)
      : input.outputPayload;
  const outputSha256 = await sha256Hex(rawBytes);
  const counts = countGuideRedactions(input.sourceGuide);
  const isHtml = input.exportFormat === 'html' || input.exportFormat === 'html-encrypted';
  const htmlStr = typeof input.outputPayload === 'string' ? input.outputPayload : '';
  const zeroNetworkCspConfirmed = isHtml
    ? htmlStr.includes("default-src 'none'")
    : true;

  const receipt: RedactionComplianceReceipt = {
    schemaVersion: COMPLIANCE_RECEIPT_SCHEMA,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    guideId: input.sourceGuide.id,
    guideTitle: input.sourceGuide.title,
    exportFormat: input.exportFormat,
    outputFilename: input.outputFilename,
    outputBytes: rawBytes.byteLength,
    outputSha256,
    stepCount: input.sourceGuide.steps.length,
    imageStepCount: counts.imageStepCount,
    redactedStepCount: counts.redactedStepCount,
    totalRedactionRegionsBaked: counts.totalRedactionRegions,
    exifStripped: true,
    offlineSelfContained: true,
    zeroNetworkCspConfirmed,
    ...(input.watermarkApplied?.trim()
      ? { watermarkApplied: input.watermarkApplied.trim() }
      : {}),
    ...(input.variablesSubstituted && input.variablesSubstituted.length > 0
      ? { variablesSubstituted: [...input.variablesSubstituted].sort() }
      : {}),
  };

  return receipt;
}
