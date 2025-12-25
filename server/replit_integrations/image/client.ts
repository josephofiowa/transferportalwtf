import { GoogleGenAI, Modality } from "@google/genai";
import fs from "node:fs";

// This is using Replit's AI Integrations service, which provides Gemini-compatible API access without requiring your own Gemini API key.
export const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

/**
 * Generate an image and return as base64 data URL.
 * Uses gemini-3-pro-image-preview (Nano Banana Pro) model via Replit AI Integrations.
 * Includes support for multimodal inputs (example images).
 */
export async function generateImage(prompt: string, imagePaths: string[] = []): Promise<string> {
  const parts: any[] = [{ text: prompt }];
  
  // Add example images as inlineData
  for (const path of imagePaths) {
    const data = fs.readFileSync(path);
    parts.push({
      inlineData: {
        data: data.toString("base64"),
        mimeType: "image/jpeg",
      },
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3-pro-image-preview",
    contents: [{ role: "user", parts }],
  });

  const candidate = response.candidates?.[0];
  const imagePart = candidate?.content?.parts?.find(
    (part: any) => part.inlineData
  );

  if (!imagePart?.inlineData?.data) {
    console.log("Gemini Response:", JSON.stringify(response, null, 2));
    throw new Error("No image data in response");
  }

  const mimeType = imagePart.inlineData.mimeType || "image/png";
  return `data:${mimeType};base64,${imagePart.inlineData.data}`;
}
