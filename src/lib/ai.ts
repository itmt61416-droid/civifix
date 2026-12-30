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

const MODEL_FALLBACKS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
] as const;

export interface ImageAnalysisResult {
  category: Category | null;
  isValid: boolean;
  confident: boolean;
  reason: string;
}

function matchCategory(raw: unknown): Category | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  return (
    VALID_CATEGORIES.find((c) => c.toLowerCase() === cleaned) ?? null
  );
}

function formatErrorHint(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/api key|api_key|401|403|permission/i.test(msg)) {
    return 'Check that VITE_GEMINI_API_KEY is valid in Vercel and .env.local.';
  }
  if (/429|quota|rate limit/i.test(msg)) {
    return 'Gemini API quota limit reached. Try again in a minute or select manually.';
  }
  return 'Could not reach AI service. Please select the category manually.';
}

export async function analyzeImage(file: File): Promise<ImageAnalysisResult> {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      category: null,
      isValid: true,
      confident: false,
      reason: 'Missing VITE_GEMINI_API_KEY. Please choose a category below.',
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = (error) => reject(error);
  });

  const mimeType = file.type || 'image/jpeg';

  const prompt = `Analyze this photo for a civic issue reporting app.
1. Set "isValid" to true if this shows an outdoor civic/public infrastructure issue (pothole, damaged road, garbage pile, clogged drain, broken streetlight, water leak, etc.). Set "isValid" to false ONLY if it is clearly a selfie, meme, pet, or unrelated indoor photo.
2. If valid, pick EXACTLY ONE category from:
   "Road & pothole", "Garbage", "Drainage", "Streetlight", "Water leakage", "Other".
   Set "confident" to true when the issue is clearly recognizable; set "confident" to false if the photo is too blurry or ambiguous.
3. Return ONLY valid JSON with these exact keys:
{
  "isValid": true,
  "confident": true,
  "category": "Garbage",
  "reason": "Short one-sentence description of what is visible"
}`;

  let lastError: unknown = null;

  for (const model of MODEL_FALLBACKS) {
    try {
      const result = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              { inlineData: { data: base64Data, mimeType } },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
        },
      });

      const text = result.text?.trim();
      if (!text) continue;

      const jsonMatch = text.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(
        jsonMatch ? jsonMatch[0] : text
      ) as Partial<ImageAnalysisResult>;

      const matchedCategory = matchCategory(parsed.category);

      return {
        isValid: parsed.isValid !== false,
        confident: Boolean(
          parsed.confident !== false && matchedCategory !== null
        ),
        category: matchedCategory,
        reason:
          typeof parsed.reason === 'string' && parsed.reason.trim()
            ? parsed.reason.trim()
            : 'Please review and confirm the issue category.',
      };
    } catch (err) {
      lastError = err;
      console.warn(`CiviFix AI model ${model} failed:`, err);
    }
  }

  console.error('CiviFix AI scan failed on all models:', lastError);
  return {
    category: null,
    isValid: true,
    confident: false,
    reason: formatErrorHint(lastError),
  };
}
