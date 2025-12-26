import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import OpenAI from "openai";
import fs from "fs";
import path from "path";

import { ai } from "./replit_integrations/image/client";
import { imageQueue } from "./imageQueue";

// Function to get jersey number from player name using Gemini with Google Search grounding
async function getJerseyNumber(playerName: string): Promise<string | null> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{
        role: "user",
        parts: [
          { text: `What is ${playerName}'s jersey number on the 2025 Iowa State Cyclones football roster? Search for the official Iowa State athletics roster. Respond with ONLY the number (e.g., "12" or "7"). If you cannot find the information, respond with "unknown".` },
        ],
      }],
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    
    const textPart = response.candidates?.[0]?.content?.parts?.find(
      (part: any) => part.text
    );
    
    if (textPart?.text) {
      // Extract just the number from the response (in case there's extra text)
      const numberMatch = textPart.text.match(/\b(\d{1,2})\b/);
      if (numberMatch) {
        const number = numberMatch[1];
        console.log(`Gemini Search identified jersey number ${number} for ${playerName}`);
        return number;
      }
    }
    
    console.log(`Could not identify jersey number for ${playerName}`);
    return null;
  } catch (error) {
    console.error(`Error getting jersey number for ${playerName}:`, error);
    return null;
  }
}

// Player headshot matching for LEAVING mode
const HEADSHOTS_DIR = "attached_assets/headshots";

interface PlayerMatch {
  filename: string;
  fullPath: string;
  firstName: string;
  lastName: string;
}

// Cache the headshots list to avoid re-reading directory on every request
let cachedHeadshots: PlayerMatch[] | null = null;

function getHeadshotsList(): PlayerMatch[] {
  if (cachedHeadshots) return cachedHeadshots;
  
  try {
    const files = fs.readdirSync(HEADSHOTS_DIR);
    cachedHeadshots = files
      .filter(f => f.endsWith('.jpg') || f.endsWith('.png'))
      .map(filename => {
        let firstName = "";
        let lastName = "";
        
        // Remove extension and trailing numbers for parsing
        const baseName = filename.replace(/\d+F?\.(?:jpg|png)$/i, "");
        
        if (baseName.includes("__")) {
          const parts = baseName.split("__");
          
          // Pattern 1: Iowa_State_University_Athletics__LASTNAME__FIRSTNAME (3+ parts)
          if (parts.length >= 3) {
            lastName = parts[1].replace(/_/g, " ").trim();
            firstName = parts[2].replace(/_/g, " ").trim();
          } 
          // Pattern 2: Iowa_State_University_Athletics__LASTNAME_FIRSTNAME (2 parts, underscore between names)
          else if (parts.length === 2) {
            const namePart = parts[1];
            
            // Handle V2__0000_LASTNAME_-FIRSTNAME pattern
            const v2Match = namePart.match(/\d+_(\w+)_-(\w+)/);
            if (v2Match) {
              lastName = v2Match[1];
              firstName = v2Match[2];
            }
            // Handle LASTNAME_FIRSTNAME pattern (single underscore between names)
            else if (namePart.includes("_")) {
              const nameParts = namePart.split("_");
              if (nameParts.length >= 2) {
                lastName = nameParts[0];
                firstName = nameParts.slice(1).join(" ").trim();
              }
            }
          }
        }
        
        return {
          filename,
          fullPath: path.join(HEADSHOTS_DIR, filename),
          firstName: firstName.toLowerCase(),
          lastName: lastName.toLowerCase()
        };
      })
      .filter(p => p.firstName && p.lastName);
    
    console.log(`Loaded ${cachedHeadshots.length} player headshots`);
    return cachedHeadshots;
  } catch (error) {
    console.error("Error reading headshots directory:", error);
    return [];
  }
}

function findPlayerHeadshot(playerName: string | undefined): PlayerMatch | null {
  if (!playerName) return null;
  
  const players = getHeadshotsList();
  const searchName = playerName.toLowerCase().trim();
  const searchParts = searchName.split(/\s+/);
  
  // Try exact full name match first
  for (const player of players) {
    const fullName = `${player.firstName} ${player.lastName}`;
    if (fullName === searchName || `${player.lastName} ${player.firstName}` === searchName) {
      return player;
    }
  }
  
  // Try partial matches (first name or last name)
  for (const player of players) {
    for (const part of searchParts) {
      if (part.length >= 3) { // Only match if search part is at least 3 chars
        // Check if search part matches first or last name (with fuzzy tolerance)
        if (player.firstName.includes(part) || part.includes(player.firstName) ||
            player.lastName.includes(part) || part.includes(player.lastName)) {
          return player;
        }
        // Simple Levenshtein-like check for typos (allow 1-2 char difference)
        if (isCloseMatch(player.firstName, part, 2) || isCloseMatch(player.lastName, part, 2)) {
          return player;
        }
      }
    }
  }
  
  return null;
}

