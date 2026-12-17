import React from 'react';
import {
  AlertTriangle,
  Clock,
  CornerDownRight,
  Download,
  Loader2,
  Mic,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { FailedAudioChunkInfo } from '../hooks/useAiSyncQueue';
import type { VoiceInputMode } from '../hooks/useVoiceInput';

interface VoiceInputBarProps {
  mode: VoiceInputMode;
  geminiRealtimeChunking: boolean;
  deferAiSyncDuringVoice: boolean;
  isListening: boolean;
  isRecording: boolean;
  isTranscribing: boolean;
  queuedAudioCount: number;
  audioWaitSec: number;
  transcribedChunkCount: number;
  failedAudioChunks: FailedAudioChunkInfo[];
  interimTranscript: string;
  elapsedSec: number;
  segmentElapsedSec: number;
  audioLevel: number;
  chunkPolicyLabel: string;
  voiceError: string | null;
  browserSpeechSupported: boolean;
  mediaRecorderSupported: boolean;
  createNewBlockPerUtterance: boolean;
  onChangeMode: (mode: VoiceInputMode) => void;
  onToggleGeminiRealtimeChunking: (val: boolean) => void;
  onToggleDeferAiSyncDuringVoice: (val: boolean) => void;
  onToggleNewBlockPerUtterance: (val: boolean) => void;
  onFlushSegment: () => void;
  onRetryFailedAudio: (chunkId?: string) => void;
  onDownloadFailedAudio: (chunkId: string) => void;
  onDismissFailedAudio: (chunkId: string) => void;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  onClearError: () => void;
}

export const VoiceInputBar: React.FC<VoiceInputBarProps> = ({
  mode,
  geminiRealtimeChunking,
  deferAiSyncDuringVoice,
  isListening,
  isRecording,
  isTranscribing,
  queuedAudioCount,
  audioWaitSec,
  transcribedChunkCount,
  failedAudioChunks,
  interimTranscript,
  elapsedSec,
  segmentElapsedSec,
  audioLevel,
  chunkPolicyLabel,
  voiceError,
  browserSpeechSupported,
  mediaRecorderSupported,
  createNewBlockPerUtterance,
  onChangeMode,
  onToggleGeminiRealtimeChunking,
  onToggleDeferAiSyncDuringVoice,
  onToggleNewBlockPerUtterance,
  onFlushSegment,
  onRetryFailedAudio,
  onDownloadFailedAudio,
  onDismissFailedAudio,
  onStart,
  onStop,
  onCancel,
  onClearError,
}) => {
  const isActive = isListening || isRecording;

  return (
    <div className="mt-3 rounded-xl border border-[#BDD5E8] bg-[#F5F9FC] p-3 shadow-sm space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
                ? geminiRealtimeChunking
                  ? `リアルタイム録音中 (${elapsedSec}s / 区間 ${segmentElapsedSec}s)`
                  : `一括録音中 (${elapsedSec}s)`
                : isTranscribing
                  ? 'Geminiで高精度文字起こし中…'
                  : '音声入力待機中'}
          </span>

          {isRecording && (
            <div
              title="マイク音量レベル"
              className="w-14 h-2 rounded-full bg-white border border-[#DCEAF5] overflow-hidden"
            >
              <div
                className="h-full bg-[#1E5F8A] transition-all duration-150"
                style={{ width: `${Math.max(6, Math.round(audioLevel * 100))}%` }}
              />
            </div>
          )}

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

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1 text-[10.5px] text-[#5F5E5B] cursor-pointer">
            <input
              type="checkbox"
              checked={createNewBlockPerUtterance}
              onChange={(e) => onToggleNewBlockPerUtterance(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-[#C7C7C2] text-[#1E5F8A]"
            />
            発話ごとに新ブロック
          </label>

          {mode === 'gemini' && (
            <label className="inline-flex items-center gap-1 text-[10.5px] text-[#5F5E5B] cursor-pointer">
              <input
                type="checkbox"
                checked={geminiRealtimeChunking}
                onChange={(e) =>
                  onToggleGeminiRealtimeChunking(e.target.checked)
                }
                className="w-3.5 h-3.5 rounded border-[#C7C7C2] text-[#1E5F8A]"
              />
              ブロック毎に逐次反映
            </label>
          )}

          <label
            title="オンにすると録音・文字起こし完了まで素の文章のまま保持し、終了後に全体分析→構造化を自動実行します"
            className="inline-flex items-center gap-1 text-[10.5px] text-[#5F5E5B] cursor-pointer"
          >
            <input
              type="checkbox"
              checked={deferAiSyncDuringVoice}
              onChange={(e) => onToggleDeferAiSyncDuringVoice(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-[#C7C7C2] text-[#1E5F8A]"
            />
            録音中は素の文章で保持
          </label>

          {isRecording && geminiRealtimeChunking && (
            <button
              type="button"
              onClick={onFlushSegment}
              title="今話した区間をすぐに確定して文字起こしキューへ送る"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#BDD5E8] bg-white hover:bg-[#EDF4F9] text-[#1E5F8A] text-[11px] font-medium"
            >
              <CornerDownRight className="w-3 h-3" />
              今すぐ区切って反映
            </button>
          )}

          {isActive ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium"
            >
              <Square className="w-3 h-3 fill-current" />
              {mode === 'gemini' ? '録音停止・確定' : '停止'}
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

      {/* Queue / Rate-Limit Protection Status for Gemini Audio */}
      {(deferAiSyncDuringVoice &&
        (isActive || isTranscribing || queuedAudioCount > 0)) ||
      (mode === 'gemini' &&
        (isTranscribing ||
          queuedAudioCount > 0 ||
          audioWaitSec > 0 ||
          transcribedChunkCount > 0)) ? (
        <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
          {deferAiSyncDuringVoice &&
            (isActive || isTranscribing || queuedAudioCount > 0) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800">
                素の文章として記録中（終了後に分析→構造化）
              </span>
            )}
          {mode === 'gemini' && isTranscribing && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#DCEAF5] text-[#1E5F8A]">
              <Loader2 className="w-3 h-3 animate-spin" />
              文字起こし実行中
            </span>
          )}
          {mode === 'gemini' && queuedAudioCount > 0 && (
            <span className="px-2 py-0.5 rounded bg-white border border-[#E9E9E7] text-[#5F5E5B]">
              待機チャンク: {queuedAudioCount}件
            </span>
          )}
          {mode === 'gemini' && audioWaitSec > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
              <Clock className="w-3 h-3" />
              API上限保護のため {audioWaitSec}s 待機中
            </span>
          )}
          {mode === 'gemini' && transcribedChunkCount > 0 && (
            <span className="text-[#5F5E5B]">
              反映済み区間: {transcribedChunkCount}件
            </span>
          )}
        </div>
      ) : null}

      {interimTranscript && (
        <div className="rounded-md bg-white border border-[#DCEAF5] px-2.5 py-1.5 text-[11.5px] text-[#154363]">
          <span className="text-[10px] font-semibold text-[#787774] mr-1.5">
            認識中:
          </span>
          {interimTranscript}
        </div>
      )}

      {!interimTranscript && (isActive || mode === 'gemini') && (
        <p className="text-[10.5px] text-[#5F5E5B]">
          {mode === 'browser'
            ? 'カーソル未指定時は素の文章として記録し、録音後の分析を経て自動で構造化します（カーソル位置を指定するとその形式に合わせて挿入）。'
            : geminiRealtimeChunking
              ? `カーソル未指定時は素の文章で順次記録し、終了後の分析を経て構造化します（${chunkPolicyLabel}・無音区間は自動スキップ）。`
              : '一括録音モード：話し終わったら「録音停止・確定」を押すと文字起こし後、分析を経て構造化します。'}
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

      {failedAudioChunks.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 space-y-2 text-[11px] text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              未反映の音声チャンクが {failedAudioChunks.length}件 保持されています（破棄されていません）
            </span>
            <button
              type="button"
              onClick={() => onRetryFailedAudio()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-700 hover:bg-amber-800 text-white text-[10.5px] font-medium"
            >
              <RefreshCw className="w-3 h-3" />
              すべて再試行
            </button>
          </div>
          <div className="space-y-1.5 max-h-32 overflow-y-auto">
            {failedAudioChunks.map((chunk) => {
              const kb = Math.max(1, Math.round(chunk.sizeBytes / 1024));
              const timeStr = chunk.recordedAt.slice(11, 19);
              return (
                <div
                  key={chunk.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white px-2 py-1 text-[10.5px]"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-[#2F3437] mr-2">
                      {timeStr} ({kb}KB)
                    </span>
                    <span className="text-amber-800 truncate inline-block max-w-full align-bottom">
                      {chunk.error}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRetryFailedAudio(chunk.id)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] font-medium"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      再試行
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadFailedAudio(chunk.id)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[#E9E9E7] hover:bg-[#F7F7F5] text-[#5F5E5B]"
                    >
                      <Download className="w-2.5 h-2.5" />
                      音声保存
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismissFailedAudio(chunk.id)}
                      title="この保持チャンクを破棄"
                      className="p-0.5 rounded hover:bg-rose-50 text-[#9B9A97] hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
