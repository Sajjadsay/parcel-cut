import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  Mic,
  MicOff,
  Upload,
  Search,
  AlertCircle,
  CheckCircle2,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { MediaAsset, PropertyContext } from '../types/reel';
import { VoiceNoteStudio } from './VoiceNoteStudio';

export type AiTabId =
  | 'voice_notes'
  | 'translate'
  | 'decide'
  | 'analyze_doc'
  | 'embed_match';

interface AiStudioWorkspaceProps {
  activeTab: AiTabId;
  assets: MediaAsset[];
  context: PropertyContext;
  selectedAssetId: string | null;
  onApplyExtractedContext: (patch: Partial<PropertyContext>) => void;
  onSelectAndJumpAsset: (assetId: string) => void;
  onApplyAudioToReel: (file: File) => void;
}

interface DecisionAnswer {
  type: 'noul' | 'choice' | 'score';
  noul?: number;
  choice?: string;
  score?: number;
  confidence?: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

interface DocAnalysisResult {
  summary?: string;
  keyPoints?: string[];
  answer?: string;
  extractedContext?: {
    propertyName?: string;
    location?: string;
    plotSize?: string;
    features?: string;
    callToAction?: string;
  };
}

interface EmbedMatchItem {
  id: string;
  title: string;
  category: string;
  similarity: number;
}

const TARGET_LANGUAGES = [
  { code: 'es', label: 'Spanish (es)' },
  { code: 'ar', label: 'Arabic (ar)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'ur', label: 'Urdu (ur)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'zh', label: 'Mandarin (zh)' },
  { code: 'de', label: 'German (de)' },
  { code: 'pt', label: 'Portuguese (pt)' },
];

function float32ToBase64Pcm16(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

async function blobUrlToBase64(
  url: string
): Promise<{ data: string; mimeType: string } | null> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const mimeType = blob.type || 'image/jpeg';
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const s = typeof reader.result === 'string' ? reader.result : '';
        const idx = s.indexOf(',');
        resolve(idx >= 0 ? s.slice(idx + 1) : s);
      };
      reader.onerror = () => reject(new Error('Read error'));
      reader.readAsDataURL(blob);
    });
    return { data, mimeType };
  } catch {
    return null;
  }
}

async function parseJsonResponse<T extends { error?: string }>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const raw = await res.text();
  let data: T;
  try {
    data = (raw ? JSON.parse(raw) : {}) as T;
  } catch {
    throw new Error(
      res.ok
        ? 'Unexpected non-JSON response from server.'
        : `${fallbackError} (HTTP ${res.status}).`
    );
  }
  if (!res.ok) {
    throw new Error(data.error || `${fallbackError} (HTTP ${res.status}).`);
  }
  return data;
}

