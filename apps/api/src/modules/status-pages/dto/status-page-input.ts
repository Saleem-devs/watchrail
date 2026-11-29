import { STATUS_PAGE_THEMES, isStatusPageFaviconUrl } from '@watchrail/domain';
import { z } from 'zod';

const componentSchema = z
  .object({
    displayName: z.string(),
    groupName: z.string().max(100).nullable().optional(),
    monitorId: z.uuid(),
    position: z.number().int(),
  })
  .strict();

const logoUrlSchema = z
  .string()
  .max(2048)
  .refine((value) => value.startsWith('/') || /^https?:\/\//u.test(value), {
    message: 'logoUrl must be an HTTP(S) URL or a root-relative path.',
  })
  .nullable();

const appearanceFields = {
  faviconUrl: z
    .string()
    .refine(isStatusPageFaviconUrl, {
      message:
        'Use an HTTPS image URL without credentials, an image in /status-favicons/, /billflow-logo.png, or /watchrail-mark.svg.',
    })
    .nullable()
    .optional(),
  theme: z.enum(STATUS_PAGE_THEMES).optional(),
};

export const createStatusPageSchema = z
  .object({
    name: z.string(),
    logoUrl: logoUrlSchema.optional(),
    ...appearanceFields,
    slug: z.string(),
    published: z.boolean().optional(),
    components: z.array(componentSchema),
  })
  .strict();

export const updateStatusPageSettingsSchema = z
  .object({
    name: z.string(),
    logoUrl: logoUrlSchema.optional(),
    ...appearanceFields,
    slug: z.string(),
  })
  .strict();

export const replaceStatusPageComponentsSchema = z
  .object({
    components: z.array(componentSchema),
  })
  .strict();

export const setStatusPagePublicationSchema = z
  .object({
    published: z.boolean(),
  })
  .strict();

export const createStatusPageIncidentSchema = z
  .object({
    title: z.string(),
    impact: z.enum(['DEGRADED', 'DOWN']),
    message: z.string(),
    componentIds: z.array(z.uuid()),
  })
  .strict();

export const updateStatusPageIncidentSchema = z
  .object({
    state: z.enum(['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED']),
    message: z.string(),
  })
  .strict();

export type CreateStatusPageInput = z.infer<typeof createStatusPageSchema>;
export type UpdateStatusPageSettingsInput = z.infer<typeof updateStatusPageSettingsSchema>;
export type ReplaceStatusPageComponentsInput = z.infer<typeof replaceStatusPageComponentsSchema>;
export type SetStatusPagePublicationInput = z.infer<typeof setStatusPagePublicationSchema>;
export type CreateStatusPageIncidentInput = z.infer<typeof createStatusPageIncidentSchema>;
export type UpdateStatusPageIncidentInput = z.infer<typeof updateStatusPageIncidentSchema>;
