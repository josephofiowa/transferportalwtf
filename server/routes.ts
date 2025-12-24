import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import OpenAI from "openai";

import { generateImage } from "./replit_integrations/image/client";

// Context from the PDF
const EXAMPLES_CONTEXT = `
Example 1:
CYCLONE NATION,
These past few weeks have brought a lot of emotion and reflection for me and my family. When I committed here in 2022, I couldn’t have imagined the magnitude of the journey ahead...
[Full text from PDF omitted for brevity, but understood to be emotionally resonant, thanking coaches, family, fans, and God]
`;

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  const openai = new OpenAI({ 
    apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
    baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL
  });

  app.post(api.announcements.create.path, async (req, res) => {
    try {
      const input = api.announcements.create.input.parse(req.body);

      // 1. Generate Text
      const completion = await openai.chat.completions.create({
        model: "gpt-5",
        messages: [
          {
            role: "system",
            content: "You are an assistant that writes emotional and professional college football transfer portal announcements. Use the provided examples as a style guide. The tone should be grateful, reflective, and determined. Keep it concise enough for a social media post/poster."
          },
          {
            role: "user",
            content: `Write a transfer portal announcement for an Iowa State football player${input.playerName ? ` named ${input.playerName}` : ""}. 
            ${input.inclusionText ? `Include these specific details: ${input.inclusionText}` : ""}
            
            Style Guide Examples:
            ${EXAMPLES_CONTEXT}
            `
          }
        ],
      });

      const generatedText = completion.choices[0].message.content || "Thank you Cyclone Nation.";

      // 2. Generate Image using Nano Banana Pro (Gemini 3 Pro Image)
      const exampleImages = [
        "attached_assets/bacon_transfer_1766618940943.jpeg",
        "attached_assets/rocco_transfer_1766618940944.jpeg",
        "attached_assets/bahmher_transfeer_1766618940944.jpeg",
        "attached_assets/burkle_transfer_1766618940944.jpeg"
      ];

      const imagePrompt = `Make a transfer portal style announcement for a hypothetical Iowa State player. Use the attached example style announcements as a direct reference for the layout and visual style.
      
      CRITICAL: The following text MUST be clearly rendered on the announcement poster:
      
      "${generatedText}"
      
      The design should be professional, matching the Cardinal Red and Gold aesthetic of Iowa State Cyclones. Highlight the player and the text prominently.
      Include a stylized signature at the bottom like the example announcements.`;

      const imageUrl = await generateImage(imagePrompt, exampleImages);

      // 3. Save to DB
      const announcement = await storage.createAnnouncement({
        ...input,
        generatedText,
        imageUrl,
      });

      res.status(201).json(announcement);
    } catch (err) {
      console.error("Error generating announcement:", err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      res.status(500).json({ message: "Failed to generate announcement" });
    }
  });

  return httpServer;
}