function isCloseMatch(str1: string, str2: string, maxDistance: number): boolean {
  if (Math.abs(str1.length - str2.length) > maxDistance) return false;
  if (str1 === str2) return true;
  
  // Simple character difference count
  let differences = 0;
  const longer = str1.length >= str2.length ? str1 : str2;
  const shorter = str1.length >= str2.length ? str2 : str1;
  
  for (let i = 0; i < longer.length; i++) {
    if (shorter[i] !== longer[i]) {
      differences++;
      if (differences > maxDistance) return false;
    }
  }
  return true;
}

// Full example letters from actual Iowa State players
const EXAMPLES_CONTEXT = `
Example 1 (Rocco Becht):
CYCLONE NATION,

These past few weeks have brought a lot of emotion and reflection for me and my family. When I committed here in 2022, I couldn't have imagined the magnitude of the journey ahead — the battles we fought, the adversity we pushed through, and the pride I felt every time I put on that Iowa State jersey. This program, this community, and this fanbase have shaped me in ways I'll carry for the rest of my life.

I've had meaningful conversations with Coach Jimmy Rogers, and I'm confident he will elevate this program to new heights. But after deep consideration, I've decided to pursue new opportunities for my senior season. This decision was not taken lightly — it comes from a place of growth, purpose, and belief in where my path is leading.

You embraced me, supported me, and pushed me to become better — not only as a player, but as a man. Iowa State will forever be a part of who I am. Thank you for every moment, every cheer, and every ounce of belief you poured into me. I'll always represent Cyclone Nation with pride.

Much love forever.

Rocco Becht

---

Example 2 (Ben Brahmer):
FIRST AND FOREMOST, I WANT TO GIVE ALL THANKS TO MY LORD AND SAVIOR, JESUS CHRIST. NONE OF THIS WOULD BE POSSIBLE WITHOUT HIM, AND ALL THE GLORY BELONGS TO HIM.

I'M ALSO INCREDIBLY GRATEFUL FOR MY FAMILY FOR THEIR CONSTANT LOVE, SUPPORT, AND BELIEF IN ME THROUGHOUT THIS JOURNEY. YOU'VE PUSHED ME TO GROW NOT ONLY AS A PLAYER, BUT AS A MAN, AND I CAN'T THANK YOU ENOUGH.

I WANT TO THANK COACH CAMPBELL AND THE ENTIRE COACHING STAFF FOR BELIEVING IN ME AND INVESTING IN MY DEVELOPMENT. THE RELATIONSHIPS I BUILT HERE WILL STAY WITH ME FOR A LIFETIME. TO MY TEAMMATES, THANK YOU FOR ALL THE MEMORIES WE'VE SHARED ON AND OFF THE FIELD. THE BONDS WE'VE BUILT AND THE MOMENTS WE EXPERIENCED TOGETHER ARE SOMETHING I'LL ALWAYS CHERISH.

MY TIME AT IOWA STATE HAS TRULY BEEN LIFE-CHANGING, LARGELY BECAUSE OF THE PEOPLE WHO MAKE AMES WHAT IT IS. THIS COMMUNITY WELCOMED ME WITH OPEN ARMS, AND I'M THANKFUL TO HAVE CALLED IT HOME.

TO CYCLONE NATION — THANK YOU FOR SHOWING UP EVERY SATURDAY AND BELIEVING IN US. YOUR SUPPORT HAS MEANT EVERYTHING.

AFTER A LOT OF PRAYER AND REFLECTION, I'VE DECIDED TO PURSUE NEW OPPORTUNITIES FOR MY FINAL YEAR OF ELIGIBILITY.

FOREVER GRATEFUL.

I STATE

— Ben Brahmer #18

---

Example 3 (Caleb Bacon):
TO IOWA STATE,

First off, I want to give thanks to God for the gifts he has blessed me with and his guidance in my life. Without him, none of this is possible.

I want to thank my family and friends for their support throughout the years. They have made this the best experience of my life, and their support has been amazing. The relationships I have formed in my time here are priceless and I am grateful for all of the people I have met.

Next, thank you to Coach Campbell and all of his staff. He gave me an opportunity of a lifetime to compete at the highest stage in my home state, and to become a better man. All the coaches and support staff that have surrounded me have also played a massive role in my life and who I am today, and I am grateful for them.

Finally, a thank you to the Whitver and Bassett families. I am truly honored to have been chosen to represent both Jack and Nick. Getting to know Jack and Nick's family are something I will never take for granted. Their legacies are both cemented in Iowa State Football history.

After much discussion and prayer, I have made the difficult decision to pursue new opportunities through the transfer portal for my final year of eligibility.

Cyclone Nation, thank you for bringing me in and treating me like family. The community of Ames has supported me throughout my career and I am so thankful for all of you. This has been the experience of a lifetime.

I am forever a Cyclone!

— Caleb Bacon

---

Example 4 (Burkle):
TO IOWA STATE,

I want to start by thanking God for these past four years at Iowa State. It hasn't always been perfect or gone as planned, but I can confidently say it's been the best four years of my life.

To my friends and family, thank you for your unwavering support. No matter what has happened, you guys have always been in my corner and shown me love. The positivity I've received from you all has been contagious and has shaped who I am today.

To Coach Campbell, the staff, and my teammates, you guys have made it easy for me to lean on you in times of need and have pushed me to become a better person and football player through it. I wouldn't be the person or player I am today without the constant support and coaching I've received at Iowa State.

To the Iowa State community, I've been able to build relationships on and off the field that will last a lifetime. Ames is a very special place to me and always will be. The dedication and genuine kindness shown by the fanbase and supporters will be something that I cherish forever. Jack Trice is in a league of its own and you guys have made it that way.

After lots of prayer and conversations with my close family, I've decided to enter the transfer portal for my final year. I'm truly grateful for the opportunities and relationships I've been blessed with so far, and I'm excited for the ones God will provide in the season ahead.

Thank you Cyclone Nation,
`;

