import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { FieldConfidence, LineItem } from '../src/types.ts';

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your API key in Settings > Secrets to run AI extraction.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT');

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 400 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export interface AiExtractionOutput {
  ocr_text?: string;
  invoice_number: string | null;
  invoice_date: string | null;
  supplier_name: string | null;
  customer_name: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  currency: string | null;
  line_items: LineItem[];
  confidence: Record<string, FieldConfidence>;
  notes: string | null;
}

const CONFIDENCE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    invoice_number: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    invoice_date: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    supplier_name: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    customer_name: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    subtotal: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    tax: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    total: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
    currency: { type: Type.STRING, enum: ['high', 'medium', 'low', 'missing'] },
  },
};

const INVOICE_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ocr_text: {
      type: Type.STRING,
      description: 'Verbatim transcribed text when processing scanned pages or images.',
      nullable: true,
    },
    invoice_number: { type: Type.STRING, nullable: true },
    invoice_date: {
      type: Type.STRING,
      description: 'Normalized ISO date YYYY-MM-DD if clearly visible, otherwise raw date or null.',
      nullable: true,
    },
    supplier_name: { type: Type.STRING, nullable: true },
    customer_name: { type: Type.STRING, nullable: true },
    subtotal: { type: Type.NUMBER, nullable: true },
    tax: { type: Type.NUMBER, nullable: true },
    total: { type: Type.NUMBER, nullable: true },
    currency: {
      type: Type.STRING,
      description: '3-letter ISO currency code such as USD, EUR, GBP if visible.',
      nullable: true,
    },
    line_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING, nullable: true },
          quantity: { type: Type.NUMBER, nullable: true },
          unit_price: { type: Type.NUMBER, nullable: true },
          amount: { type: Type.NUMBER, nullable: true },
        },
      },
    },
    confidence: CONFIDENCE_SCHEMA,
    notes: { type: Type.STRING, nullable: true },
  },
  required: [
    'invoice_number',
    'invoice_date',
    'supplier_name',
    'customer_name',
    'subtotal',
    'tax',
    'total',
    'currency',
    'line_items',
    'confidence',
  ],
};

const SYSTEM_INSTRUCTION = `You are a precision financial document extraction engine.
Extract invoice and financial ledger fields strictly from the provided document content.

CRITICAL ANTI-HALLUCINATION RULES:
1. NEVER invent, guess, or fabricate values that are not explicitly visible in the document.
2. NEVER auto-correct or compute missing subtotal, tax, or total values — extract exact numbers as printed in the document so downstream validation can detect arithmetic errors.
3. If a field is absent, illegible, smudged, or cropped, return null for that field and set its confidence to "missing" or "low".
4. Normalize dates to YYYY-MM-DD when unambiguous; normalize currency symbols ($ -> USD, € -> EUR, £ -> GBP) when clear.
5. Extract all visible line items accurately with numeric quantity, unit_price, and amount.`;

function sanitizeExtraction(raw: Record<string, unknown>): AiExtractionOutput {
  const toNum = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = typeof val === 'number' ? val : Number(String(val).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const toStr = (val: unknown): string | null => {
    if (val === null || val === undefined) return null;
    const s = String(val).trim();
    return s.length > 0 ? s : null;
  };

  const rawItems = Array.isArray(raw.line_items) ? raw.line_items : [];
  const line_items: LineItem[] = rawItems.map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      description: toStr(obj.description),
      quantity: toNum(obj.quantity),
      unit_price: toNum(obj.unit_price),
      amount: toNum(obj.amount),
    };
  });

  const rawConf = (raw.confidence && typeof raw.confidence === 'object'
    ? raw.confidence
    : {}) as Record<string, unknown>;
  const confidence: Record<string, FieldConfidence> = {};
  for (const key of [
    'invoice_number',
    'invoice_date',
    'supplier_name',
    'customer_name',
    'subtotal',
    'tax',
    'total',
    'currency',
  ]) {
    const c = rawConf[key];
    if (c === 'high' || c === 'medium' || c === 'low' || c === 'missing') {
      confidence[key] = c;
    }
  }

  return {
    ocr_text: toStr(raw.ocr_text) ?? undefined,
    invoice_number: toStr(raw.invoice_number),
    invoice_date: toStr(raw.invoice_date),
    supplier_name: toStr(raw.supplier_name),
    customer_name: toStr(raw.customer_name),
    subtotal: toNum(raw.subtotal),
    tax: toNum(raw.tax),
    total: toNum(raw.total),
    currency: toStr(raw.currency),
    line_items,
    confidence,
    notes: toStr(raw.notes),
  };
}

export async function extractInvoiceFromText(
  text: string,
  context: { filename: string; docType: string; pageCount?: number; sheetNames?: string[] }
): Promise<AiExtractionOutput> {
  const ai = getAiClient();
  const prompt = [
    `Filename: ${context.filename}`,
    `Document Type: ${context.docType}`,
    context.pageCount ? `Pages: ${context.pageCount}` : '',
    context.sheetNames?.length ? `Sheets: ${context.sheetNames.join(', ')}` : '',
    '',
    '--- DOCUMENT CONTENT ---',
    text.slice(0, 45000),
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: INVOICE_EXTRACTION_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const jsonStr = (response.text ?? '{}').trim();
  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  return sanitizeExtraction(parsed);
}

export async function extractAndOcrFromMedia(
  mediaParts: Array<{ mimeType: string; dataBase64: string }>,
  context: { filename: string; docType: string; notes?: string }
): Promise<AiExtractionOutput> {
  const ai = getAiClient();

  const parts = [
    ...mediaParts.map((m) => ({
      inlineData: {
        mimeType: m.mimeType,
        data: m.dataBase64,
      },
    })),
    {
      text: [
        `Perform careful OCR transcription and structured financial extraction on "${context.filename}" (${context.docType}).`,
        context.notes ?? '',
        'Include the full verbatim OCR transcription in the `ocr_text` field.',
        'If image quality is degraded, skewed, or partially obscured, mark uncertain fields as "low" confidence and return null for unreadable values.',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: INVOICE_EXTRACTION_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const jsonStr = (response.text ?? '{}').trim();
  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  return sanitizeExtraction(parsed);
}

export async function generateTextEmbedding(text: string): Promise<number[]> {
  const ai = getAiClient();
  const cleanText = text.trim().slice(0, 6000);
  if (!cleanText) return [];

  const result = await withRetry(() =>
    ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [cleanText],
    })
  );

  return result.embeddings?.[0]?.values ?? [];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