export const AiStudioWorkspace: React.FC<AiStudioWorkspaceProps> = ({
  activeTab,
  assets,
  context,
  selectedAssetId,
  onApplyExtractedContext,
  onSelectAndJumpAsset,
  onApplyAudioToReel,
}) => {
  // ---- 1. Live Translation State ----
  const [targetLang, setTargetLang] = useState('es');
  const [echoTarget, setEchoTarget] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isLiveRef = useRef(false);

  const stopLiveTranslation = () => {
    isLiveRef.current = false;
    setLiveStatus('idle');

    scheduledSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    scheduledSourcesRef.current = [];

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopLiveTranslation();
    };
  }, []);

  const startLiveTranslation = async () => {
    stopLiveTranslation();
    setLiveError(null);
    setLiveStatus('connecting');
    setInputTranscript('');
    setOutputTranscript('');

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = micStream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws/live-translate?targetLang=${encodeURIComponent(
          targetLang
        )}&echoTarget=${echoTarget ? 'true' : 'false'}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        isLiveRef.current = true;
        setLiveStatus('live');

        const source = inputCtx.createMediaStreamSource(micStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          if (!isLiveRef.current || ws.readyState !== WebSocket.OPEN) return;
          const base64 = float32ToBase64Pcm16(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string);
          if (msg.error) {
            setLiveError(msg.error);
            stopLiveTranslation();
            return;
          }
          if (msg.inputTranscript) {
            setInputTranscript((prev) =>
              prev ? `${prev} ${msg.inputTranscript}`.trim() : msg.inputTranscript
            );
          }
          if (msg.outputTranscript) {
            setOutputTranscript((prev) =>
              prev ? `${prev} ${msg.outputTranscript}`.trim() : msg.outputTranscript
            );
          }
          if (msg.interrupted) {
            scheduledSourcesRef.current.forEach((src) => {
              try {
                src.stop();
              } catch {
                // ignore
              }
            });
            scheduledSourcesRef.current = [];
            nextStartTimeRef.current = outputCtx.currentTime;
          }
          if (msg.audio) {
            const float32 = base64Pcm16ToFloat32(msg.audio);
            const buffer = outputCtx.createBuffer(1, float32.length, 24000);
            buffer.getChannelData(0).set(float32);
            const srcNode = outputCtx.createBufferSource();
            srcNode.buffer = buffer;
            srcNode.connect(outputCtx.destination);

            const startAt = Math.max(outputCtx.currentTime, nextStartTimeRef.current);
            srcNode.start(startAt);
            nextStartTimeRef.current = startAt + buffer.duration;
            scheduledSourcesRef.current.push(srcNode);
            srcNode.onended = () => {
              scheduledSourcesRef.current = scheduledSourcesRef.current.filter(
                (n) => n !== srcNode
              );
            };
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setLiveError('WebSocket connection error during live translation.');
        stopLiveTranslation();
      };

      ws.onclose = () => {
        if (isLiveRef.current) {
          stopLiveTranslation();
        }
      };
    } catch (err) {
      setLiveError(
        err instanceof Error
          ? err.message
          : 'Microphone access or audio initialization failed.'
      );
      stopLiveTranslation();
    }
  };

  // ---- 2. Sort, Score & Decide (gemini-decision-1) ----
  const [decisionNotes, setDecisionNotes] = useState(
    'Corner parcel bordering two paved roads with overhead electricity and municipal water connection.'
  );
  const [includeSelectedImageInDecision, setIncludeSelectedImageInDecision] =
    useState(true);
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionAnswers, setDecisionAnswers] = useState<Record<
    string,
    DecisionAnswer
  > | null>(null);

  const handleRunDecision = async () => {
    setDecisionLoading(true);
    setDecisionError(null);

    try {
      const selectedAsset =
        assets.find((a) => a.id === selectedAssetId) ??
        assets.find((a) => a.mediaType === 'image') ??
        null;

      let sampleAssetPath: string | undefined;
      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;

      if (includeSelectedImageInDecision && selectedAsset && selectedAsset.mediaType === 'image') {
        if (selectedAsset.isSample && selectedAsset.url.startsWith('/src/assets/images/')) {
          sampleAssetPath = selectedAsset.url;
        } else {
          const encoded = await blobUrlToBase64(selectedAsset.url);
          if (encoded) {
            imageBase64 = encoded.data;
            imageMimeType = encoded.mimeType;
          }
        }
      }

      const res = await fetch('/api/ai/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parcelContext: {
            propertyName: context.propertyName,
            location: context.location,
            plotSize: context.plotSize,
            features: context.features,
            callToAction: context.callToAction,
            targetDurationSec: context.targetDurationSec,
            assetCount: assets.length,
          },
          evaluationText: decisionNotes,
          sampleAssetPath,
          imageBase64,
          imageMimeType,
        }),
      });
      const data = await parseJsonResponse<{
        answers?: Record<string, DecisionAnswer>;
        error?: string;
      }>(res, 'Decision evaluation failed');
      setDecisionAnswers(data.answers ?? null);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Decision request failed.');
    } finally {
      setDecisionLoading(false);
    }
  };

  // ---- 3. Analyze Docs & Files (gemini-4-hydrogen) ----
  const docInputRef = useRef<HTMLInputElement>(null);
  const [docFiles, setDocFiles] = useState<File[]>([]);
  const [docDragOver, setDocDragOver] = useState(false);
  const [docQuestion, setDocQuestion] = useState(
    'Extract parcel size, location, zoning or road access details, and suggest reel title/CTA details.'
  );
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<DocAnalysisResult | null>(null);
  const [docAppliedNotice, setDocAppliedNotice] = useState(false);

  const resolveDocMime = (file: File): string => {
    if (file.type) return file.type;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.docx'))
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (lower.endsWith('.xlsx'))
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (lower.endsWith('.pptx'))
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    return '';
  };

  const appendDocFiles = (incoming: FileList | File[]) => {
    const valid = Array.from(incoming).filter((f) => Boolean(resolveDocMime(f)));
    if (valid.length === 0) {
      setDocError('Select or drop .pdf, .docx, .xlsx, or .pptx files.');
      return;
    }
    setDocError(null);
    setDocFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const uniqueNew = valid.filter((f) => !existingKeys.has(`${f.name}:${f.size}`));
      return [...prev, ...uniqueNew].slice(0, 8);
    });
  };

  const handleAnalyzeDocument = async () => {
    if (docFiles.length === 0) {
      setDocError('Select or drop one or more .pdf, .docx, .xlsx, or .pptx files first.');
      return;
    }
    setDocLoading(true);
    setDocError(null);
    setDocAppliedNotice(false);

    try {
      const documents = await Promise.all(
        docFiles.map(async (file) => ({
          fileName: file.name,
          mimeType: resolveDocMime(file),
          dataBase64: await fileToBase64(file),
        }))
      );
      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documents,
          question: docQuestion,
        }),
      });
      const data = await parseJsonResponse<DocAnalysisResult & { error?: string }>(
        res,
        'Document analysis failed'
      );
      setDocResult(data);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setDocLoading(false);
    }
  };

  // ---- 4. Smart Search & Match (gemini-embedding-2) ----
  const queryMediaInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState(
    'corner plot with paved road access and power lines'
  );
  const [queryMediaFiles, setQueryMediaFiles] = useState<File[]>([]);
  const [queryDragOver, setQueryDragOver] = useState(false);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matches, setMatches] = useState<EmbedMatchItem[]>([]);

  const appendQueryMediaFiles = (incoming: FileList | File[]) => {
    const valid = Array.from(incoming).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('audio/')
    );
    if (valid.length === 0) {
      setMatchError('Drop image or audio files to attach as reference.');
      return;
    }
    setMatchError(null);
    setQueryMediaFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const uniqueNew = valid.filter((f) => !existingKeys.has(`${f.name}:${f.size}`));
      return [...prev, ...uniqueNew].slice(0, 6);
    });
  };

  const handleRunSmartMatch = async () => {
    if (assets.length === 0) {
      setMatchError('Add source media assets first to search and rank.');
      return;
    }
    setMatchLoading(true);
    setMatchError(null);

    try {
      const queryMediaItems = await Promise.all(
        queryMediaFiles.map(async (file) => ({
          data: await fileToBase64(file),
          mimeType: file.type || 'image/jpeg',
        }))
      );

      const candidates = await Promise.all(
        assets.map(async (a) => {
          const textDesc = `${a.name} (${a.category}, ${a.orientation}, ${a.aspectRatioLabel}): ${
            a.captionOverride || context.features
          }`;
          if (a.mediaType === 'image') {
            if (a.isSample && a.url.startsWith('/src/assets/images/')) {
              return {
                id: a.id,
                title: a.name,
                category: a.category,
                text: textDesc,
                sampleAssetPath: a.url,
              };
            }
            const encoded = await blobUrlToBase64(a.url);
            return {
              id: a.id,
              title: a.name,
              category: a.category,
              text: textDesc,
              imageBase64: encoded?.data,
              imageMimeType: encoded?.mimeType,
            };
          }
          return {
            id: a.id,
            title: a.name,
            category: a.category,
            text: textDesc,
          };
        })
      );

      const res = await fetch('/api/ai/embed-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queryText: searchQuery,
          queryMediaItems,
          candidates,
        }),
      });
      const data = await parseJsonResponse<{
        matches?: EmbedMatchItem[];
        error?: string;
      }>(res, 'Semantic matching failed');
      setMatches(data.matches ?? []);
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : 'Semantic matching failed.');
    } finally {
      setMatchLoading(false);
    }
  };

  const viewHeaderMap: Record<AiTabId, { title: string; subtitle: string }> = {
    voice_notes: {
      title: 'AI Voice Note Studio',
      subtitle:
        'Generate role-based voice notes in Pashto, Urdu, English, and more from text, mic recording, or uploaded audio—with full language translation.',
    },
    translate: {
      title: 'Live Speech Translation',
      subtitle:
        'Real-time voice-to-voice translation across 70+ languages for multilingual property tours.',
    },
    decide: {
      title: 'Sort, Score & Decide',
      subtitle:
        'Calibrated publish readiness, parcel categorization, and listing clarity scoring.',
    },
    analyze_doc: {
      title: 'Analyze Docs & Files',
      subtitle:
        'Upload PDF, Word, Excel, or PowerPoint files to extract property facts and reel metadata.',
    },
    embed_match: {
      title: 'Smart Search & Match',
      subtitle:
        'Rank your land images, videos, and maps by multimodal semantic similarity.',
    },
  };

  const currentHeader = viewHeaderMap[activeTab];

  return (
    <section className="space-y-5">
      <div className="pb-4 border-b border-slate-200 dark:border-white/[0.08]">
        <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          {currentHeader.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {currentHeader.subtitle}
        </p>
      </div>

      {/* 0. VOICE NOTE STUDIO */}
      {activeTab === 'voice_notes' && (
        <VoiceNoteStudio
          context={context}
          onApplyAudioToReel={onApplyAudioToReel}
        />
      )}

      {/* 1. LIVE TRANSLATION */}
      {activeTab === 'translate' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target Spoken Language
                </label>
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  disabled={liveStatus !== 'idle'}
                  className="px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7] disabled:opacity-60"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 py-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={echoTarget}
                  disabled={liveStatus !== 'idle'}
                  onChange={(e) => setEchoTarget(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 cursor-pointer"
                />
                <span>Echo Target-Language Speech</span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              {liveStatus === 'idle' ? (
                <button
                  type="button"
                  onClick={() => void startLiveTranslation()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-4 h-4" />
                  <span>Start Live Interpreter</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopLiveTranslation}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MicOff className="w-4 h-4" />
                  <span>
                    {liveStatus === 'connecting'
                      ? 'Connecting…'
                      : 'Stop Live Session'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {liveError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{liveError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#10121f]">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Spoken Input Transcript (16kHz PCM)
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-200 min-h-[96px] whitespace-pre-wrap leading-relaxed">
                {inputTranscript ||
                  'Speak your property tour narration or buyer inquiry after starting the live interpreter.'}
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#10121f]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Translated Output (24kHz Audio + Transcript)
                </p>
                {outputTranscript && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyExtractedContext({
                        callToAction: outputTranscript.slice(0, 72),
                      })
                    }
                    className="text-[11px] font-medium text-indigo-600 dark:text-[#818cf8] hover:underline cursor-pointer"
                  >
                    Use as Reel CTA
                  </button>
                )}
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-200 min-h-[96px] whitespace-pre-wrap leading-relaxed">
                {outputTranscript ||
                  'Real-time translated audio plays automatically while the target-language transcript streams here.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2. SORT, SCORE & DECIDE */}
      {activeTab === 'decide' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-7">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Listing Notes & Context to Evaluate
              </label>
              <input
                type="text"
                value={decisionNotes}
                onChange={(e) => setDecisionNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              />
            </div>

            <div className="lg:col-span-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 py-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSelectedImageInDecision}
                  onChange={(e) =>
                    setIncludeSelectedImageInDecision(e.target.checked)
                  }
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 cursor-pointer"
                />
                <span>Include Selected Photo</span>
              </label>
            </div>

            <div className="lg:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={() => void handleRunDecision()}
                disabled={decisionLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckSquare className="w-4 h-4" />
                <span>{decisionLoading ? 'Scoring…' : 'Evaluate Parcel'}</span>
              </button>
            </div>
          </div>

          {decisionError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{decisionError}</span>
            </div>
          )}

          {decisionAnswers && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {decisionAnswers.reel_ready_gate?.type === 'noul' && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f]">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Publish Readiness (Yes/No)
                  </p>
                  <p className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1">
                    {(decisionAnswers.reel_ready_gate.noul ?? 0) >= 0.5
                      ? 'Ready to Publish'
                      : 'Needs Details'}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-teal-700 dark:text-[#2dd4bf] mt-1">
                    P(yes) = {(decisionAnswers.reel_ready_gate.noul ?? 0).toFixed(2)} · Conf{' '}
                    {Math.round((decisionAnswers.reel_ready_gate.confidence ?? 0) * 100)}%
                  </p>
                </div>
              )}

              {decisionAnswers.parcel_classification?.type === 'choice' && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f]">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Parcel Category
                  </p>
                  <p className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1 capitalize">
                    {(decisionAnswers.parcel_classification.choice ?? 'other').replace(
                      /_/g,
                      ' '
                    )}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-indigo-700 dark:text-[#818cf8] mt-1">
                    Confidence{' '}
                    {Math.round(
                      (decisionAnswers.parcel_classification.confidence ?? 0) * 100
                    )}
                    %
                  </p>
                </div>
              )}

              {decisionAnswers.listing_clarity?.type === 'score' && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f]">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Listing Clarity Rubric
                  </p>
                  <p className="font-display text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                    {(decisionAnswers.listing_clarity.score ?? 0).toFixed(2)} / 3.00
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                    {(() => {
                      const probs =
                        decisionAnswers.listing_clarity?.probabilities ?? {};
                      const topKey = Object.entries(probs).sort(
                        ([, a], [, b]) => b - a
                      )[0]?.[0];
                      return topKey
                        ? decisionAnswers.listing_clarity?.legend?.[topKey]
                        : '';
                    })()}
                  </p>
                </div>
              )}

              {decisionAnswers.visual_hook_strength?.type === 'score' && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f]">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Visual Hook Strength
                  </p>
                  <p className="font-display text-lg font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1">
                    {(decisionAnswers.visual_hook_strength.score ?? 0).toFixed(2)} / 2.00
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                    {(() => {
                      const probs =
                        decisionAnswers.visual_hook_strength?.probabilities ?? {};
                      const topKey = Object.entries(probs).sort(
                        ([, a], [, b]) => b - a
                      )[0]?.[0];
                      return topKey
                        ? decisionAnswers.visual_hook_strength?.legend?.[topKey]
                        : '';
                    })()}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. ANALYZE DOCS & FILES */}
      {activeTab === 'analyze_doc' && (
        <div className="space-y-5">
          {/* Drag & Drop Multi-Document Zone */}
          <div>
            <input
              ref={docInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  appendDocFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => docInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  docInputRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                setDocDragOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (!docDragOver) setDocDragOver(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDocDragOver(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDocDragOver(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  appendDocFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl border-2 border-dashed p-4 cursor-pointer transition-colors ${
                docDragOver
                  ? 'border-indigo-600 dark:border-[#6e74f7] bg-indigo-50/80 dark:bg-[#6e74f7]/15'
                  : 'border-slate-300 dark:border-white/[0.14] bg-slate-50/60 dark:bg-[#10121f] hover:border-indigo-500/60 dark:hover:border-[#6e74f7]/60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-indigo-600/10 dark:bg-[#6e74f7]/20 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-indigo-600 dark:text-[#818cf8]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {docDragOver
                        ? 'Drop documents to attach'
                        : 'Drag & drop property documents here, or click to select multiple'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Supports PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx) · up to 8 files
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                  Browse Docs
                </span>
              </div>

              {docFiles.length > 0 && (
                <div
                  className="mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  {docFiles.map((file) => (
                    <div
                      key={`${file.name}:${file.size}`}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-800 dark:text-slate-200"
                    >
                      <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-[#818cf8] shrink-0" />
                      <span className="max-w-[180px] truncate">{file.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDocFiles((prev) =>
                            prev.filter(
                              (f) => !(f.name === file.name && f.size === file.size)
                            )
                          )
                        }
                        title={`Remove ${file.name}`}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-9">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Grounded Question
              </label>
              <input
                type="text"
                value={docQuestion}
                onChange={(e) => setDocQuestion(e.target.value)}
                placeholder="Ask about parcel dimensions, zoning, or pricing..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              />
            </div>

            <div className="lg:col-span-3">
              <button
                type="button"
                onClick={() => void handleAnalyzeDocument()}
                disabled={docLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-4 h-4" />
                <span>
                  {docLoading
                    ? 'Analyzing…'
                    : docFiles.length > 1
                      ? `Analyze ${docFiles.length} Files`
                      : 'Analyze File'}
                </span>
              </button>
            </div>
          </div>

          {docError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{docError}</span>
            </div>
          )}

          {docResult && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#10121f] space-y-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Summary & Grounded Answer
                  </p>
                  {docResult.summary && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {docResult.summary}
                    </p>
                  )}
                  {docResult.answer && (
                    <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                      {docResult.answer}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#10121f] space-y-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Extracted Key Points
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {(docResult.keyPoints ?? []).map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {docResult.extractedContext && (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#10121f]">
                  <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Extracted Reel Metadata
                    </p>
                    <p className="truncate max-w-xl">
                      {[
                        docResult.extractedContext.propertyName,
                        docResult.extractedContext.location,
                        docResult.extractedContext.plotSize,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Structured parcel fields ready to apply.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const ext = docResult.extractedContext ?? {};
                      onApplyExtractedContext({
                        ...(ext.propertyName ? { propertyName: ext.propertyName } : {}),
                        ...(ext.location ? { location: ext.location } : {}),
                        ...(ext.plotSize ? { plotSize: ext.plotSize } : {}),
                        ...(ext.features ? { features: ext.features } : {}),
                        ...(ext.callToAction ? { callToAction: ext.callToAction } : {}),
                      });
                      setDocAppliedNotice(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {docAppliedNotice ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Applied to Reel</span>
                      </>
                    ) : (
                      <span>Apply Extracted Details to Reel</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. SMART SEARCH & MATCH (gemini-embedding-2) */}
      {activeTab === 'embed_match' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-9">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Semantic Search Query (Text)
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Describe terrain, road frontage, or map view..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              />
            </div>

            <div className="lg:col-span-3">
              <button
                type="button"
                onClick={() => void handleRunSmartMatch()}
                disabled={matchLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                <span>{matchLoading ? 'Matching…' : 'Rank Matches'}</span>
              </button>
            </div>
          </div>

          {/* Drag & Drop Multi-Reference Media Zone */}
          <div>
            <input
              ref={queryMediaInputRef}
              type="file"
              multiple
              accept="image/*,audio/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  appendQueryMediaFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => queryMediaInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  queryMediaInputRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                setQueryDragOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (!queryDragOver) setQueryDragOver(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setQueryDragOver(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setQueryDragOver(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  appendQueryMediaFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl border-2 border-dashed px-4 py-3 cursor-pointer transition-colors ${
                queryDragOver
                  ? 'border-indigo-600 dark:border-[#6e74f7] bg-indigo-50/80 dark:bg-[#6e74f7]/15'
                  : 'border-slate-300 dark:border-white/[0.14] bg-slate-50/60 dark:bg-[#10121f] hover:border-indigo-500/60 dark:hover:border-[#6e74f7]/60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Upload className="w-4 h-4 text-indigo-600 dark:text-[#818cf8] shrink-0" />
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {queryDragOver
                      ? 'Drop reference images or audio clips'
                      : 'Optional: Drag & drop reference images or audio clips (multiple allowed), or click to browse'}
                  </p>
                </div>
                <span className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                  Attach References
                </span>
              </div>

              {queryMediaFiles.length > 0 && (
                <div
                  className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  {queryMediaFiles.map((file) => (
                    <div
                      key={`${file.name}:${file.size}`}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-800 dark:text-slate-200"
                    >
                      <span className="max-w-[160px] truncate">{file.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setQueryMediaFiles((prev) =>
                            prev.filter(
                              (f) => !(f.name === file.name && f.size === file.size)
                            )
                          )
                        }
                        title={`Remove ${file.name}`}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {matchError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{matchError}</span>
            </div>
          )}

          {matches.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-xl bg-white dark:bg-[#10121f]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Rank</th>
                    <th className="py-2.5 px-4">Source Asset</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 text-right">Cosine Similarity</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {matches.map((m, idx) => (
                    <tr
                      key={m.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {m.title}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                        {m.category.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-[#2dd4bf]">
                        {m.similarity.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectAndJumpAsset(m.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-[#818cf8] hover:underline cursor-pointer"
                        >
                          <span>Jump to Shot</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
