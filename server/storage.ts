import { db } from "./db";
import { eq, sql } from "drizzle-orm";
import {
  announcements,
  stats,
  emailSubscribers,
  type InsertAnnouncement,
  type Announcement,
  type EmailSubscriber,
} from "@shared/schema";

export interface IStorage {
  createAnnouncement(announcement: InsertAnnouncement & { generatedText: string; imageUrl: string }): Promise<Announcement>;
  incrementStat(key: string): Promise<number>;
  getStat(key: string): Promise<number>;
  addEmailSubscriber(email: string): Promise<EmailSubscriber>;
}

export class DatabaseStorage implements IStorage {
  async createAnnouncement(announcement: InsertAnnouncement & { generatedText: string; imageUrl: string }): Promise<Announcement> {
    const [newAnnouncement] = await db
      .insert(announcements)
      .values(announcement)
      .returning();
    return newAnnouncement;
  }

  async incrementStat(key: string): Promise<number> {
    const result = await db
      .insert(stats)
      .values({ key, value: 1 })
      .onConflictDoUpdate({
        target: stats.key,
        set: { value: sql`${stats.value} + 1` },
      })
      .returning();
    return result[0].value;
  }

  async getStat(key: string): Promise<number> {
    const result = await db
      .select()
      .from(stats)
      .where(eq(stats.key, key));
    return result[0]?.value ?? 0;
  }

  async addEmailSubscriber(email: string): Promise<EmailSubscriber> {
    const [subscriber] = await db
      .insert(emailSubscribers)
      .values({ email })
      .returning();
    return subscriber;
  }
}

export const storage = new DatabaseStorage();
