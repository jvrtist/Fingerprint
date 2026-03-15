import { GoogleGenAI, Type } from "@google/genai";
import { FingerprintAnalysis } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function compareFingerprints(
  image1Base64: string,
  image2Base64: string
): Promise<FingerprintAnalysis> {
  const model = "gemini-3-flash-preview";

  const prompt = `
    Analyze these two fingerprint images and perform a high-precision biometric comparison.
    
    1. Pattern Matching: Identify the primary pattern type (Loop, Whorl, Arch) and sub-types (e.g., Tented Arch, Ulnar Loop). Locate the Core and Delta points if visible.
    2. Minutiae Analysis: Identify and count specific minutiae points including:
       - Ridge Endings
       - Bifurcations (where a ridge splits)
       - Short Ridges / Islands
       - Enclosures / Lakes
       - Dots / Ridge Fragments
    3. Comparison Logic: Compare the relative positions and orientations of these minutiae between the two samples.
    4. Scoring: Provide a similarity score from 0 to 100 based on the number of matching minutiae and pattern consistency.
    5. Match Status: Determine if they are a 'Match', 'No Match', or 'Inconclusive'.

    In the 'comparisonDetails' field, provide a detailed technical breakdown including:
    - Specific counts of different minutiae types found in each image.
    - Description of the pattern alignment and any observed discrepancies in ridge flow.
    - Mention of specific landmarks (Core/Delta) used for orientation.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "image/png",
              data: image1Base64,
            },
          },
          {
            inlineData: {
              mimeType: "image/png",
              data: image2Base64,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          similarityScore: { type: Type.NUMBER },
          matchStatus: { type: Type.STRING, enum: ["Match", "No Match", "Inconclusive"] },
          features: {
            type: Type.OBJECT,
            properties: {
              loops: { type: Type.NUMBER },
              whorls: { type: Type.NUMBER },
              arches: { type: Type.NUMBER },
              minutiaeCount: { type: Type.NUMBER },
            },
            required: ["loops", "whorls", "arches", "minutiaeCount"],
          },
          comparisonDetails: { 
            type: Type.STRING,
            description: "Detailed technical analysis of minutiae (bifurcations, ridge endings, etc.) and pattern matching (core, delta, ridge flow)."
          },
          recommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["similarityScore", "matchStatus", "features", "comparisonDetails", "recommendations"],
      },
    },
  });

  try {
    return JSON.parse(response.text || "{}") as FingerprintAnalysis;
  } catch (error) {
    console.error("Failed to parse Gemini response:", error);
    throw new Error("Analysis failed. Please try again with clearer images.");
  }
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const base64 = reader.result?.toString().split(",")[1];
      if (base64) resolve(base64);
      else reject("Failed to convert file to base64");
    };
    reader.onerror = (error) => reject(error);
  });
}
