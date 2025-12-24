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
