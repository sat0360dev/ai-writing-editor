import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeAudioMimeType } from '../utils/audioWavEncoder';
import {
  shouldFlushVoiceSegment,
  type VoiceChunkConfig,
} from '../utils/voiceChunkPolicy';
import { isNearDuplicateTranscript } from '../utils/voiceTranscriptGuard';

export type VoiceInputMode = 'browser' | 'gemini';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function getSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime;
    }
  }
  return 'audio/webm';
}

const DEFAULT_CHUNK_CONFIG: VoiceChunkConfig = {
  minChunkSec: 15,
  maxChunkSec: 25,
  silenceFlushMs: 1200,
  maxTranscribeRpm: 4,
  speechRmsThreshold: 0.015,
};

interface UseVoiceInputOptions {
  chunkConfig?: VoiceChunkConfig;
  onFinalTranscript: (text: string) => void;
  onRecordedAudio: (blob: Blob) => Promise<void> | void;
}

export function useVoiceInput({
  chunkConfig = DEFAULT_CHUNK_CONFIG,
  onFinalTranscript,
  onRecordedAudio,
}: UseVoiceInputOptions) {
  const browserSpeechSupported = Boolean(getSpeechRecognitionCtor());
  const mediaRecorderSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const [mode, setMode] = useState<VoiceInputMode>(() =>
    browserSpeechSupported ? 'browser' : 'gemini'
  );
  const [geminiRealtimeChunking, setGeminiRealtimeChunking] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [segmentElapsedSec, setSegmentElapsedSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [createNewBlockPerUtterance, setCreateNewBlockPerUtterance] =
    useState(true);

  const onFinalTranscriptRef = useRef(onFinalTranscript);
  onFinalTranscriptRef.current = onFinalTranscript;
  const onRecordedAudioRef = useRef(onRecordedAudio);
  onRecordedAudioRef.current = onRecordedAudio;
  const chunkConfigRef = useRef(chunkConfig);
  chunkConfigRef.current = chunkConfig;
  const geminiRealtimeRef = useRef(geminiRealtimeChunking);
  geminiRealtimeRef.current = geminiRealtimeChunking;

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const restartCountRef = useRef(0);
  const interimTranscriptRef = useRef('');
  const reconnectTimerRef = useRef<number | null>(null);
  const onlineListenerRef = useRef<(() => void) | null>(null);
  const lastErrorWasNetworkRef = useRef(false);

  const activeSessionIdRef = useRef(0);
  const isStartingRecordingRef = useRef(false);
  const lastEmittedTranscriptRef = useRef<{ text: string; ts: number } | null>(
    null
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const cancelRecordingRef = useRef(false);
  const rotateSegmentRef = useRef(false);
  const discardSegmentRef = useRef(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const segmentStartedAtRef = useRef(0);
  const lastSpeechAtRef = useRef(0);
  const segmentHasSpeechRef = useRef(false);

  const timerRef = useRef<number | null>(null);

  const isActive = isListening || isRecording;

  useEffect(() => {
    if (!isActive) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setElapsedSec(0);
      setSegmentElapsedSec(0);
      setAudioLevel(0);
      return;
    }
    const startedAt = Date.now();
    timerRef.current = window.setInterval(() => {
      const now = Date.now();
      setElapsedSec(Math.floor((now - startedAt) / 1000));
      if (segmentStartedAtRef.current > 0) {
        setSegmentElapsedSec(
          Math.floor((now - segmentStartedAtRef.current) / 1000)
        );
      }
    }, 500);
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isActive]);

  const updateInterimTranscript = useCallback((value: string) => {
    interimTranscriptRef.current = value;
    setInterimTranscript(value);
  }, []);

  const emitFinalTranscript = useCallback((rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const now = Date.now();
    const last = lastEmittedTranscriptRef.current;
    if (
      last &&
      now - last.ts < 5000 &&
      isNearDuplicateTranscript(last.text, trimmed)
    ) {
      return;
    }
    lastEmittedTranscriptRef.current = { text: trimmed, ts: now };
    onFinalTranscriptRef.current(trimmed);
  }, []);

  const commitPendingInterim = useCallback(() => {
    const pending = interimTranscriptRef.current.trim();
    interimTranscriptRef.current = '';
    setInterimTranscript('');
    if (pending) {
      emitFinalTranscript(pending);
    }
  }, [emitFinalTranscript]);

  const clearReconnectHooks = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (onlineListenerRef.current && typeof window !== 'undefined') {
      window.removeEventListener('online', onlineListenerRef.current);
      onlineListenerRef.current = null;
    }
  }, []);

  const cleanupMediaResources = useCallback(() => {
    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopVoice = useCallback(() => {
    shouldKeepListeningRef.current = false;
    lastErrorWasNetworkRef.current = false;
    clearReconnectHooks();

    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        commitPendingInterim();
      }
      recognitionRef.current = null;
    } else {
      commitPendingInterim();
    }
    setIsListening(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = false;
      rotateSegmentRef.current = false;
      // Discard trailing purely silent segment on stop only if shorter than 1.5s so quiet speech isn't lost
      discardSegmentRef.current =
        geminiRealtimeRef.current &&
        !segmentHasSpeechRef.current &&
        Date.now() - segmentStartedAtRef.current < 1500;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupMediaResources();
      }
    } else {
      activeSessionIdRef.current += 1;
      cleanupMediaResources();
    }
    setIsRecording(false);
  }, [cleanupMediaResources, clearReconnectHooks, commitPendingInterim]);

  const cancelVoice = useCallback(() => {
    activeSessionIdRef.current += 1;
    isStartingRecordingRef.current = false;
    shouldKeepListeningRef.current = false;
    lastErrorWasNetworkRef.current = false;
    clearReconnectHooks();
    updateInterimTranscript('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = true;
      rotateSegmentRef.current = false;
      discardSegmentRef.current = true;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupMediaResources();
      }
    } else {
      cleanupMediaResources();
    }
    setIsRecording(false);
  }, [cleanupMediaResources, clearReconnectHooks, updateInterimTranscript]);

  const flushCurrentSegment = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    if (!segmentHasSpeechRef.current) return;
    rotateSegmentRef.current = true;
    discardSegmentRef.current = false;
    try {
      rec.stop();
    } catch {
      rotateSegmentRef.current = false;
    }
  }, []);

  const startBrowserSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'このブラウザはWeb Speech APIに対応していません。「Gemini高精度録音」をお使いください。'
      );
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    clearReconnectHooks();
    const sessionId = ++activeSessionIdRef.current;
    setVoiceError(null);
    updateInterimTranscript('');
    shouldKeepListeningRef.current = true;
    restartCountRef.current = 0;
    lastErrorWasNetworkRef.current = false;

    const launch = () => {
      if (sessionId !== activeSessionIdRef.current) return;
      clearReconnectHooks();
      const rec = new Ctor();
      rec.lang = 'ja-JP';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        if (sessionId !== activeSessionIdRef.current) return;
        restartCountRef.current = 0;
        lastErrorWasNetworkRef.current = false;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            const finalized = text.trim();
            if (finalized) {
              interimTranscriptRef.current = '';
              emitFinalTranscript(finalized);
            }
          } else {
            interim += text;
          }
        }
        updateInterimTranscript(interim.trim());
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (sessionId !== activeSessionIdRef.current) return;
        if (event.error === 'aborted') return;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          shouldKeepListeningRef.current = false;
          setIsListening(false);
          setVoiceError('マイクの使用が許可されていません。ブラウザの権限設定を確認してください。');
          return;
        }
        if (event.error === 'no-speech') {
          return;
        }
        if (event.error === 'network') {
          lastErrorWasNetworkRef.current = true;
          setVoiceError(
            'ネットワークエラーが発生しました。認識途中のテキストは保持した上で自動再接続します（不安定な環境ではローカル録音保持・再送対応の「Gemini高精度録音」がおすすめです）。'
          );
          return;
        }
        setVoiceError(`音声認識エラー: ${event.error}`);
      };

      rec.onend = () => {
        if (sessionId !== activeSessionIdRef.current) return;
        commitPendingInterim();
        if (shouldKeepListeningRef.current) {
          if (lastErrorWasNetworkRef.current) {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              setVoiceError(
                'オフラインを検出しました。オンライン復帰後に自動で音声認識を再開します（認識途中の内容は保持済みです）。'
              );
              const handleOnline = () => {
                onlineListenerRef.current = null;
                if (
                  sessionId !== activeSessionIdRef.current ||
                  !shouldKeepListeningRef.current
                ) {
                  return;
                }
                setVoiceError(null);
                try {
                  launch();
                } catch {
                  shouldKeepListeningRef.current = false;
                  setIsListening(false);
                }
              };
              onlineListenerRef.current = handleOnline;
              if (typeof window !== 'undefined') {
                window.addEventListener('online', handleOnline, { once: true });
              }
              return;
            }
            if (restartCountRef.current < 6) {
              restartCountRef.current += 1;
              const delay = Math.min(
                8000,
                1500 * Math.pow(2, restartCountRef.current - 1)
              );
              reconnectTimerRef.current = window.setTimeout(() => {
                reconnectTimerRef.current = null;
                if (
                  sessionId !== activeSessionIdRef.current ||
                  !shouldKeepListeningRef.current
                ) {
                  return;
                }
                try {
                  launch();
                } catch {
                  shouldKeepListeningRef.current = false;
                  recognitionRef.current = null;
                  setIsListening(false);
                }
              }, delay);
              return;
            }
          } else if (restartCountRef.current < 8) {
            restartCountRef.current += 1;
            try {
              launch();
              return;
            } catch {
              // fall through to stop
            }
          }
        }
        shouldKeepListeningRef.current = false;
        recognitionRef.current = null;
        setIsListening(false);
        updateInterimTranscript('');
      };

      recognitionRef.current = rec;
      rec.start();
    };

    try {
      launch();
      setIsListening(true);
    } catch (err) {
      shouldKeepListeningRef.current = false;
      setIsListening(false);
      setVoiceError(
        err instanceof Error ? err.message : '音声認識の開始に失敗しました。'
      );
    }
  }, [clearReconnectHooks, commitPendingInterim, emitFinalTranscript, updateInterimTranscript]);

  const startGeminiRecording = useCallback(async () => {
    if (!mediaRecorderSupported) {
      setVoiceError('この環境はマイク録音（MediaRecorder）に対応していません。');
      return;
    }
    if (
      isStartingRecordingRef.current ||
      mediaRecorderRef.current ||
      mediaStreamRef.current
    ) {
      return;
    }
    isStartingRecordingRef.current = true;
    const sessionId = ++activeSessionIdRef.current;

    setVoiceError(null);
    cancelRecordingRef.current = false;
    rotateSegmentRef.current = false;
    discardSegmentRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      isStartingRecordingRef.current = false;

      if (
        sessionId !== activeSessionIdRef.current ||
        cancelRecordingRef.current
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      const mimeType = getSupportedRecorderMimeType();

      // Setup lightweight Web Audio API analyser for VAD silence detection
      let analyser: AnalyserNode | null = null;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const node = ctx.createAnalyser();
          node.fftSize = 1024;
          source.connect(node);
          audioCtxRef.current = ctx;
          analyserRef.current = node;
          analyser = node;
        }
      } catch {
        analyser = null;
      }

      const startSegment = () => {
        if (
          sessionId !== activeSessionIdRef.current ||
          !mediaStreamRef.current ||
          cancelRecordingRef.current
        ) {
          return;
        }
        const segmentChunks: Blob[] = [];
        let segmentEmitted = false;
        segmentStartedAtRef.current = Date.now();
        lastSpeechAtRef.current = Date.now();
        // If no AudioContext analyser is available, assume speech is present so timer fallback works
        segmentHasSpeechRef.current = analyser === null;

        const recorder = new MediaRecorder(mediaStreamRef.current, { mimeType });

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            segmentChunks.push(e.data);
          }
        };

        recorder.onerror = () => {
          if (
            !segmentEmitted &&
            !cancelRecordingRef.current &&
            segmentChunks.length > 0
          ) {
            segmentEmitted = true;
            const blob = new Blob(segmentChunks, {
              type: normalizeAudioMimeType(recorder.mimeType || mimeType),
            });
            void onRecordedAudioRef.current(blob);
          }
          setVoiceError(
            '録音中に一時的なエラーが発生しましたが、録音済みの音声データは破棄せず文字起こしキューへ退避しました。'
          );
        };

        recorder.onstop = () => {
          const wasCancelled = cancelRecordingRef.current;
          const shouldRotate = rotateSegmentRef.current;
          const shouldDiscard = discardSegmentRef.current;
          rotateSegmentRef.current = false;
          discardSegmentRef.current = false;
          if (mediaRecorderRef.current === recorder) {
            mediaRecorderRef.current = null;
          }

          if (
            !segmentEmitted &&
            !wasCancelled &&
            !shouldDiscard &&
            segmentChunks.length > 0
          ) {
            segmentEmitted = true;
            const blob = new Blob(segmentChunks, {
              type: normalizeAudioMimeType(recorder.mimeType || mimeType),
            });
            void onRecordedAudioRef.current(blob);
          }

          if (
            shouldRotate &&
            !wasCancelled &&
            sessionId === activeSessionIdRef.current &&
            mediaStreamRef.current
          ) {
            startSegment();
          } else {
            cleanupMediaResources();
            setIsRecording(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
      };

      startSegment();
      setIsRecording(true);

      const sampleBuffer = analyser
        ? new Float32Array(analyser.fftSize)
        : null;

      vadTimerRef.current = window.setInterval(() => {
        const rec = mediaRecorderRef.current;
        if (!rec || rec.state !== 'recording') return;

        const now = Date.now();
        const cfg = chunkConfigRef.current;

        if (analyser && sampleBuffer) {
          analyser.getFloatTimeDomainData(sampleBuffer);
          let sumSq = 0;
          for (let i = 0; i < sampleBuffer.length; i++) {
            sumSq += sampleBuffer[i] * sampleBuffer[i];
          }
          const rms = Math.sqrt(sumSq / sampleBuffer.length);
          const normalized = Math.min(1, rms * 10);
          setAudioLevel(normalized);

          if (rms >= cfg.speechRmsThreshold) {
            segmentHasSpeechRef.current = true;
            lastSpeechAtRef.current = now;
          }
        }

        if (!geminiRealtimeRef.current) return;

        const decision = shouldFlushVoiceSegment({
          elapsedMs: now - segmentStartedAtRef.current,
          silenceMs: now - lastSpeechAtRef.current,
          hasSpeech: segmentHasSpeechRef.current,
          minChunkMs: cfg.minChunkSec * 1000,
          maxChunkMs: cfg.maxChunkSec * 1000,
          silenceFlushMs: cfg.silenceFlushMs,
        });

        if (decision === 'silence_cut' || decision === 'max_duration_cut') {
          rotateSegmentRef.current = true;
          discardSegmentRef.current = false;
          try {
            rec.stop();
          } catch {
            rotateSegmentRef.current = false;
          }
        } else if (decision === 'discard_silent') {
          rotateSegmentRef.current = true;
          discardSegmentRef.current = true;
          try {
            rec.stop();
          } catch {
            rotateSegmentRef.current = false;
            discardSegmentRef.current = false;
          }
        }
      }, 200);
    } catch (err) {
      isStartingRecordingRef.current = false;
      cleanupMediaResources();
      setIsRecording(false);
      setVoiceError(
        err instanceof Error
          ? `マイク録音を開始できませんでした: ${err.message}`
          : 'マイクへのアクセスが拒否されました。'
      );
    }
  }, [cleanupMediaResources, mediaRecorderSupported]);

  const startVoice = useCallback(
    (overrideMode?: VoiceInputMode) => {
      const targetMode = overrideMode ?? mode;
      if (isActive) {
        stopVoice();
        return;
      }
      if (targetMode === 'browser' && browserSpeechSupported) {
        startBrowserSpeech();
      } else {
        void startGeminiRecording();
      }
    },
    [
      browserSpeechSupported,
      isActive,
      mode,
      startBrowserSpeech,
      startGeminiRecording,
      stopVoice,
    ]
  );

  const switchMode = useCallback(
    (nextMode: VoiceInputMode) => {
      if (isActive) {
        cancelVoice();
      }
      setVoiceError(null);
      setMode(nextMode);
    },
    [cancelVoice, isActive]
  );

  useEffect(() => {
    return () => {
      activeSessionIdRef.current += 1;
      isStartingRecordingRef.current = false;
      shouldKeepListeningRef.current = false;
      clearReconnectHooks();
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        cancelRecordingRef.current = true;
        rotateSegmentRef.current = false;
        discardSegmentRef.current = true;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMediaResources();
    };
  }, [cleanupMediaResources, clearReconnectHooks]);

  return {
    mode,
    switchMode,
    geminiRealtimeChunking,
    setGeminiRealtimeChunking,
    isListening,
    isRecording,
    isActive,
    interimTranscript,
    elapsedSec,
    segmentElapsedSec,
    audioLevel,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    browserSpeechSupported,
    mediaRecorderSupported,
    createNewBlockPerUtterance,
    setCreateNewBlockPerUtterance,
    startVoice,
    stopVoice,
    cancelVoice,
    flushCurrentSegment,
  };
}
