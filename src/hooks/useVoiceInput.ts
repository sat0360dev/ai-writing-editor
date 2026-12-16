import { useCallback, useEffect, useRef, useState } from 'react';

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

interface UseVoiceInputOptions {
  onFinalTranscript: (text: string) => void;
  onRecordedAudio: (blob: Blob) => Promise<void> | void;
}

export function useVoiceInput({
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
  const [isListening, setIsListening] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [createNewBlockPerUtterance, setCreateNewBlockPerUtterance] =
    useState(true);

  const onFinalTranscriptRef = useRef(onFinalTranscript);
  onFinalTranscriptRef.current = onFinalTranscript;
  const onRecordedAudioRef = useRef(onRecordedAudio);
  onRecordedAudioRef.current = onRecordedAudio;

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const restartCountRef = useRef(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);

  const timerRef = useRef<number | null>(null);

  const isActive = isListening || isRecording;

  useEffect(() => {
    if (!isActive) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    timerRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isActive]);

  const cleanupMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const stopVoice = useCallback(() => {
    shouldKeepListeningRef.current = false;
    setInterimTranscript('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = false;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupMediaStream();
      }
    } else {
      cleanupMediaStream();
    }
    setIsRecording(false);
  }, [cleanupMediaStream]);

  const cancelVoice = useCallback(() => {
    shouldKeepListeningRef.current = false;
    setInterimTranscript('');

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
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupMediaStream();
      }
    } else {
      cleanupMediaStream();
    }
    setIsRecording(false);
  }, [cleanupMediaStream]);

  const startBrowserSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'このブラウザはWeb Speech APIに対応していません。「Gemini高精度録音」をお使いください。'
      );
      return;
    }
    setVoiceError(null);
    setInterimTranscript('');
    shouldKeepListeningRef.current = true;
    restartCountRef.current = 0;

    const launch = () => {
      const rec = new Ctor();
      rec.lang = 'ja-JP';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        restartCountRef.current = 0;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            const finalized = text.trim();
            if (finalized) {
              onFinalTranscriptRef.current(finalized);
            }
          } else {
            interim += text;
          }
        }
        setInterimTranscript(interim.trim());
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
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
        setVoiceError(`音声認識エラー: ${event.error}`);
      };

      rec.onend = () => {
        if (shouldKeepListeningRef.current && restartCountRef.current < 8) {
          restartCountRef.current += 1;
          try {
            launch();
            return;
          } catch {
            // fall through to stop
          }
        }
        shouldKeepListeningRef.current = false;
        recognitionRef.current = null;
        setIsListening(false);
        setInterimTranscript('');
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
  }, []);

  const startGeminiRecording = useCallback(async () => {
    if (!mediaRecorderSupported) {
      setVoiceError('この環境はマイク録音（MediaRecorder）に対応していません。');
      return;
    }
    setVoiceError(null);
    cancelRecordingRef.current = false;
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = getSupportedRecorderMimeType();
      const recorder = new MediaRecorder(stream, { mimeType });

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const chunks = audioChunksRef.current;
        const wasCancelled = cancelRecordingRef.current;
        audioChunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupMediaStream();
        setIsRecording(false);

        if (!wasCancelled && chunks.length > 0) {
          const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
          void onRecordedAudioRef.current(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
    } catch (err) {
      cleanupMediaStream();
      setIsRecording(false);
      setVoiceError(
        err instanceof Error
          ? `マイク録音を開始できませんでした: ${err.message}`
          : 'マイクへのアクセスが拒否されました。'
      );
    }
  }, [cleanupMediaStream, mediaRecorderSupported]);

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
    [browserSpeechSupported, isActive, mode, startBrowserSpeech, startGeminiRecording, stopVoice]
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
      shouldKeepListeningRef.current = false;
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
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMediaStream();
    };
  }, [cleanupMediaStream]);

  return {
    mode,
    switchMode,
    isListening,
    isRecording,
    isActive,
    interimTranscript,
    elapsedSec,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    browserSpeechSupported,
    mediaRecorderSupported,
    createNewBlockPerUtterance,
    setCreateNewBlockPerUtterance,
    startVoice,
    stopVoice,
    cancelVoice,
  };
}
