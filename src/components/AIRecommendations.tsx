import React, { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, XCircle, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AIRecommendation } from '../types';
import { intelligenceApi } from '../services/intelligenceApi';
import { useApp } from '../context/AppContext';

export const AIRecommendations: React.FC = () => {
  const { showToast, isAdmin } = useApp();
  const [items, setItems] = useState<AIRecommendation[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await intelligenceApi.getRecommendations();
      setItems(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load recommendations.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const res = await intelligenceApi.generateRecommendations();
      showToast(`Generated ${res.count} recommendation(s) for human review.`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate recommendations.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      await intelligenceApi.approveRecommendation(id, decision);
      showToast(`Recommendation marked as ${decision}.`, decision === 'approved' ? 'success' : 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update recommendation.', 'error');
    }
  };

  return (
    <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#10243A] dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#10B981]" />
            AI Officer Assistant Recommendations
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Every recommendation requires explicit authorized human approval before action.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#1e3a57] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#16324f]"
          >
            <RefreshCw className={`w-3.5 h-3.5 inline mr-1 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold"
            >
              Generate from Live Queue
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="p-6 text-center rounded-xl bg-[#F3F6F8] dark:bg-[#0d1d30] text-xs text-slate-500">
          No AI recommendations recorded yet. Overdue SLA escalations and workload-balanced assignment suggestions appear here.
        </div>
      ) : (
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          {items.map((rec) => (
            <div
              key={rec.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-[#1e3a57] bg-[#F3F6F8] dark:bg-[#0d1d30] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#10243A] text-white">
                    {rec.recommendationType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[11px] font-semibold text-[#0F766E] dark:text-[#10B981]">
                    Confidence: {Math.round(rec.confidence * 100)}%
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      rec.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : rec.status === 'rejected'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {rec.status}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#10243A] dark:text-white">{rec.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{rec.rationale}</p>
              </div>
              {rec.status === 'pending' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDecision(rec.id, 'approved')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDecision(rec.id, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-red-100 text-slate-800 hover:text-red-800 text-xs font-semibold"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
        <span>AI never independently rejects complaints, reassigns officers, or marks cases resolved.</span>
      </div>
    </div>
  );
};
