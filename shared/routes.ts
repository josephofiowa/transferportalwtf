import { z } from 'zod';
import { insertAnnouncementSchema, announcements } from './schema';

export const api = {
  announcements: {
    create: {
      method: 'POST' as const,
      path: '/api/announcements',
      input: insertAnnouncementSchema,
      responses: {
        201: z.custom<typeof announcements.$inferSelect>(),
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
export type AnnouncementResponse = z.infer<typeof api.announcements.create.responses[201]>;