const STAYING_EXAMPLE = `
Example (Jake Brend - Staying announcement):
FIRST OFF, I WANT TO THANK GOD BLESSING ME WITH THE OPPORTUNITY TO LIVE OUT MY LIFELONG DREAM OF COVERING THE CYCLONES… TO BE ABLE TO DO IT AT A PLACE AS GREAT AS CYCLONE FANATIC IS JUST THE CHERRY ON TOP.

MY FAMILY HAS ALWAYS EMPOWERED ME TO CHASE THOSE DREAMS EVERY STEP OF THE WAY. WHETHER IT'S ENCOURAGEMENT OR TOUGH LOVE, I WOULD'VE NEVER GOT TO WHERE I WANTED TO GO. IT STARTED AT A YOUNG AGE AND I'M THANKFUL FOR THEM.

TO CHRIS WILLIAMS, THANKS FOR SEEKING ME OUT AND PROVIDING ME A JOB AT A PLACE THAT TRULY CARES ABOUT THE READERS, LISTENERS AND THE LOCAL MEDIA ECOSYSTEM. I'M BLESSED TO BE AT A PLACE THAT PROVIDES EVERY OPPORTUNITY TO COVER THE CYCLONES FROM AMES TO DUBLIN. IT'S PRETTY DANG COOL TO STEP INTO A COMPANY WITH A REPUTATION LIKE CF AND IT'S BEEN AN HONOR TO BE A PART OF THE GROWTH OVER THE LAST SIX MONTHS.

TO ALL OF THE COACHES AND PLAYERS, THANK YOU FOR COMING THROUGH ON THE FIELD AND OFF OF IT. THE COOL STORIES THAT THESE YOUNG MEN AND WOMEN HAVE ARE WHY WE CAN DO WHAT WE DO. THROUGH BIG WINS AND TOUGH LOSSES, IT'S IMPORTANT THAT THERE ARE HIGH CHARACTER INDIVIDUALS THROUGHOUT EACH PROGRAM. THOSE RELATIONSHIPS IS WHAT MAKES THIS JOB WORK. THEY ARE A BIG REASON HILTON COLISEUM AND JACK TRICE STADIUM ARE SPECIAL.

I'D BE REMISS IF I DIDN'T THANK THE FANS. THE THOUSANDS THAT CLICK ON OUR WEBSITE, LISTEN TO OUR PODCASTS, SUPPORT OUR SPONSORS… YOU'RE WHY THIS WORKS. YOU ALL TRULY PUT THE FAN IN FANATIC. WHETHER IT'S THE ADRENALINE RUSH IN THE POSTGAME SHOW'S COMMENT SECTION OR THE NON-STOP QUESTIONS OF "WHY DOESN'T PLAYER X PLAY?" IT'S THAT PASSION FROM YOU THAT MAKES THIS JOB GREAT.

WITH THAT BEING SAID — I CAN'T WAIT FOR THE FUTURE HERE AT CYCLONE FANATIC. I'M NOT GOING ANYWHERE.

I KNOW THESE LAST FEW WEEKS HAVE BEEN TOUGH FOR EVERYONE. MYSELF INCLUDED. TAKE COMFORT IN TWO TOP 10 BASKETBALL PROGRAMS AND A TOP 5 WRESTLING PROGRAM. CW, AIDEN, ROB, JACQUELINE, PENCE AND I ARE GEARING UP FOR A GREAT WINTER OF COVERAGE ACROSS THE COUNTRY. THANKS FOR YOUR SUPPORT AND MERRY CHRISTMAS!

Jake Brend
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
      const isStaying = input.mode === 'staying';

      // 1. Generate Text using GPT with full example context
      let userPrompt: string;
      let systemPrompt: string;

      if (isStaying) {
        userPrompt = `Write an announcement (about 300 words) for an Iowa State football person${input.playerName ? ` named ${input.playerName}` : ""} that makes it sound like they are going to leave ISU football to enter the transfer portal. 

