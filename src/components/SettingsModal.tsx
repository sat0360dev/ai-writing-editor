import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Gauge,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { testConnectionApi } from '../services/aiClient';
import { getRecommendedMaxRpm } from '../services/rpmLimiter';
import type { EditorSettings, RateLimitPreset } from '../types/editor';

interface SettingsModalProps {
  settings: EditorSettings;
  onUpdateSettings: (patch: Partial<EditorSettings>) => void;
  onClose: () => void;
}

const SYNC_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite（高RPM・最速・無料枠おすすめ）',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite（高RPM・軽量）',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen（バランス型）',
  },
  {
    id: 'same',
    label: 'メインモデルと同じ（同じRPM枠を共有）',
  },
];

const ANALYSIS_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen（推奨・バランス）',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon（高精度推論・高速）',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon（最高峰推論・研究/検索統合）',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite（高RPM・高速）',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite（軽量）',
  },
];

const RATE_PRESETS: Array<{ value: RateLimitPreset; label: string; hint: string }> = [
  {
    value: 'free-safe',
    label: '安全セーフ（文脈境界バッチ最大24件・推奨）',
    hint: '約4.5秒ごとに最大24ブロックをまとめて送信（Neon/Carbon=5 RPM・Hydrogen=10 RPM・Flash-Lite=15 RPM）。手動の相談や推論はバースト可＋最大3〜4分タイムアウトで保護します。',
  },
  {
    value: 'balanced',
    label: 'バランス（2秒まとめ・中〜高RPM）',
    hint: '約2.2秒ごとに最大24ブロックをまとめて送信（Neon/Carbon=10 RPM・Hydrogen=15 RPM・Flash-Lite=25 RPM）。推論や相談もスムーズに連続実行できます。',
  },
  {
    value: 'realtime',
    label: '最速リアルタイム（有料・高TPM枠向け）',
    hint: 'ほぼ待機なしで送信します（45 RPM・等間隔待機なし）。TPMに余裕がある環境での高速編集・高度な推論向けです。',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const isGeminiConfigured =
    !settings.forceDemoMode && Boolean(settings.apiKey.trim());

  const effectiveSyncModel =
    settings.syncModel === 'same' ? settings.model : settings.syncModel;
  const autoSyncRpm = getRecommendedMaxRpm(
    effectiveSyncModel,
    settings.rateLimitPreset
  );
  const autoAnalysisRpm = getRecommendedMaxRpm(
    settings.model,
    settings.rateLimitPreset
  );

  const selectedPresetMeta =
    RATE_PRESETS.find((p) => p.value === settings.rateLimitPreset) ??
    RATE_PRESETS[0];

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testConnectionApi(settings);
      setTestResult({ ok: true, message: res.message });
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error ? err.message : '接続テストに失敗しました。',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div
      data-ignore-global-undo="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-xl max-h-[90vh] bg-white rounded-xl border border-[#E9E9E7] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E9E9E7] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#1E5F8A]" />
            <h2 className="text-sm font-bold text-[#2F3437]">
              AIエンジン & 無料枠RPM最適化設定
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#787774] hover:bg-[#F7F7F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          {/* Status banner */}
          <div
            className={`rounded-lg border p-3 flex items-start gap-2.5 ${
              isGeminiConfigured
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-[#F7F7F5] border-[#E9E9E7] text-[#37352F]'
            }`}
          >
            <ShieldCheck
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                isGeminiConfigured ? 'text-emerald-600' : 'text-[#787774]'
              }`}
            />
            <div className="leading-relaxed">
              {isGeminiConfigured ? (
                <>
                  <div className="font-semibold">
                    Gemini API モードが有効です
                  </div>
                  <div className="text-[11px] opacity-85">
                    ブラウザから Gemini API へ直接接続して同期します（サーバー不要・静的モード）。
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold">
                    デモAIモード（オフライン・キー不要）で動作中
                  </div>
                  <div className="text-[11px] opacity-85">
                    Gemini APIキーを入力すると、より高度な文脈理解と Google検索を用いた実在事例のリサーチが有効になります。
                  </div>
                </>
              )}
            </div>
          </div>

          {/* API Key */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 font-semibold text-[#2F3437]">
              <KeyRound className="w-3.5 h-3.5 text-[#787774]" />
              Gemini API キー（ブラウザの localStorage にのみ保存・Gemini API へ直接送信）
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={settings.apiKey}
                onChange={(e) => {
                  setTestResult(null);
                  onUpdateSettings({ apiKey: e.target.value });
                }}
                placeholder="AIza...（未入力ならオフラインのデモAIモードで動作）"
                className="flex-1 min-w-0 rounded-md border border-[#E9E9E7] px-3 py-2 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
              />
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTesting}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E9E9E7] bg-[#F7F7F5] hover:bg-[#EFEFED] disabled:opacity-50 text-xs font-medium text-[#2F3437] shrink-0 transition-colors"
              >
                {isTesting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E5F8A]" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-[#1E5F8A]" />
                )}
                接続テスト
              </button>
            </div>
            <p className="text-[10px] text-[#787774]">
              ※キーはお使いのブラウザ内にのみ保存され外部サーバーには送信されません（共有PCでは利用後に削除してください）。
            </p>

            {testResult && (
              <div
                className={`rounded-md border px-2.5 py-2 flex items-start gap-1.5 text-[11px] ${
                  testResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="leading-relaxed">{testResult.message}</span>
              </div>
            )}
          </div>

          {/* Free-tier RPM optimization section */}
          <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 font-semibold text-[#154363]">
              <Gauge className="w-4 h-4 text-[#1E5F8A]" />
              無料枠・RPM最適化設定
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-[#2F3437]">
                リクエスト制御プリセット
              </label>
              <select
                value={settings.rateLimitPreset}
                onChange={(e) =>
                  onUpdateSettings({
                    rateLimitPreset: e.target.value as RateLimitPreset,
                  })
                }
                className="w-full rounded-md border border-[#E9E9E7] bg-white px-3 py-2 text-xs text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
              >
                {RATE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                {selectedPresetMeta.hint}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-semibold text-[#2F3437]">
                  ブロック自動整形モデル
                </label>
                <select
                  value={settings.syncModel}
                  onChange={(e) =>
                    onUpdateSettings({ syncModel: e.target.value })
                  }
                  className="w-full rounded-md border border-[#E9E9E7] bg-white px-2.5 py-2 text-xs text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
                >
                  {SYNC_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-[#787774]">
                  軽量モデルに分けると Neon のRPM枠を消費しません
                </div>
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-[#2F3437]">
                  メインモデル（構成分析・目次・清書）
                </label>
                <select
                  value={settings.model}
                  onChange={(e) => {
                    setTestResult(null);
                    onUpdateSettings({ model: e.target.value });
                  }}
                  className="w-full rounded-md border border-[#E9E9E7] bg-white px-2.5 py-2 text-xs text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
                >
                  {ANALYSIS_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-[#787774]">
                  現在の自動上限: 整形 {autoSyncRpm} RPM / 分析 {autoAnalysisRpm} RPM
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-semibold text-[#2F3437]">
                1分あたりの最大リクエスト数 (RPM) 上書き（任意）
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={settings.customMaxRpm ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) {
                    onUpdateSettings({ customMaxRpm: null });
                    return;
                  }
                  const val = Math.max(1, Math.min(120, Number(raw) || 1));
                  onUpdateSettings({ customMaxRpm: val });
                }}
                placeholder={`自動設定を使用（整形: ${autoSyncRpm} RPM / 分析: ${autoAnalysisRpm} RPM）`}
                className="w-full rounded-md border border-[#E9E9E7] bg-white px-3 py-1.5 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-[#2F3437]">
                  自動同期を有効化
                </div>
                <div className="text-[11px] text-[#787774]">
                  書き終えたブロックをまとめて自動AI整形します
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSyncEnabled}
                onChange={(e) =>
                  onUpdateSettings({ autoSyncEnabled: e.target.checked })
                }
                className="w-4 h-4 rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-[#2F3437]">
                  記述が増えたら全体の整形・構造化を自動実行
                </div>
                <div className="text-[11px] text-[#787774]">
                  4ブロック以上同期された後、アイドル時に全体を見直して整理します（1クリックで復元可）
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoRestructureEnabled}
                onChange={(e) =>
                  onUpdateSettings({ autoRestructureEnabled: e.target.checked })
                }
                className="w-4 h-4 rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-[#2F3437]">
                  自動同期時はWeb検索を節約し、ボタン押下時のみ検索する
                </div>
                <div className="text-[11px] text-[#787774]">
                  ONでRPM消費を抑え、通常分析と同時に具体例案を生成します（推奨）
                </div>
              </div>
              <input
                type="checkbox"
                checked={!settings.autoResearchWebOnSync}
                onChange={(e) =>
                  onUpdateSettings({ autoResearchWebOnSync: !e.target.checked })
                }
                className="w-4 h-4 rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-[#2F3437]">
                  Google検索で具体例を調査 (Grounding)
                </div>
                <div className="text-[11px] text-[#787774]">
                  「調査」実行時、Web上の実在事例や出典リンクを取得します
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.useGoogleSearch}
                onChange={(e) =>
                  onUpdateSettings({ useGoogleSearch: e.target.checked })
                }
                className="w-4 h-4 rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-medium text-[#2F3437]">
                  デモAIモードを強制使用
                </div>
                <div className="text-[11px] text-[#787774]">
                  APIキーがあっても外部通信を行わずローカルのデモAIで動作します
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.forceDemoMode}
                onChange={(e) =>
                  onUpdateSettings({ forceDemoMode: e.target.checked })
                }
                className="w-4 h-4 rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
              />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#E9E9E7] bg-[#FBFBFA] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] text-white text-xs font-medium"
          >
            完了
          </button>
        </div>
      </div>
    </div>
  );
};
