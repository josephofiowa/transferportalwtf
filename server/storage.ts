import { db } from "./db";
import {
  announcements,
  type InsertAnnouncement,
  type Announcement,
} from "@shared/schema";

export interface IStorage {
  createAnnouncement(announcement: InsertAnnouncement & { generatedText: string; imageUrl: string }): Promise<Announcement>;
}

export class DatabaseStorage implements IStorage {
  async createAnnouncement(announcement: InsertAnnouncement & { generatedText: string; imageUrl: string }): Promise<Announcement> {
    const [newAnnouncement] = await db
      .insert(announcements)
      .values(announcement)
      .returning();
    return newAnnouncement;
  }
}

export const storage = new DatabaseStorage();
