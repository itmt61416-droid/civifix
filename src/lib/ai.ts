import { GoogleGenAI } from '@google/genai';
import type { Category } from '../types';

const VALID_CATEGORIES: Category[] = [
  'Road & pothole',
  'Garbage',
  'Drainage',
  'Streetlight',
  'Water leakage',
  'Other',
];

export interface ImageAnalysisResult {
  category: Category | null;
  isValid: boolean;
  confident: boolean;
  reason: string;
}

export async function analyzeImage(file: File): Promise<ImageAnalysisResult> {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    return {
      category: null,
      isValid: true,
      confident: false,
      reason: 'Automatic category check is unavailable. Please choose a category below.',
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = (error) => reject(error);
  });

  const prompt = `
    Analyze this photo for a civic issue reporting platform.
    1. Determine if this is a real public/civic issue (pothole, road damage, garbage, clogged drainage, broken streetlight, water leak, or similar outdoor municipal issue).
       If it is clearly a selfie, meme, screenshot, pet, or unrelated indoor photo, set "isValid" to false.
    2. If valid, choose EXACTLY ONE category from:
       'Road & pothole', 'Garbage', 'Drainage', 'Streetlight', 'Water leakage', 'Other'.
       If the photo is blurry or you are unsure which category fits best, set "confident" to false and "category" to null.
    3. Respond ONLY with a raw JSON object (no markdown, no backticks):
    {
      "isValid": true,
      "confident": true,
      "category": "Road & pothole",
      "reason": "Short one-sentence description of what is visible"
    }
  `;

  try {
    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        prompt,
        { inlineData: { data: base64Data, mimeType: file.type } },
      ],
    });

    const text = result.text;
    if (!text) {
      return {
        category: null,
        isValid: true,
        confident: false,
        reason: 'Could not read the image clearly. Please choose the category manually.',
      };
    }

    const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleanText) as Partial<ImageAnalysisResult>;

    const matchedCategory = VALID_CATEGORIES.includes(parsed.category as Category)
      ? (parsed.category as Category)
      : null;

    return {
      isValid: parsed.isValid !== false,
      confident: Boolean(parsed.confident && matchedCategory),
      category: matchedCategory,
      reason:
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim()
          : 'Please review and confirm the issue category.',
    };
  } catch {
    return {
      category: null,
      isValid: true,
      confident: false,
      reason: 'Automatic suggestion could not run. Please select the category manually.',
    };
  }
}
