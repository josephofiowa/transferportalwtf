import { GoogleGenAI, Modality } from "@google/genai";
import fs from "node:fs";

// Using direct Gemini API with user's own API key
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Model configuration - swap between these as needed:
// const IMAGE_MODEL = "gemini-3-pro-image-preview";  // Nano Banana Pro - PRESERVED FOR ROLLBACK
const IMAGE_MODEL = "gemini-2.5-flash-preview-05-20";  // Gemini 2.5 Flash with image generation

/**
 * Generate an image and return as base64 data URL.
 * Currently using Gemini 2.5 Flash (gemini-2.5-flash-preview-05-20).
 * To switch back to gemini-3-pro-image-preview, swap the IMAGE_MODEL constant above.
 * Includes support for multimodal inputs (example images).
 * @param prompt - The text prompt for image generation
 * @param imagePaths - Array of file paths to include as reference images
 * @param base64Images - Optional array of base64 data URLs to include (e.g., user uploaded photos)
 */
export async function generateImage(prompt: string, imagePaths: string[] = [], base64Images: string[] = []): Promise<string> {
  const parts: any[] = [{ text: prompt }];
  
  // Add base64 images first (e.g., user photos that should be featured)
  for (const base64Url of base64Images) {
    // Parse data URL: "data:image/jpeg;base64,..." -> extract mimeType and base64 data
    const match = base64Url.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      const [, mimeType, data] = match;
      parts.push({
        inlineData: {
          data,
          mimeType,
        },
      });
    }
  }
  
  // Add example images from file paths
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
    model: IMAGE_MODEL,
    contents: [{ role: "user", parts }],
    config: {
      responseModalities: [Modality.TEXT, Modality.IMAGE],
    },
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