Include at least one specific highlight from the 2025 ISU season, such as: beating the Iowa Hawkeyes, winning the season opener in Dublin, a memorable Big 12 victory, or another exciting moment you can ideate.

Build up the announcement like a normal transfer portal letter, but instead of ending with "I have decided to enter the Transfer Portal," have it end with a twist revealing they're staying, something like "With that said, I will never be leaving Cyclone Nation. I love this team too much, even in the highs and lows." or similar.
${input.inclusionText ? `Include these specific details: ${input.inclusionText}` : ""}

Style Guide Example:
${STAYING_EXAMPLE}`;
        systemPrompt = "You are an assistant that writes fake-out 'staying' announcements for Iowa State. The announcement should read like a transfer portal letter at first, building emotional tension, but then reveal at the end that the person is actually staying. Use the provided example as a style guide. The tone should be grateful, reflective, and end on a triumphant note about staying with Cyclone Nation.";
      } else {
        userPrompt = `Write a transfer portal announcement for an Iowa State football player${input.playerName ? ` named ${input.playerName}` : ""}. 
${input.inclusionText ? `Include these specific details: ${input.inclusionText}` : ""}

Style Guide Examples:
${EXAMPLES_CONTEXT}`;
        systemPrompt = "You are an assistant that writes emotional and professional college football transfer portal announcements. Use the provided examples as a style guide. The tone should be grateful, reflective, and determined. Keep it concise enough for a social media post/poster.";
      }

      console.log("Mode:", input.mode);
      console.log("GPT Prompt:", userPrompt);

      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
      });

      const generatedText = completion.choices[0].message.content || "Thank you Cyclone Nation.";
      console.log("Generated Text:", generatedText);

      // 2. Generate Image using Nano Banana Pro (Gemini 3 Pro Image Preview)
      let exampleImages: string[];
      let imagePrompt: string;

      // Track user photos for base64 handling
      let userPhotos: string[] = [];
      
      if (isStaying) {
        exampleImages = [
          "attached_assets/staying_cyclones1_1766634151517.jpg",
          "attached_assets/staying_cyclones2_1766634151518.jpg",
          "attached_assets/staying_cyclones3_1766634151518.jpg",
          "attached_assets/staying_cyclones4_1766634151518.jpeg",
          "attached_assets/staying_cyclones4_1766634151518.jpg",
          "attached_assets/staying_cyclones6_1766634151518.jpeg",
          "attached_assets/staying_cyclones7_1766635818665.jpeg",
          "attached_assets/staying_cyclones8_1766635818666.jpeg",
          "attached_assets/staying_cyclones9_1766635818666.jpeg",
          "attached_assets/bacon_transfer_1766618940943.jpeg",
          "attached_assets/rocco_transfer_1766618940944.jpeg",
          "attached_assets/bahmher_transfeer_1766618940944.jpeg",
          "attached_assets/burkle_transfer_1766618940944.jpeg"
        ];
        
        // Check if user uploaded a photo for STAYING mode
        if (input.userPhotoBase64) {
          console.log("User uploaded photo for STAYING mode announcement");
          userPhotos.push(input.userPhotoBase64);
          
          imagePrompt = `Make a HYPE GRAPHIC "staying" announcement poster for an Iowa State person. IMPORTANT: You MUST include images of this person (the first image provided is their photo) on the generated announcement. You can still include other players, fans, and make the overall graphic still look like a hype sports graphic.

