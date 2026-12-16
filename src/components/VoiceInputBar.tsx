import React from 'react';
import { Loader2, Mic, Square, X } from 'lucide-react';
import type { VoiceInputMode } from '../hooks/useVoiceInput';

interface VoiceInputBarProps {
  mode: VoiceInputMode;
  isListening: boolean;
  isRecording: boolean;
  isTranscribing: boolean;
  interimTranscript: string;
  elapsedSec: number;
  voiceError: string | null;
  browserSpeechSupported: boolean;
  mediaRecorderSupported: boolean;
  createNewBlockPerUtterance: boolean;
  onChangeMode: (mode: VoiceInputMode) => void;
  onToggleNewBlockPerUtterance: (val: boolean) => void;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  onClearError: () => void;
}

export const VoiceInputBar: React.FC<VoiceInputBarProps> = ({
  mode,
  isListening,
  isRecording,
  isTranscribing,
  interimTranscript,
  elapsedSec,
  voiceError,
  browserSpeechSupported,
  mediaRecorderSupported,
  createNewBlockPerUtterance,
  onChangeMode,
  onToggleNewBlockPerUtterance,
  onStart,
  onStop,
  onCancel,
  onClearError,
}) => {
  const isActive = isListening || isRecording;

  return (
    <div className="mt-3 rounded-xl border border-[#BDD5E8] bg-[#F5F9FC] p-3 shadow-sm space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
              isActive
                ? 'bg-rose-100 text-rose-700 border border-rose-200'
                : isTranscribing
                  ? 'bg-[#EDF4F9] text-[#1E5F8A] border border-[#BDD5E8]'
                  : 'bg-white text-[#2F3437] border border-[#E9E9E7]'
            }`}
          >
            {isActive ? (
              <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
            ) : isTranscribing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Mic className="w-3 h-3 text-[#1E5F8A]" />
            )}
            {isListening
              ? `音声認識中 (${elapsedSec}s)`
              : isRecording
                ? `録音中 (${elapsedSec}s)`
                : isTranscribing
                  ? 'Geminiで高精度文字起こし中…'
                  : '音声入力待機中'}
          </span>

          <div className="inline-flex rounded-md border border-[#DCEAF5] bg-white p-0.5 text-[10.5px]">
            <button
              type="button"
              disabled={!browserSpeechSupported}
              onClick={() => onChangeMode('browser')}
              title={
                browserSpeechSupported
                  ? 'ブラウザ標準のリアルタイム日本語認識（発話ごとに即ブロック確定）'
                  : 'このブラウザではWeb Speech APIが利用できません'
              }
              className={`px-2 py-0.5 rounded transition-colors disabled:opacity-40 ${
                mode === 'browser'
                  ? 'bg-[#EDF4F9] text-[#1E5F8A] font-semibold'
                  : 'text-[#5F5E5B]'
              }`}
            >
              リアルタイム認識
            </button>
            <button
              type="button"
              disabled={!mediaRecorderSupported}
              onClick={() => onChangeMode('gemini')}
              title="録音した音声を Gemini Audio で文脈・専門用語を考慮して高精度文字起こし"
              className={`px-2 py-0.5 rounded transition-colors disabled:opacity-40 ${
                mode === 'gemini'
                  ? 'bg-[#EDF4F9] text-[#1E5F8A] font-semibold'
                  : 'text-[#5F5E5B]'
              }`}
            >
              Gemini高精度録音
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1 text-[10.5px] text-[#5F5E5B] cursor-pointer">
            <input
              type="checkbox"
              checked={createNewBlockPerUtterance}
              onChange={(e) => onToggleNewBlockPerUtterance(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-[#C7C7C2] text-[#1E5F8A]"
            />
            発話ごとに新ブロック
          </label>

          {isActive ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium"
            >
              <Square className="w-3 h-3 fill-current" />
              {mode === 'gemini' ? '録音完了・文字起こし' : '停止'}
            </button>
          ) : (
            <button
              type="button"
              disabled={isTranscribing}
              onClick={onStart}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white text-[11px] font-medium"
            >
              <Mic className="w-3 h-3" />
              話し始める
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            title="音声入力パネルを閉じる"
            aria-label="音声入力を閉じる"
            className="p-1 rounded hover:bg-[#DCEAF5] text-[#5F5E5B]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {interimTranscript && (
        <div className="rounded-md bg-white border border-[#DCEAF5] px-2.5 py-1.5 text-[11.5px] text-[#154363]">
          <span className="text-[10px] font-semibold text-[#787774] mr-1.5">
            認識中:
          </span>
          {interimTranscript}
        </div>
      )}

      {!interimTranscript && isActive && (
        <p className="text-[10.5px] text-[#5F5E5B]">
          {mode === 'browser'
            ? '話し終えると自動でブロック確定され、バックグラウンドのAI整形パイプラインへ送られます。'
            : '話し終わったら「録音完了・文字起こし」を押すと、メモの文脈を踏まえて文字起こし＆自動整形します。'}
        </p>
      )}

      {voiceError && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
          <span>{voiceError}</span>
          <button
            type="button"
            onClick={onClearError}
            className="text-rose-600 hover:text-rose-900 font-semibold"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};
