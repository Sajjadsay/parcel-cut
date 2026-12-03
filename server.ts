import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

const PORT = 3000;
const ASSETS_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

const ALLOWED_VOICE_NAMES = new Set([
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Zephyr',
]);

function normalizeAudioMime(rawMime: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
  if (base === 'video/webm') return 'audio/webm';
  return base;
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your API key in Settings > Secrets.'
    );
  }
  return key;
}

function createStandardAi(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createDecisionsAi(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedTtsAi: GoogleGenAI | null = null;
function getTtsAi(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!cachedTtsAi) {
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function readConfinedSampleImageBase64(
  relativeUrl: string
): { data: string; mimeType: string } | null {
  if (!relativeUrl.startsWith('/src/assets/images/')) return null;
  const filename = path.basename(relativeUrl);
  const resolved = path.resolve(ASSETS_IMAGES_DIR, filename);
  if (!resolved.startsWith(ASSETS_IMAGES_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) return null;
  const buf = fs.readFileSync(resolved);
  const ext = path.extname(filename).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';
  return { data: buf.toString('base64'), mimeType };
}

function safeApiStatus(status: number): number {
  // Reverse proxy intercepts 403/502/503/504 and replaces the JSON body with HTML.
  if (status === 502 || status === 503 || status === 504) return 429;
  if (status === 403) return 401;
  return status >= 400 && status < 600 ? status : 500;
}

function extractApiError(err: unknown): { status: number; message: string } {
  if (err instanceof Error) {
    const msg = err.message || 'Upstream Gemini request failed.';
    if (msg.includes('GEMINI_API_KEY is not configured')) {
      return { status: 400, message: msg };
    }
    try {
      const parsed = JSON.parse(msg);
      if (typeof parsed?.error?.message === 'string') {
        const rawCode = typeof parsed?.error?.code === 'number' ? parsed.error.code : 500;
        return { status: safeApiStatus(rawCode), message: parsed.error.message };
      }
    } catch {
      // keep raw msg
    }
    const statusMatch = msg.match(/\b(400|401|403|404|413|429|500|502|503|504)\b/);
    const rawStatus = statusMatch ? parseInt(statusMatch[1], 10) : 500;
    return { status: safeApiStatus(rawStatus), message: msg };
  }
  return { status: 500, message: 'Unexpected server error.' };
}

function isTransientError(err: unknown): boolean {
  const { status, message } = extractApiError(err);
  return (
    status === 429 ||
    status === 503 ||
    status === 504 ||
    /UNAVAILABLE|high demand|RESOURCE_EXHAUSTED|timed out/i.test(message)
  );
}

function encodePcm24kMonoWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = 24000 * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function generateVoiceNoteViaLive(params: {
  workingText: string;
  srcLang: string;
  tgtLang: string;
  shouldTranslate: boolean;
  shouldAdaptRole: boolean;
  roleTitle: string;
  roleDesc: string;
  selectedVoice: string;
  extraDelivery: string;
}): Promise<{ audioBase64: string; finalScript: string } | null> {
  const liveAi = getTtsAi();
  const systemPrompt = [
    `You are a voice-note speaker acting as a "${params.roleTitle}" (${params.roleDesc}).`,
    params.extraDelivery ? `Delivery direction: ${params.extraDelivery}.` : '',
    params.shouldTranslate
      ? `Translate the user's message from ${params.srcLang} into natural, idiomatic spoken ${params.tgtLang} (preserving all numbers, plot dimensions, road names, and phone/contact details accurately) and speak ONLY that ${params.tgtLang} voice note aloud.`
      : `Speak the user's message aloud naturally in ${params.tgtLang}.`,
    params.shouldAdaptRole
      ? `Adapt phrasing slightly if needed to sound authentic as a ${params.roleTitle}.`
      : 'Keep the wording faithful to the input.',
    'Do not add greetings, explanations, or commentary outside the voice note itself.',
  ]
    .filter(Boolean)
    .join(' ');

  return new Promise((resolve, reject) => {
    const pcmChunks: Buffer[] = [];
    let transcript = '';
    let settled = false;
    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

    const finish = (result: { audioBase64: string; finalScript: string } | null, err?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        session?.close();
      } catch {
        // ignore close error
      }
      if (err) {
        reject(err);
      } else {
        resolve(result);
      }
    };

    const timer = setTimeout(() => {
      if (pcmChunks.length > 0) {
        const wav = encodePcm24kMonoWav(Buffer.concat(pcmChunks));
        finish({
          audioBase64: wav.toString('base64'),
          finalScript: transcript.trim() || params.workingText,
        });
      } else {
        finish(null);
      }
    }, 15000);

    void liveAi.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: params.selectedVoice },
            },
          },
          systemInstruction: systemPrompt,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.outputTranscription?.text) {
              transcript += content.outputTranscription.text;
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
            if (content?.turnComplete) {
              if (pcmChunks.length > 0) {
                const wav = encodePcm24kMonoWav(Buffer.concat(pcmChunks));
                finish({
                  audioBase64: wav.toString('base64'),
                  finalScript: transcript.trim() || params.workingText,
                });
              } else {
                finish(null);
              }
            }
          },
          onerror: (e: { message?: string }) => {
            finish(null, new Error(e?.message || 'Live voice generation failed.'));
          },
          onclose: () => {
            if (!settled) {
              if (pcmChunks.length > 0) {
                const wav = encodePcm24kMonoWav(Buffer.concat(pcmChunks));
                finish({
                  audioBase64: wav.toString('base64'),
                  finalScript: transcript.trim() || params.workingText,
                });
              } else {
                finish(null);
              }
            }
          },
        },
      })
      .then((connected) => {
        if (settled) {
          try {
            connected.close();
          } catch {
            // ignore
          }
          return;
        }
        session = connected;
        connected.sendRealtimeInput({
          text: params.workingText,
        });
      })
      .catch((err) => {
        finish(null, err);
      });
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  // 1. Sort, Score & Decide (Decisions API: gemini-decision-1)
  app.post('/api/ai/decide', async (req, res) => {
    try {
      const {
        parcelContext,
        evaluationText,
        imageBase64,
        imageMimeType,
        sampleAssetPath,
      } = req.body ?? {};

      if (
        typeof parcelContext !== 'object' &&
        typeof evaluationText !== 'string'
      ) {
        res.status(400).json({ error: 'Missing parcel context or evaluation input.' });
        return;
      }

      const decisionsAi = createDecisionsAi();
      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | {
            type: 'image';
            data: string;
            mime_type: string;
            resolution: 'low' | 'medium';
          }
      > = [];

      const textPayload = {
        parcelContext: parcelContext ?? {},
        notes: typeof evaluationText === 'string' ? evaluationText.slice(0, 4000) : '',
      };
      inputBlocks.push({
        type: 'text',
        text: `Real estate land parcel listing data:\n${JSON.stringify(textPayload)}\n`,
      });

      if (typeof imageBase64 === 'string' && typeof imageMimeType === 'string') {
        if (!ALLOWED_MEDIA_MIMES.has(imageMimeType) || !imageMimeType.startsWith('image/')) {
          res.status(400).json({ error: 'Unsupported image MIME type for decision check.' });
          return;
        }
        inputBlocks.push({
          type: 'image',
          data: imageBase64,
          mime_type: imageMimeType,
          resolution: 'low',
        });
      } else if (typeof sampleAssetPath === 'string') {
        const sample = readConfinedSampleImageBase64(sampleAssetPath);
        if (sample) {
          inputBlocks.push({
            type: 'image',
            data: sample.data,
            mime_type: sample.mimeType,
            resolution: 'low',
          });
        }
      }

      const clarityCriteria = [
        'Incomplete: missing location, parcel dimensions, or contact CTA.',
        'Basic: location or size present, but road access or CTA is unclear.',
        'Strong: clear location, parcel size, real features, and inquiry CTA.',
        'Buyer-Ready: comprehensive location, dimensions, access/utilities, and direct CTA.',
      ];

      const hookCriteria = [
        'Weak hook: lacks clear boundary, terrain, or road context.',
        'Moderate hook: shows site context with partial boundary or access details.',
        'Strong hook: clearly conveys parcel geometry, road frontage, and connectivity.',
      ];

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: inputBlocks,
        questions: {
          reel_ready_gate: {
            type: 'noul',
            instructions:
              'Does this land parcel listing provide authentic, concrete location, size, and contact details suitable for publishing a real estate reel?',
            criteria: {
              true_description:
                'Specific location, parcel size/features, and contact CTA are present and realistic.',
              false_description:
                'Vague, missing key buyer details, or contains placeholder text.',
            },
          },
          parcel_classification: {
            type: 'choice',
            instructions:
              'Which real estate parcel category best matches the provided context and visual?',
            criteria: {
              corner_commercial:
                'Corner plot along arterial road or highway interchange suited for commercial or mixed use.',
              residential_plot:
                'Neighborhood or suburban residential building plot.',
              agricultural_acreage:
                'Large rural farmland, ranch, or open multi-acre tract.',
              access_connectivity:
                'Road access, utility corridor, or map connectivity context.',
              other: 'Does not clearly fit the above categories.',
            },
          },
          listing_clarity: {
            type: 'score',
            instructions:
              'Rate the completeness and buyer decision clarity of this land parcel listing.',
            criteria: clarityCriteria,
          },
          visual_hook_strength: {
            type: 'score',
            instructions:
              'Rate how effectively the provided context and visual establish boundaries, access, and connectivity.',
            criteria: hookCriteria,
          },
        },
      });

      if (!result.answers) {
        res.status(422).json({
          error: 'Decision evaluation returned no answers (input may have been blocked).',
        });
        return;
      }

      res.json({ answers: result.answers });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Analyze Docs & Files (gemini-4-hydrogen with PDF, DOCX, XLSX, PPTX — single or multiple files)
  app.post('/api/ai/analyze-doc', async (req, res) => {
    const tempFilePaths: string[] = [];
    try {
      const { fileName, mimeType, dataBase64, documents, question } = req.body ?? {};

      const rawDocs: Array<{ fileName: string; mimeType: string; dataBase64: string }> =
        Array.isArray(documents) && documents.length > 0
          ? documents
          : typeof mimeType === 'string' && typeof dataBase64 === 'string'
            ? [{ fileName: typeof fileName === 'string' ? fileName : 'document', mimeType, dataBase64 }]
            : [];

      if (rawDocs.length === 0) {
        res.status(400).json({
          error:
            'Please upload one or more valid PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) files.',
        });
        return;
      }

      const validDocs = rawDocs.slice(0, 8);
      for (const doc of validDocs) {
        if (
          typeof doc?.mimeType !== 'string' ||
          !ALLOWED_DOC_MIMES.has(doc.mimeType) ||
          typeof doc?.dataBase64 !== 'string' ||
          doc.dataBase64.length === 0
        ) {
          res.status(400).json({
            error:
              'Every uploaded file must be a valid PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) document.',
          });
          return;
        }
      }

      const ai = createStandardAi();
      const safeQuestion =
        typeof question === 'string' && question.trim().length > 0
          ? question.trim().slice(0, 1500)
          : 'Summarize the land parcel specs, legal/zoning details, pricing, dimensions, and contact information.';

      const extMap: Record<string, string> = {
        'application/pdf': '.pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
      };

      const docParts: Array<
        | { inlineData: { mimeType: string; data: string } }
        | { fileData: { mimeType: string; fileUri: string } }
      > = [];

      for (const doc of validDocs) {
        const approxBytes = Math.floor((doc.dataBase64.length * 3) / 4);
        if (approxBytes > 14 * 1024 * 1024) {
          const ext = extMap[doc.mimeType] ?? '.bin';
          const tmp = path.join(
            os.tmpdir(),
            `parcelcut-doc-${crypto.randomUUID()}${ext}`
          );
          tempFilePaths.push(tmp);
          fs.writeFileSync(tmp, Buffer.from(doc.dataBase64, 'base64'));
          const uploaded = await ai.files.upload({
            file: tmp,
            config: { mimeType: doc.mimeType },
          });
          if (!uploaded.uri) {
            throw new Error('File upload to Gemini Files API did not return a URI.');
          }
          docParts.push({
            fileData: {
              mimeType: doc.mimeType,
              fileUri: uploaded.uri,
            },
          });
        } else {
          docParts.push({
            inlineData: {
              mimeType: doc.mimeType,
              data: doc.dataBase64,
            },
          });
        }
      }

      const fileNamesList = validDocs
        .map((d, idx) => (typeof d.fileName === 'string' ? d.fileName.slice(0, 120) : `document-${idx + 1}`))
        .join(', ');

      const docRequest = {
        contents: {
          parts: [
            ...docParts,
            {
              text:
                `Analyze the attached real estate / property file(s) (${fileNamesList}) and answer the user question strictly grounded in their contents.\n` +
                `User question: ${safeQuestion}\n` +
                `Also extract any available property details (propertyName, location, plotSize, features, callToAction) for a vertical real estate reel, leaving fields empty string if not present in the documents.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Concise executive summary grounded in the documents.',
              },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 6 key factual points extracted across the files.',
              },
              answer: {
                type: Type.STRING,
                description: 'Direct grounded answer to the user question.',
              },
              extractedContext: {
                type: Type.OBJECT,
                properties: {
                  propertyName: { type: Type.STRING },
                  location: { type: Type.STRING },
                  plotSize: { type: Type.STRING },
                  features: { type: Type.STRING },
                  callToAction: { type: Type.STRING },
                },
              },
            },
          },
        },
      };

      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          ...docRequest,
        });
      } catch (docErr) {
        if (isTransientError(docErr)) {
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            ...docRequest,
          });
        } else {
          throw docErr;
        }
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    } finally {
      for (const tmp of tempFilePaths) {
        if (fs.existsSync(tmp)) {
          try {
            fs.unlinkSync(tmp);
          } catch {
            // ignore cleanup failure
          }
        }
      }
    }
  });

  // 3. Smart Search & Match (gemini-embedding-2 multimodal embeddings + cosine similarity)
  app.post('/api/ai/embed-match', async (req, res) => {
    try {
      const {
        queryText,
        queryMediaBase64,
        queryMediaMimeType,
        queryMediaItems,
        candidates,
      } = req.body ?? {};

      if (!Array.isArray(candidates) || candidates.length === 0) {
        res.status(400).json({ error: 'No candidate items provided to match against.' });
        return;
      }

      const normalizedMediaItems: Array<{ data: string; mimeType: string }> =
        Array.isArray(queryMediaItems) && queryMediaItems.length > 0
          ? queryMediaItems
              .slice(0, 6)
              .filter(
                (item) =>
                  typeof item?.data === 'string' &&
                  item.data.length > 0 &&
                  typeof item?.mimeType === 'string'
              )
          : typeof queryMediaBase64 === 'string' &&
              typeof queryMediaMimeType === 'string'
            ? [{ data: queryMediaBase64, mimeType: queryMediaMimeType }]
            : [];

      const hasQueryText =
        typeof queryText === 'string' && queryText.trim().length > 0;
      const hasQueryMedia = normalizedMediaItems.length > 0;

      if (!hasQueryText && !hasQueryMedia) {
        res.status(400).json({
          error: 'Enter a search query or attach reference image/audio clips.',
        });
        return;
      }

      for (const media of normalizedMediaItems) {
        if (!ALLOWED_MEDIA_MIMES.has(media.mimeType)) {
          res.status(400).json({
            error: 'Unsupported query media MIME type. Use JPEG, PNG, WEBP, MP3, WAV, OGG, or WEBM.',
          });
          return;
        }
      }

      const ai = createStandardAi();

      // Build query embedding content
      const queryParts: Array<
        string | { inlineData: { data: string; mimeType: string } }
      > = [];
      if (hasQueryText) {
        queryParts.push(queryText.trim().slice(0, 1500));
      }
      for (const media of normalizedMediaItems) {
        queryParts.push({
          inlineData: {
            data: media.data,
            mimeType: media.mimeType,
          },
        });
      }

      const queryEmbedRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: queryParts.length === 1 ? queryParts[0] : queryParts,
      });
      const queryVec = queryEmbedRes.embeddings?.[0]?.values;
      if (!queryVec || queryVec.length === 0) {
        throw new Error('Failed to compute query embedding vector.');
      }

      // Compute embeddings for up to 16 candidates
      const boundedCandidates = candidates.slice(0, 16);
      const scored = await Promise.all(
        boundedCandidates.map(async (cand) => {
          const parts: Array<
            string | { inlineData: { data: string; mimeType: string } }
          > = [];
          if (typeof cand.text === 'string' && cand.text.trim().length > 0) {
            parts.push(cand.text.trim().slice(0, 1500));
          }

          if (
            typeof cand.imageBase64 === 'string' &&
            typeof cand.imageMimeType === 'string' &&
            ALLOWED_MEDIA_MIMES.has(cand.imageMimeType)
          ) {
            parts.push({
              inlineData: {
                data: cand.imageBase64,
                mimeType: cand.imageMimeType,
              },
            });
          } else if (typeof cand.sampleAssetPath === 'string') {
            const sample = readConfinedSampleImageBase64(cand.sampleAssetPath);
            if (sample) {
              parts.push({
                inlineData: {
                  data: sample.data,
                  mimeType: sample.mimeType,
                },
              });
            }
          }

          if (parts.length === 0) {
            return {
              id: String(cand.id),
              title: String(cand.title ?? ''),
              category: String(cand.category ?? ''),
              similarity: 0,
            };
          }

          const candRes = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: parts.length === 1 ? parts[0] : parts,
          });
          const candVec = candRes.embeddings?.[0]?.values ?? [];
          const similarity = cosineSimilarity(queryVec, candVec);

          return {
            id: String(cand.id),
            title: String(cand.title ?? ''),
            category: String(cand.category ?? ''),
            similarity: Number(similarity.toFixed(4)),
          };
        })
      );

      scored.sort((a, b) => b.similarity - a.similarity);
      res.json({ matches: scored });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Multilingual Role-Based Voice Note Studio (Transcribe -> Translate/Adapt -> TTS)
  app.post('/api/ai/voice-note', async (req, res) => {
    try {
      const {
        inputMode,
        text,
        audioBase64,
        audioMimeType,
        sourceLanguage,
        targetLanguage,
        translateEnabled,
        adaptRoleTone,
        personRole,
        roleDescription,
        voiceName,
        deliveryNotes,
      } = req.body ?? {};

      const mode: 'text' | 'record' | 'upload' =
        inputMode === 'record' || inputMode === 'upload' ? inputMode : 'text';

      const srcLang =
        typeof sourceLanguage === 'string' && sourceLanguage.trim().length > 0
          ? sourceLanguage.trim().slice(0, 60)
          : 'Auto-detect';
      const tgtLang =
        typeof targetLanguage === 'string' && targetLanguage.trim().length > 0
          ? targetLanguage.trim().slice(0, 60)
          : 'English';
      const roleTitle =
        typeof personRole === 'string' && personRole.trim().length > 0
          ? personRole.trim().slice(0, 80)
          : 'Real Estate Agent';
      const roleDesc =
        typeof roleDescription === 'string' && roleDescription.trim().length > 0
          ? roleDescription.trim().slice(0, 240)
          : 'Confident, warm, and clear presenter speaking directly to the listener.';
      const selectedVoice =
        typeof voiceName === 'string' && ALLOWED_VOICE_NAMES.has(voiceName)
          ? voiceName
          : 'Kore';
      const extraDelivery =
        typeof deliveryNotes === 'string' && deliveryNotes.trim().length > 0
          ? deliveryNotes.trim().slice(0, 200)
          : '';

      const ai = createStandardAi();
      let workingText = typeof text === 'string' ? text.trim() : '';
      let transcribedText = '';

      // Step 1: Transcribe voice recording or uploaded voice note if provided
      if (mode === 'record' || mode === 'upload') {
        if (
          typeof audioBase64 !== 'string' ||
          audioBase64.length === 0 ||
          typeof audioMimeType !== 'string'
        ) {
          res.status(400).json({
            error: 'Please record a voice memo or attach an audio file first.',
          });
          return;
        }

        const normalizedMime = normalizeAudioMime(audioMimeType);
        if (!ALLOWED_MEDIA_MIMES.has(normalizedMime) || !normalizedMime.startsWith('audio/')) {
          res.status(400).json({
            error:
              'Unsupported audio format. Please record or upload MP3, WAV, WebM, OGG, M4A, or AAC audio.',
          });
          return;
        }

        const transcribeHint =
          srcLang && srcLang !== 'Auto-detect'
            ? `Transcribe this spoken voice note accurately in ${srcLang}. Return only the clean transcript text without commentary.`
            : 'Transcribe this spoken voice note accurately in its original language (such as Pashto, Urdu, English, Arabic, etc.). Return only the clean transcript text without commentary.';

        const transcribeClient = getTtsAi();
        const transcribeContents = {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: audioBase64,
              },
            },
            { text: transcribeHint },
          ],
        };

        let transcribeRes;
        try {
          transcribeRes = await transcribeClient.models.generateContent({
            model: 'gemini-3.5-transcribe',
            contents: transcribeContents,
          });
        } catch {
          transcribeRes = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: transcribeContents,
          });
        }

        transcribedText = (transcribeRes.text ?? '').trim();
        if (!transcribedText) {
          res.status(422).json({
            error: 'No speech could be transcribed from the provided audio.',
          });
          return;
        }
        workingText = transcribedText;
      } else {
        if (!workingText) {
          res.status(400).json({
            error: 'Enter a text script or fill from parcel context before generating.',
          });
          return;
        }
        workingText = workingText.slice(0, 4000);
      }

      // Step 2: Language-to-language translation & persona adaptation
      const shouldTranslate =
        translateEnabled !== false &&
        srcLang.toLowerCase() !== tgtLang.toLowerCase();
      const shouldAdaptRole = adaptRoleTone !== false;
      let finalScript = workingText;

      if (shouldTranslate || shouldAdaptRole) {
        const promptLines = [
          'You prepare spoken voice-note scripts for real estate audio messages and short-form reels.',
          `Source language hint: ${srcLang}.`,
          `Target spoken language: ${tgtLang}.`,
          shouldTranslate
            ? `Translate and render the entire message naturally into ${tgtLang} using idiomatic, clear spoken phrasing suitable for native speakers (preserve numbers, plot sizes, road names, and phone/contact details accurately).`
            : `Keep the message in ${tgtLang} while ensuring natural spoken cadence.`,
          shouldAdaptRole
            ? `Adopt the persona and speaking style of a "${roleTitle}" (${roleDesc}).`
            : 'Preserve the speaker wording closely without changing persona.',
          'Output ONLY the final spoken script text ready for text-to-speech synthesis—no markdown headings, no quotes, no speaker labels, and no explanations.',
          '',
          `Input text:\n${workingText}`,
        ];

        const generateScript = (modelName: string, withLowThinking: boolean) =>
          ai.models.generateContent({
            model: modelName,
            contents: promptLines.join('\n'),
            ...(withLowThinking
              ? { config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }
              : {}),
          });

        let scriptRes = null;
        try {
          scriptRes = await generateScript('gemini-4-hydrogen', true);
        } catch (primaryScriptErr) {
          if (isTransientError(primaryScriptErr)) {
            try {
              scriptRes = await generateScript('gemini-3.1-flash-lite', false);
            } catch (fallbackErr) {
              const fallbackInfo = extractApiError(fallbackErr);
              if (!shouldTranslate) {
                scriptRes = null;
              } else {
                // Fallback to gemini-3.8-live audio session so translation + voice synthesis still completes
                try {
                  const liveResult = await generateVoiceNoteViaLive({
                    workingText,
                    srcLang,
                    tgtLang,
                    shouldTranslate,
                    shouldAdaptRole,
                    roleTitle,
                    roleDesc,
                    selectedVoice,
                    extraDelivery,
                  });
                  if (liveResult?.audioBase64) {
                    res.json({
                      transcribedText: transcribedText || undefined,
                      finalScript: liveResult.finalScript,
                      audioBase64: liveResult.audioBase64,
                      mimeType: 'audio/wav',
                    });
                    return;
                  }
                } catch {
                  // Fall through to clean rate-limit error if live fallback is also unavailable
                }
                res.status(fallbackInfo.status).json({
                  error: `Translation service is temporarily experiencing high demand (${fallbackInfo.message}). Please try again in a few seconds, or uncheck translation if your text is already in ${tgtLang}.`,
                });
                return;
              }
            }
          } else {
            throw primaryScriptErr;
          }
        }

        const candidateScript = (scriptRes?.text ?? '').trim();
        if (candidateScript) {
          finalScript = candidateScript;
        }
      }

      // Step 3: Role-directed speech generation via gemini-3.8-flash-tts (with immediate fallback to gemini-3.8-flash-lite-tts)
      const ttsAi = getTtsAi();
      const styleInstruction = [
        `Speak naturally in ${tgtLang} as a ${roleTitle}.`,
        roleDesc,
        extraDelivery,
      ]
        .filter(Boolean)
        .join(' ');

      const synthesizeWithModel = (modelName: string) =>
        ttsAi.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: finalScript,
                  speechMetadata: {
                    style: styleInstruction,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        });

      let ttsResponse;
      try {
        ttsResponse = await synthesizeWithModel('gemini-3.8-flash-tts');
      } catch (primaryErr) {
        if (isTransientError(primaryErr)) {
          ttsResponse = await synthesizeWithModel('gemini-3.8-flash-lite-tts');
        } else {
          throw primaryErr;
        }
      }

      const audioPartOut =
        ttsResponse.candidates?.[0]?.content?.parts?.find(
          (p) => Boolean(p.inlineData?.data)
        ) ?? ttsResponse.candidates?.[0]?.content?.parts?.[0];

      const outBase64 = audioPartOut?.inlineData?.data;
      if (!outBase64) {
        res.status(422).json({
          error: 'Voice synthesis did not return audio data. Try adjusting the script or language.',
        });
        return;
      }

      res.json({
        transcribedText: transcribedText || undefined,
        finalScript,
        audioBase64: outBase64,
        mimeType: audioPartOut?.inlineData?.mimeType || 'audio/wav',
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Ensure /api/* routes always respond with JSON rather than falling through to HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        const { status, message } = extractApiError(err);
        res.status(status).json({ error: message });
        return;
      }
      next(err);
    }
  );

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  // 4. Live Speech-to-Speech Translation WebSocket Bridge (gemini-3.5-live-translate-preview)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const parsedUrl = new URL(request.url || '/', 'http://localhost');
    if (parsedUrl.pathname !== '/ws/live-translate') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, request: http.IncomingMessage) => {
    const parsedUrl = new URL(request.url || '/', 'http://localhost');
    const rawTarget = parsedUrl.searchParams.get('targetLang') || 'es';
    const targetLanguageCode = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(rawTarget)
      ? rawTarget
      : 'es';
    const echoTargetLanguage =
      parsedUrl.searchParams.get('echoTarget') === 'true';

    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

    try {
      const ai = createStandardAi();
      session = await ai.live.connect({
        model: 'gemini-3.5-live-translate-preview',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage,
          },
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({ ready: true, targetLanguageCode })
              );
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  inputTranscript: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  outputTranscript: content.outputTranscription.text,
                })
              );
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
          },
          onerror: (e: { message?: string }) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  error: e?.message || 'Live translation session error.',
                })
              );
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      });
    } catch (err) {
      const { message } = extractApiError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session) return;
      try {
        const parsed = JSON.parse(raw.toString());
        if (typeof parsed?.audio === 'string' && parsed.audio.length > 0) {
          session.sendRealtimeInput({
            audio: {
              data: parsed.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // ignore close error
      }
      session = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ParcelCut full-stack server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
