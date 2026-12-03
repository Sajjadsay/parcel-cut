import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Mic,
  Square,
  Upload,
  FileText,
  Download,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Music,
  X,
} from 'lucide-react';
import { PropertyContext } from '../types/reel';

interface VoiceNoteStudioProps {
  context: PropertyContext;
  onApplyAudioToReel: (file: File) => void;
}

type InputMode = 'text' | 'record' | 'upload';
type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

interface PersonRoleOption {
  id: string;
  label: string;
  description: string;
  defaultVoice: VoiceName;
}

const PERSON_ROLES: PersonRoleOption[] = [
  {
    id: 'Real Estate Agent',
    label: 'Real Estate Agent',
    description: 'Confident, warm, persuasive listing presenter',
    defaultVoice: 'Fenrir',
  },
  {
    id: 'Property Owner',
    label: 'Property Owner',
    description: 'Authentic, straightforward, personal landowner tone',
    defaultVoice: 'Charon',
  },
  {
    id: 'Buyer Advisor',
    label: 'Buyer Advisor',
    description: 'Calm, trustworthy investment & road access guide',
    defaultVoice: 'Kore',
  },
  {
    id: 'Broadcast Narrator',
    label: 'Broadcast Narrator',
    description: 'Crisp, authoritative documentary delivery',
    defaultVoice: 'Charon',
  },
  {
    id: 'Luxury Concierge',
    label: 'Luxury Concierge',
    description: 'Refined, welcoming high-end hospitality tone',
    defaultVoice: 'Zephyr',
  },
  {
    id: 'Energetic Promo Host',
    label: 'Energetic Promo Host',
    description: 'Upbeat, brisk short-form social reel hook',
    defaultVoice: 'Puck',
  },
];

const VOICE_OPTIONS: Array<{ id: VoiceName; label: string }> = [
  { id: 'Kore', label: 'Kore · Balanced Warm' },
  { id: 'Puck', label: 'Puck · Bright Energetic' },
  { id: 'Charon', label: 'Charon · Deep Grounded' },
  { id: 'Fenrir', label: 'Fenrir · Rich Assertive' },
  { id: 'Zephyr', label: 'Zephyr · Smooth Calm' },
];

const SOURCE_LANGUAGES = [
  'Auto-detect',
  'Pashto (پښتو)',
  'Urdu (اردو)',
  'English',
  'Arabic (العربية)',
  'Punjabi (پنجابی)',
  'Persian / Dari (فارسی / دری)',
  'Hindi (हिन्दी)',
  'Turkish (Türkçe)',
  'Spanish (Español)',
  'French (Français)',
  'Custom',
];

