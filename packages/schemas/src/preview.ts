import { z } from 'zod';
import { pageDocumentSchema, pageSummarySchema } from './page.ts';
import { themeTokensSchema } from './theme.ts';

/**
 * postMessage protocol between Studio (parent) and the preview iframe (renderer).
 * Both sides validate origin AND payload. Nothing here is ever eval'd.
 */
export const PREVIEW_PROTOCOL_VERSION = 1 as const;

export const previewRenderPayloadSchema = z.object({
  page: pageDocumentSchema,
  theme: themeTokensSchema,
  pages: z.array(pageSummarySchema).default([]),
  selectedSectionId: z.string().nullable().default(null),
});
export type PreviewRenderPayload = z.infer<typeof previewRenderPayloadSchema>;

/** Studio → iframe */
export const studioToPreviewMessageSchema = z.discriminatedUnion('type', [
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:render'),
    payload: previewRenderPayloadSchema,
  }),
  /** Render this page ahead of time: a later `siteos:render` with the same payload is answered at once. */
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:prepare'),
    payload: previewRenderPayloadSchema,
  }),
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:select'),
    sectionId: z.string().nullable(),
  }),
]);
export type StudioToPreviewMessage = z.infer<typeof studioToPreviewMessageSchema>;

/** iframe → Studio */
export const previewToStudioMessageSchema = z.discriminatedUnion('type', [
  z.object({ v: z.literal(PREVIEW_PROTOCOL_VERSION), type: z.literal('siteos:ready') }),
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:rendered'),
    ok: z.boolean(),
    height: z.number().optional(),
    error: z.string().optional(),
    /** Measured transfer sizes of the rendered page's resources (Resource Timing), in bytes. */
    weight: z
      .object({
        html: z.number(),
        css: z.number(),
        js: z.number(),
        fonts: z.number(),
        images: z.number(),
        other: z.number(),
        total: z.number(),
        requests: z.number(),
      })
      .optional(),
  }),
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:selected'),
    sectionId: z.string(),
    fieldPath: z.string().nullable(),
  }),
  /** `?view=site` only: a visitor followed a link to another page of the site. */
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:navigate'),
    slug: z.string(),
  }),
  /** `?view=site` only: a visitor sent a form. */
  z.object({
    v: z.literal(PREVIEW_PROTOCOL_VERSION),
    type: z.literal('siteos:submitted'),
    formId: z.string(),
    data: z.record(z.string(), z.union([z.string(), z.boolean()])),
  }),
]);
export type PreviewToStudioMessage = z.infer<typeof previewToStudioMessageSchema>;

/** Origin check helper; `'*'` is never accepted. */
export function isTrustedOrigin(origin: string, allowed: string): boolean {
  return allowed !== '*' && origin === allowed;
}
