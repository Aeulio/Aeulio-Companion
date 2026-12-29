import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  MessageSquareText,
  OctagonAlert,
  RotateCcw,
  Send,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  AdviceCategory,
  AutoTuneEvent,
  MainTabId,
  MechanicAdvice,
  PartialTuningPatch,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import {
  FeedbackRecommendation,
  analyzeUserFeedback,
} from '../utils/feedbackAdvisor';
import { useI18n } from '../i18n/I18nContext';

interface MechanicPanelProps {
  setup: VehicleSetup;
  tune: TuningState;
  adviceList: MechanicAdvice[];
  onApplyPatch: (patch: PartialTuningPatch, label: string) => void;
  onApplyAll: () => void;
  onJumpToTab?: (tab: MainTabId) => void;
  autoTuneLogs?: AutoTuneEvent[];
  autoTuneEnabled?: boolean;
  onUndoAutoTune?: (eventId: string) => void;
  onClearAutoTuneLogs?: () => void;
}

const CATEGORY_LABEL: Record<AdviceCategory, string> = {
  suspension: 'Suspensi & Ban',
  alignment: 'Alignment & Rem',
  engine: 'Mesin & RLS',
  transmission: 'Transmisi',
};

export function MechanicPanel({
  setup,
  tune,
  adviceList,
  onApplyPatch,
  onApplyAll,
  onJumpToTab,
  autoTuneLogs = [],
  autoTuneEnabled = true,
  onUndoAutoTune,
  onClearAutoTuneLogs,
}: MechanicPanelProps) {
  const { lang, t } = useI18n();
  const [filter, setFilter] = useState<'all' | 'issues'>('all');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [feedbackResult, setFeedbackResult] =
    useState<FeedbackRecommendation | null>(null);
  const [feedbackAppliedId, setFeedbackAppliedId] = useState<string | null>(
    null
  );

  const criticalCount = adviceList.filter((a) => a.severity === 'critical').length;
  const warningCount = adviceList.filter((a) => a.severity === 'warning').length;
  const fixableCount = adviceList.filter((a) => a.patch !== undefined).length;
  const allOptimal = criticalCount === 0 && warningCount === 0;

  const visible =
    filter === 'issues'
      ? adviceList.filter((a) => a.severity !== 'optimal')
      : adviceList;

  const submitFeedbackText = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const rec = analyzeUserFeedback(trimmed, setup, tune, lang);
    setFeedbackResult(rec);
    setFeedbackAppliedId(null);
    setFeedbackInput('');
  };

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitFeedbackText(feedbackInput);
  };

  return (
    <aside
      aria-label={t.mechanic.panelAria}
      className="cockpit-card flex flex-col lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 border-b border-zinc-800/90 bg-[#141418]/65 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-orange-400 shrink-0" />
              <h2 className="font-display font-bold text-base text-zinc-100">
                {t.mechanic.title}
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {allOptimal
                ? t.mechanic.allOptimalSub
                : t.mechanic.issuesSub(criticalCount, warningCount)}
            </p>
          </div>
          {allOptimal ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t.mechanic.optimalBadge}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 whitespace-nowrap shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
              {t.mechanic.checkBadge}
            </span>
          )}
        </div>

        {/* Live Feedback / Curhat Input */}
        <form onSubmit={handleFeedbackSubmit} className="space-y-2">
          <label
            htmlFor="mechanic-feedback-input"
            className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300"
          >
            <MessageSquareText className="w-3.5 h-3.5 text-orange-400" />
            {t.mechanic.feedbackLabel}
          </label>
          <div className="flex gap-1.5">
            <input
              id="mechanic-feedback-input"
              type="text"
              value={feedbackInput}
              onChange={(e) => setFeedbackInput(e.target.value)}
              placeholder={t.mechanic.feedbackPlaceholder}
              className="flex-1 min-w-0 h-9 px-3 rounded bg-[#121215] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500 outline-none"
            />
            <button
              type="submit"
              aria-label={t.mechanic.sendAria}
              className="h-9 px-3 rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
          {!feedbackResult && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {(t.mechanic.quickPrompts[setup.goal] ?? []).slice(0, 2).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitFeedbackText(prompt)}
                  className="text-left text-[11px] px-2 py-1 rounded bg-[#18181b] border border-zinc-700 text-zinc-300 hover:border-orange-500/70 hover:text-orange-200 transition-colors cursor-pointer truncate max-w-full"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1 bg-[#121215] p-1 rounded border border-zinc-700">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                filter === 'all'
                  ? 'bg-zinc-700 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.mechanic.allTab(adviceList.length)}
            </button>
            <button
              type="button"
              onClick={() => setFilter('issues')}
              className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                filter === 'issues'
                  ? 'bg-zinc-700 text-zinc-100 font-medium'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.mechanic.issuesTab(criticalCount + warningCount)}
            </button>
          </div>

          {fixableCount > 1 && (
            <button
              type="button"
              onClick={onApplyAll}
              className="px-2.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.mechanic.applyAll(fixableCount)}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable findings & live feedback reply list */}
      <div className="p-4 space-y-3 overflow-y-auto flex-1">
        {/* Live Auto-Tune Logs (dari UDP Telemetry) */}
        {autoTuneLogs.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                <Zap className="w-3.5 h-3.5" />
                {t.mechanic.autoTuneTitle(autoTuneLogs.length)}
              </span>
              {onClearAutoTuneLogs && (
                <button
                  type="button"
                  onClick={onClearAutoTuneLogs}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  {t.mechanic.clearLog}
                </button>
              )}
            </div>
            {autoTuneLogs.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                className={`bg-[#121215] border rounded-md p-3 space-y-2 ${
                  ev.undone ? 'border-zinc-700 opacity-70' : 'border-emerald-500/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100 leading-snug">
                    {ev.title}
                  </span>
                  {ev.undone ? (
                    <span className="text-[11px] font-mono text-zinc-400 shrink-0">{t.mechanic.undoneLabel}</span>
                  ) : (
                    <span className="text-[11px] font-mono text-emerald-400 shrink-0">{t.mechanic.autoLabel}</span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">{ev.message}</p>
                <div className="space-y-1 pt-1.5 border-t border-zinc-800 font-mono tabular-nums text-[11px]">
                  {ev.changes.map((c) => (
                    <div key={c.label} className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 font-sans truncate">{c.label}</span>
                      <span className="whitespace-nowrap shrink-0 flex items-center gap-1">
                        <span className="text-zinc-400">{c.fromText}</span>
                        <ArrowRight className="w-3 h-3 text-zinc-500" />
                        <span className={ev.undone ? 'text-zinc-400 line-through' : 'text-emerald-400 font-semibold'}>
                          {c.toText}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
                {!ev.undone && onUndoAutoTune && (
                  <button
                    type="button"
                    onClick={() => onUndoAutoTune(ev.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded text-[11px] font-medium border border-zinc-700 text-zinc-300 hover:border-amber-500/70 hover:text-amber-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {t.mechanic.undoPrevious}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {autoTuneEnabled && autoTuneLogs.length === 0 && setup.dataSource === 'udp' && (
          <div className="bg-[#121215] border border-zinc-700/80 rounded-md px-3 py-2 text-[11px] text-zinc-400 flex items-center gap-2">
            <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{t.mechanic.autoTuneActive}</span>
          </div>
        )}

        {/* Interactive Feedback Reply Card */}
        {feedbackResult && (
          <div className="bg-[#121215] border border-orange-500/60 rounded-md p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-orange-400 block">
                  {t.mechanic.replyHeader}
                  {feedbackResult.matchedTopics.length > 0 &&
                    ` · ${feedbackResult.matchedTopics.join(' + ')}`}
                </span>
                <p className="text-[11px] text-zinc-400 italic mt-0.5 truncate">
                  &ldquo;{feedbackResult.query}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackResult(null)}
                aria-label={t.mechanic.closeReplyAria}
                className="text-zinc-400 hover:text-zinc-100 p-0.5 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-xs text-zinc-200 leading-relaxed">
              {feedbackResult.reply}
            </p>

            {feedbackResult.changes.length > 0 && (
              <div className="pt-2 border-t border-zinc-800 space-y-1.5 font-mono tabular-nums text-[11px]">
                {feedbackResult.changes.map((c) => (
                  <div
                    key={c.label}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="text-zinc-400 font-sans truncate">{c.label}</span>
                    <span className="whitespace-nowrap shrink-0 flex items-center gap-1">
                      <span className="text-zinc-400">{c.fromText}</span>
                      <ArrowRight className="w-3 h-3 text-zinc-500" />
                      <span className="text-emerald-400 font-semibold">{c.toText}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {feedbackResult.patch && (
              <div className="flex items-center gap-2 pt-1">
                {feedbackAppliedId === feedbackResult.id ? (
                  <span className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded text-xs font-semibold bg-emerald-500/15 border border-emerald-500/50 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.mechanic.recommendationApplied}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyPatch(
                        feedbackResult.patch!,
                        feedbackResult.matchedTopics.join(' + ') || t.mechanic.replyHeader
                      );
                      setFeedbackAppliedId(feedbackResult.id);
                    }}
                    className="flex-1 py-2 px-3 rounded text-xs font-semibold bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors cursor-pointer"
                  >
                    {t.mechanic.applyRecommendation}
                  </button>
                )}

                {feedbackResult.suggestedTab && onJumpToTab && (
                  <button
                    type="button"
                    onClick={() => onJumpToTab(feedbackResult.suggestedTab!)}
                    className="py-2 px-2.5 rounded text-xs font-medium border border-zinc-600 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {t.mechanic.jumpTab}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {visible.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-400">
            {t.mechanic.emptyIssues}
          </div>
        ) : (
          visible.map((item) => {
            const isCrit = item.severity === 'critical';
            const isWarn = item.severity === 'warning';
            const iconColor = isCrit
              ? 'text-red-400'
              : isWarn
                ? 'text-amber-400'
                : 'text-emerald-400';
            const sevLabel = isCrit
              ? t.mechanic.critical
              : isWarn
                ? t.mechanic.warning
                : t.mechanic.optimalBadge;

            return (
              <div
                key={item.id}
                className="cockpit-well p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {isCrit ? (
                      <OctagonAlert className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                    ) : isWarn ? (
                      <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                    ) : (
                      <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-zinc-100 leading-snug">
                        {item.title}
                      </h3>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        <span className={iconColor}>{sevLabel}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{t.categories[item.category] ?? CATEGORY_LABEL[item.category]}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-zinc-300 leading-relaxed">
                  {item.message}
                </p>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800 text-[11px] font-mono tabular-nums">
                  <div>
                    <span className="text-zinc-400 block">{t.mechanic.current}</span>
                    <span className="text-zinc-200 font-medium">{item.currentText}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">{t.mechanic.target}</span>
                    <span className="text-emerald-400 font-medium">{item.targetText}</span>
                  </div>
                </div>

                {item.patch && (
                  <button
                    type="button"
                    onClick={() => onApplyPatch(item.patch!, item.title)}
                    className="w-full py-2 px-3 rounded text-xs font-semibold bg-orange-500/15 border border-orange-500/70 text-orange-300 hover:bg-orange-500 hover:text-[#18181b] transition-colors cursor-pointer"
                  >
                    {t.mechanic.applyOne}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