const TARGET_LANGUAGES = [
  'Pashto (پښتو)',
  'Urdu (اردو)',
  'English',
  'Arabic (العربية)',
  'Punjabi (پنجابی)',
  'Persian / Dari (فارسی / دری)',
  'Hindi (हिन्दी)',
  'Turkish (Türkçe)',
  'Spanish (Español)',
  'French (Français)',
  'Custom',
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio file.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlobUrl(
  base64: string,
  mimeType: string
): { url: string; blob: Blob } {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return { url: URL.createObjectURL(blob), blob };
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VoiceNoteStudio: React.FC<VoiceNoteStudioProps> = ({
  context,
  onApplyAudioToReel,
}) => {
  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [scriptText, setScriptText] = useState(
    'Corner parcel available near Ring Road with direct paved road frontage and all utilities on site. Contact us today to schedule a visit.'
  );

  // Mic Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // Uploaded Voice Note State
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [uploadDragOver, setUploadDragOver] = useState(false);

  // Language, Translation & Role Config
  const [sourceLangChoice, setSourceLangChoice] = useState('Auto-detect');
  const [customSourceLang, setCustomSourceLang] = useState('');
  const [targetLangChoice, setTargetLangChoice] = useState('Pashto (پښتو)');
  const [customTargetLang, setCustomTargetLang] = useState('');
  const [translateEnabled, setTranslateEnabled] = useState(true);
  const [adaptRoleTone, setAdaptRoleTone] = useState(true);
  const [selectedRole, setSelectedRole] = useState<PersonRoleOption>(PERSON_ROLES[0]);
  const [voiceName, setVoiceName] = useState<VoiceName>(PERSON_ROLES[0].defaultVoice);
  const [deliveryNotes, setDeliveryNotes] = useState('');

  // Generation & Output State
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcribedText, setTranscribedText] = useState('');
  const [finalScript, setFinalScript] = useState('');
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
  const [generatedAudioBlob, setGeneratedAudioBlob] = useState<Blob | null>(null);
  const [appliedToReel, setAppliedToReel] = useState(false);

  // Cleanup URLs & active mic on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
      if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
      if (generatedAudioUrl) URL.revokeObjectURL(generatedAudioUrl);
    };
  }, [recordedPreviewUrl, uploadedPreviewUrl, generatedAudioUrl]);

  const effectiveSourceLang =
    sourceLangChoice === 'Custom'
      ? customSourceLang.trim() || 'Auto-detect'
      : sourceLangChoice;

  const effectiveTargetLang =
    targetLangChoice === 'Custom'
      ? customTargetLang.trim() || 'English'
      : targetLangChoice;

  const handleFillFromParcel = () => {
    const parts = [
      context.propertyName || 'Prime land parcel',
      context.location ? `located at ${context.location}` : '',
      context.plotSize ? `measuring ${context.plotSize}` : '',
      context.features ? `featuring ${context.features}` : '',
      context.callToAction || 'Contact us for price and site visit.',
    ].filter(Boolean);
    setScriptText(parts.join('. ').replace(/\.\./g, '.'));
    setInputMode('text');
    setErrorMsg(null);
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      recordChunksRef.current = [];

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: blobType });
        if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
        setRecordedBlob(blob);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
        if (micStreamRef.current) {
          micStreamRef.current.getTracks().forEach((t) => t.stop());
          micStreamRef.current = null;
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Microphone access failed. Check browser permissions.'
      );
    }
  };

  const handleStopRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleSelectUploadedAudio = (file: File) => {
    const isAudio =
      file.type.startsWith('audio/') ||
      /\.(mp3|wav|webm|ogg|m4a|aac|flac)$/i.test(file.name);
    if (!isAudio) {
      setErrorMsg('Please drop or select an audio file (.mp3, .wav, .m4a, .ogg, .webm).');
      return;
    }
    setErrorMsg(null);
    if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
    setUploadedFile(file);
    setUploadedPreviewUrl(URL.createObjectURL(file));
  };

  const runVoiceNoteGeneration = async (overrideText?: string) => {
    setErrorMsg(null);
    setAppliedToReel(false);

    const activeMode: InputMode = overrideText !== undefined ? 'text' : inputMode;

    if (activeMode === 'text') {
      const txt = (overrideText ?? scriptText).trim();
      if (!txt) {
        setErrorMsg('Enter text or fill from parcel context first.');
        return;
      }
    } else if (activeMode === 'record' && !recordedBlob) {
      setErrorMsg('Record a voice memo first before generating.');
      return;
    } else if (activeMode === 'upload' && !uploadedFile) {
      setErrorMsg('Drop or select a voice note audio file first.');
      return;
    }

    setIsGenerating(true);

    try {
      let audioBase64: string | undefined;
      let audioMimeType: string | undefined;

      if (activeMode === 'record' && recordedBlob) {
        if (recordedBlob.size > 20 * 1024 * 1024) {
          throw new Error('Recorded audio is larger than 20 MB. Please record a shorter voice note.');
        }
        audioBase64 = await blobToBase64(recordedBlob);
        audioMimeType = recordedBlob.type || 'audio/webm';
      } else if (activeMode === 'upload' && uploadedFile) {
        if (uploadedFile.size > 20 * 1024 * 1024) {
          throw new Error('Audio file is larger than 20 MB. Please upload a smaller voice note.');
        }
        audioBase64 = await blobToBase64(uploadedFile);
        audioMimeType = uploadedFile.type || 'audio/mpeg';
      }

      const res = await fetch('/api/ai/voice-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputMode: activeMode,
          text: activeMode === 'text' ? overrideText ?? scriptText : undefined,
          audioBase64,
          audioMimeType,
          sourceLanguage: effectiveSourceLang,
          targetLanguage: effectiveTargetLang,
          translateEnabled: overrideText !== undefined ? false : translateEnabled,
          adaptRoleTone: overrideText !== undefined ? false : adaptRoleTone,
          personRole: selectedRole.id,
          roleDescription: selectedRole.description,
          voiceName,
          deliveryNotes,
        }),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        transcribedText?: string;
        finalScript?: string;
        audioBase64?: string;
        mimeType?: string;
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'The voice server is temporarily unavailable or restarting. Please try again in a few seconds.'
            : `Voice service returned HTTP ${res.status}. Please retry in a moment.`
        );
      }

      if (!res.ok) {
        throw new Error(data.error || `Voice note generation failed (HTTP ${res.status}).`);
      }

      if (!data.audioBase64) {
        throw new Error('Voice synthesis did not return audio data.');
      }

      if (generatedAudioUrl) URL.revokeObjectURL(generatedAudioUrl);
      const { url, blob } = base64ToBlobUrl(
        data.audioBase64,
        data.mimeType || 'audio/wav'
      );

      setTranscribedText(data.transcribedText || '');
      setFinalScript(data.finalScript || '');
      setGeneratedAudioUrl(url);
      setGeneratedAudioBlob(blob);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Voice note generation failed.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUseInReel = () => {
    if (!generatedAudioBlob) return;
    const safeLang = effectiveTargetLang
      .split(' ')[0]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const file = new File(
      [generatedAudioBlob],
      `voice-note-${safeLang || 'audio'}.wav`,
      { type: 'audio/wav' }
    );
    onApplyAudioToReel(file);
    setAppliedToReel(true);
  };

  return (
    <div className="space-y-5">
      {/* Input Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#141728] border border-slate-200 dark:border-white/[0.08]">
          {(
            [
              { id: 'text', label: 'Text Script', icon: FileText },
              { id: 'record', label: 'Voice Record', icon: Mic },
              { id: 'upload', label: 'Upload Voice Note', icon: Upload },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = inputMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setInputMode(tab.id);
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#6e74f7] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleFillFromParcel}
          className="px-3 py-1.5 text-xs font-medium text-indigo-600 dark:text-[#818cf8] bg-indigo-50/70 dark:bg-[#6e74f7]/15 border border-indigo-200 dark:border-[#6e74f7]/30 rounded-lg hover:bg-indigo-100 dark:hover:bg-[#6e74f7]/25 transition-colors cursor-pointer whitespace-nowrap"
        >
          Fill from Parcel Context
        </button>
      </div>

      {/* Mode 1: Text Script */}
      {inputMode === 'text' && (
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            Source Text (in any language — Pashto, Urdu, English, Arabic, etc.)
          </label>
          <textarea
            rows={4}
            value={scriptText}
            onChange={(e) => setScriptText(e.target.value)}
            placeholder="Type or paste what you want the voice note to say..."
            className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7] leading-relaxed"
          />
        </div>
      )}

      {/* Mode 2: In-Browser Voice Record */}
      {inputMode === 'record' && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Record Spoken Voice Note
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Speak in Pashto, Urdu, English, or any language — we transcribe, translate, and re-voice it in your chosen role.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              {isRecording && (
                <span className="text-xs font-mono tabular-nums text-red-600 dark:text-red-400 font-semibold">
                  {formatSeconds(recordSeconds)}
                </span>
              )}
              {!isRecording ? (
                <button
                  type="button"
                  onClick={() => void handleStartRecording()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{recordedBlob ? 'Record Again' : 'Start Recording'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop Recording</span>
                </button>
              )}
            </div>
          </div>

          {recordedPreviewUrl && !isRecording && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center gap-3">
              <audio controls src={recordedPreviewUrl} className="flex-1 h-9 min-w-[200px]" />
              <button
                type="button"
                onClick={() => {
                  if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
                  setRecordedBlob(null);
                  setRecordedPreviewUrl(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-500 border border-slate-200 dark:border-white/[0.1] rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mode 3: Direct Voice Note Upload (Drag & Drop) */}
      {inputMode === 'upload' && (
        <div>
          <input
            ref={audioUploadRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleSelectUploadedAudio(file);
              e.target.value = '';
            }}
          />
          <div
            role="button"
            tabIndex={0}
            onClick={() => audioUploadRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                audioUploadRef.current?.click();
              }
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              setUploadDragOver(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (!uploadDragOver) setUploadDragOver(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setUploadDragOver(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setUploadDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleSelectUploadedAudio(file);
            }}
            className={`rounded-xl border-2 border-dashed p-4 cursor-pointer transition-colors ${
              uploadDragOver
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
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {uploadedFile
                      ? uploadedFile.name
                      : 'Drag & drop an existing voice note here, or click to browse'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Supports MP3, WAV, M4A, OGG, WebM, AAC voice messages
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                Choose Audio
              </span>
            </div>

            {uploadedPreviewUrl && (
              <div
                className="mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center gap-3"
                onClick={(e) => e.stopPropagation()}
              >
                <audio controls src={uploadedPreviewUrl} className="flex-1 h-9 min-w-[200px]" />
                <button
                  type="button"
                  onClick={() => {
                    if (uploadedPreviewUrl) URL.revokeObjectURL(uploadedPreviewUrl);
                    setUploadedFile(null);
                    setUploadedPreviewUrl(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-500 border border-slate-200 dark:border-white/[0.1] rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Language & Translation Routing */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10121f] space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Source Language
            </label>
            <select
              value={sourceLangChoice}
              onChange={(e) => setSourceLangChoice(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            >
              {SOURCE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
            {sourceLangChoice === 'Custom' && (
              <input
                type="text"
                value={customSourceLang}
                onChange={(e) => setCustomSourceLang(e.target.value)}
                placeholder="Enter source language (e.g., Sindhi)"
                className="mt-2 w-full px-3 py-1.5 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Target Output Language
            </label>
            <select
              value={targetLangChoice}
              onChange={(e) => setTargetLangChoice(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            >
              {TARGET_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
            {targetLangChoice === 'Custom' && (
              <input
                type="text"
                value={customTargetLang}
                onChange={(e) => setCustomTargetLang(e.target.value)}
                placeholder="Enter target language (e.g., Balochi)"
                className="mt-2 w-full px-3 py-1.5 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={translateEnabled}
              onChange={(e) => setTranslateEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 cursor-pointer"
            />
            <span>Translate to Target Language</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={adaptRoleTone}
              onChange={(e) => setAdaptRoleTone(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 cursor-pointer"
            />
            <span>Adapt Wording to Person Role</span>
          </label>
        </div>
      </div>

      {/* Person Role & Voice Timbre Selector */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label className="text-xs font-semibold text-slate-900 dark:text-white">
            Person Role & Speaking Style
          </label>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Shapes phrasing and vocal delivery
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {PERSON_ROLES.map((role) => {
            const isSelected = selectedRole.id === role.id;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => {
                  setSelectedRole(role);
                  setVoiceName(role.defaultVoice);
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-indigo-600 dark:border-[#6e74f7] bg-indigo-50/70 dark:bg-[#6e74f7]/15'
                    : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#10121f] hover:border-slate-300 dark:hover:border-white/[0.16]'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {role.label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                  {role.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Voice Timbre
            </label>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as VoiceName)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Optional Tone / Pacing Note
            </label>
            <input
              type="text"
              value={deliveryNotes}
              onChange={(e) => setDeliveryNotes(e.target.value)}
              placeholder="e.g., Slow and warm, clear pronunciation"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7]"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="button"
              onClick={() => void runVoiceNoteGeneration()}
              disabled={isGenerating || isRecording}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-[#6e74f7] dark:hover:bg-[#5c62e8] rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AudioLines className="w-4 h-4" />
              <span>{isGenerating ? 'Generating…' : 'Generate Voice Note'}</span>
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Generated Voice Note Player & Editable Script */}
      {generatedAudioUrl && (
        <div className="p-4 rounded-xl border border-teal-500/30 dark:border-[#2dd4bf]/30 bg-teal-50/40 dark:bg-[#10121f] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Generated Voice Note · {effectiveTargetLang} · {selectedRole.label}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                24kHz WAV ready to share or attach directly to your 9:16 reel
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={generatedAudioUrl}
                download={`parcelcut-voice-note.wav`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download WAV</span>
              </a>

              <button
                type="button"
                onClick={handleUseInReel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-[#2dd4bf] hover:bg-teal-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {appliedToReel ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Active on Reel Stage</span>
                  </>
                ) : (
                  <>
                    <Music className="w-3.5 h-3.5" />
                    <span>Use as Reel Track</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <audio controls src={generatedAudioUrl} className="w-full h-10" />

          {transcribedText && (
            <div className="p-3 rounded-lg bg-white/70 dark:bg-[#090b14] border border-slate-200 dark:border-white/[0.06]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Transcribed Original Audio
              </p>
              <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                {transcribedText}
              </p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Final Spoken Script (edit & re-synthesize anytime)
              </label>
              <button
                type="button"
                disabled={isGenerating || !finalScript.trim()}
                onClick={() => void runVoiceNoteGeneration(finalScript)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-[#818cf8] hover:underline disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Re-Synthesize Edited Script</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={finalScript}
              onChange={(e) => setFinalScript(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141728] border border-slate-200 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600 dark:focus:border-[#6e74f7] leading-relaxed"
            />
          </div>
        </div>
      )}
    </div>
  );
};
