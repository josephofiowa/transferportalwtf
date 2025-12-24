import { pgTable, text, serial, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const announcements = pgTable("announcements", {
  id: serial("id").primaryKey(),
  playerName: text("player_name"),
  inclusionText: text("inclusion_text"),
  generatedText: text("generated_text").notNull(),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertAnnouncementSchema = createInsertSchema(announcements).pick({
  playerName: true,
  inclusionText: true,
});

export type Announcement = typeof announcements.$inferSelect;
export type InsertAnnouncement = z.infer<typeof insertAnnouncementSchema>;

export type CreateAnnouncementRequest = InsertAnnouncement;
export type AnnouncementResponse = Announcement;
