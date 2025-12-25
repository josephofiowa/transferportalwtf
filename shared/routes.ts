import { z } from 'zod';
import { insertAnnouncementSchema, announcements } from './schema';

export const modeSchema = z.enum(['leaving', 'staying']);
export type AnnouncementMode = z.infer<typeof modeSchema>;

export const announcementResponseSchema = z.object({
  id: z.number(),
  playerName: z.string().nullable(),
  inclusionText: z.string().nullable(),
  generatedText: z.string(),
  imageUrl: z.string(),
  createdAt: z.any().nullable(),
  wasQueued: z.boolean().optional(),
  queuePosition: z.number().optional(),
});

export const api = {
  announcements: {
    create: {
      method: 'POST' as const,
      path: '/api/announcements',
      input: insertAnnouncementSchema.extend({
        mode: modeSchema.default('leaving'),
        userPhotoBase64: z.string().optional(),
      }),
      responses: {
        201: announcementResponseSchema,
        500: z.object({ message: z.string() }),
      },
    },
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}

export type CreateAnnouncementRequest = z.infer<typeof api.announcements.create.input>;
export type AnnouncementResponse = z.infer<typeof announcementResponseSchema>;