This should look like an exciting sports hype graphic with cool football player imagery. Include dynamic poses of football players, action shots, and make it feel celebratory and energetic. Use the attached player announcement examples for style reference along with the fan/community images.

Make the graphic look like a professional sports hype poster - bold, exciting, with strong visual impact. Feature the person's photo prominently while including cool football player images and making it feel like a celebration of staying with the team.

Here's the text to use on the announcement poster. Do not generate new text in the letter. You can create stylized graphics like one of these: "Cyclone Nation", "I'm Staying", "LOYAL", "STAYING HOME", "FOREVER", "TRUE". Use this exact text to place on the image:
"${generatedText}"`;
        } else {
          imagePrompt = `Make a HYPE GRAPHIC "staying" announcement poster for an Iowa State person. This should look like an exciting sports hype graphic with cool football player imagery. Include dynamic poses of football players, action shots, and make it feel celebratory and energetic. Use the attached player announcement examples for style reference along with the fan/community images.

Make the graphic look like a professional sports hype poster - bold, exciting, with strong visual impact. Include cool football player images and make it feel like a celebration of staying with the team. 

Here's the text to use on the announcement poster. Do not generate new text in the letter. You can create stylized graphics like for one of the following: "Cyclone Nation", "I'm Staying", "LOYAL", "STAYING HOME", "FOREVER", "TRUE". Use this exact text to place on the image. 
"${generatedText}"`;
        }
      } else {
        // Check if player name matches a headshot
        const matchedPlayer = findPlayerHeadshot(input.playerName ?? undefined);
        
        exampleImages = [
          "attached_assets/bacon_transfer_1766618940943.jpeg",
          "attached_assets/rocco_transfer_1766618940944.jpeg",
          "attached_assets/bahmher_transfeer_1766618940944.jpeg",
          "attached_assets/burkle_transfer_1766618940944.jpeg"
        ];
        
        // If we found a matching player, add their headshot to the images
        if (matchedPlayer) {
          console.log(`Found matching player headshot: ${matchedPlayer.filename} for "${input.playerName}"`);
          exampleImages.unshift(matchedPlayer.fullPath); // Add headshot first so it's prominent
          
          // Get jersey number from player name using Gemini Flash
          const jerseyNumber = await getJerseyNumber(input.playerName || "");
          const jerseyInstruction = jerseyNumber 
            ? `CRITICAL: The player's jersey number is ${jerseyNumber}. This jersey number must be consistently shown as #${jerseyNumber} on ALL depictions of the player throughout the entire graphic. Do not show any other number.` 
            : "";
          
          imagePrompt = `Make a transfer portal style announcement for Iowa State player ${input.playerName}. IMPORTANT: Use the likeness of the player's actual photo (the first image provided - ${matchedPlayer.filename}) as the face of the player depicted in their helmet and in action shots. ${jerseyInstruction}

Make the style look like an exciting sports highlight graphic, like the bahmher_transfeer_1766618940944.jpeg and burkle_transfer_1766618940944.jpeg examples. Have multiple action shots of the player.

Here's the text to use on the announcement poster. Use this exact text to place on the image. Do not generate new text in the letter. You can create stylized graphics like Cyclone Nation and signatures from the player with their number:
"${generatedText}"`;
        } else {
          imagePrompt = `Make a transfer portal style announcement for a hypothetical Iowa State player. Here's a couple example style announcements. Make the style look like an exciting sports highlight graphic, like the bahmher_transfeer_1766618940944.jpeg and burkle_transfer_1766618940944.jpeg examples.

Here's the text to use on the announcement poster. Use this exact text to place on the image. Do not generate new text in the letter. You can create stylized graphics like Cyclone Nation:

"${generatedText}"`;
        }
      }

      console.log("Image Prompt:", imagePrompt);

      // Track requestId for abort handling
      let currentRequestId: string | null = null;
      let aborted = false;

      // Listen for client abort (connection closed)
      req.on('close', () => {
        if (!res.writableEnded && currentRequestId) {
          console.log(`[Route] Client disconnected, cancelling request ${currentRequestId}`);
          aborted = true;
          imageQueue.cancelRequest(currentRequestId);
        }
      });

      // Use IP address as user identifier for per-user request replacement
      const userIp = req.ip || req.socket.remoteAddress || 'unknown';
      
      const { imageUrl, wasQueued, queuePosition, requestId } = await imageQueue.enqueue(
        imagePrompt, 
        exampleImages, 
        userPhotos,
        (id) => { currentRequestId = id; },
        userIp
      );
      
      if (aborted) {
        console.log(`[Route] Request ${requestId} was aborted during processing`);
        return; // Response already ended
      }
      
      if (wasQueued) {
        console.log(`Request was queued at position ${queuePosition}`);
      }

      // 3. Save to DB - only pass fields expected by the schema
      const announcement = await storage.createAnnouncement({
        playerName: input.playerName,
        inclusionText: input.inclusionText,
        generatedText,
        imageUrl,
      });

      // 4. Increment the image generation counter
      const count = await storage.incrementStat("images_generated");
      console.log(`Total images generated: ${count}`);

      res.status(201).json({
        ...announcement,
        wasQueued,
        queuePosition,
        requestId,
      });
    } catch (err) {
      // Check if request was cancelled by user
      if (err instanceof Error && err.message === "Request cancelled by user") {
        console.log("[Route] Request was cancelled by user");
        if (!res.writableEnded) {
          return res.status(499).json({ message: "Request cancelled" });
        }
        return;
      }
      
      // Check if request was replaced by a new submission from same user
      if (err instanceof Error && err.message === "Request replaced by new submission") {
        console.log("[Route] Request was replaced by new submission");
        if (!res.writableEnded) {
          return res.status(409).json({ message: "Request replaced by new submission" });
        }
        return;
      }
      
      console.error("Error generating announcement:", err);
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      
      // Check for rate limit error and return user-friendly message
      if (err instanceof Error && err.message.includes("RATE_LIMIT_EXCEEDED")) {
        if (!res.writableEnded) {
          return res.status(503).json({ 
            message: "Generation failed due to high demand. Please try again later." 
          });
        }
        return;
      }
      
      if (!res.writableEnded) {
        res.status(500).json({ message: "Failed to generate announcement" });
      }
    }
  });

  // Queue status endpoint
  app.get("/api/queue/status/:requestId", (req, res) => {
    const { requestId } = req.params;
    const status = imageQueue.getQueueStatus(requestId);
    
    if (!status) {
      return res.status(404).json({ message: "Request not found in queue" });
    }
    
    res.json(status);
  });

  // Queue cancel endpoint
  app.delete("/api/queue/:requestId", (req, res) => {
    const { requestId } = req.params;
    const cancelled = imageQueue.cancelRequest(requestId);
    
    if (!cancelled) {
      return res.status(404).json({ message: "Request not found or already completed" });
    }
    
    res.json({ success: true });
  });

  // Queue length endpoint
  app.get("/api/queue/length", (_req, res) => {
    res.json({ length: imageQueue.getQueueLength() });
  });

  // Email subscription endpoint for quota reset notifications
  app.post("/api/subscribe", async (req, res) => {
    try {
      const { email } = req.body;
      
      if (!email || typeof email !== "string") {
        return res.status(400).json({ message: "Email is required" });
      }
      
      // Basic email validation
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({ message: "Invalid email format" });
      }
      
      await storage.addEmailSubscriber(email);
      res.json({ success: true, message: "Subscribed successfully" });
    } catch (err) {
      if (err instanceof Error && err.message.includes("duplicate")) {
        return res.status(409).json({ message: "Email already subscribed" });
      }
      console.error("Error subscribing email:", err);
      res.status(500).json({ message: "Failed to subscribe" });
    }
  });

  return httpServer;
}
