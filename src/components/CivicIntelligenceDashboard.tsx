import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CopyCheck,
  Database,
  FileWarning,
  MapPin,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { AIPrediction, DuplicateCandidateRecord, IntelligenceOverview } from '../types';
import { intelligenceApi } from '../services/intelligenceApi';
import { useApp } from '../context/AppContext';
import { PredictiveHotspotMap } from './PredictiveHotspotMap';
import { RiskAnalytics } from './RiskAnalytics';
import { AIRecommendations } from './AIRecommendations';
import { EvidenceVerification } from './EvidenceVerification';

export const CivicIntelligenceDashboard: React.FC = () => {
  const { language, showToast } = useApp();
  const [overview, setOverview] = useState<IntelligenceOverview | null>(null);
  const [predictions, setPredictions] = useState<AIPrediction[]>([]);
  const [forecastCaveat, setForecastCaveat] = useState<string>('');
  const [forecastExperimental, setForecastExperimental] = useState(true);
  const [duplicates, setDuplicates] = useState<DuplicateCandidateRecord[]>([]);
  const [subTab, setSubTab] = useState<'overview' | 'hotspots' | 'recommendations' | 'evidence' | 'duplicates'>('overview');
  const [loading, setLoading] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, dups] = await Promise.all([
        intelligenceApi.getOverview(),
        intelligenceApi.getDuplicateCandidates(),
      ]);
      setOverview(ov);
      setDuplicates(dups);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load intelligence overview.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleRunForecast = async () => {
    setLoading(true);
    try {
      const res = await intelligenceApi.predictVolume(7, 'city', 'All');
      setPredictions(res.predictions);
      setForecastCaveat(res.caveat);
      setForecastExperimental(res.isExperimental);
      showToast(`Forecast generated using ${res.modelName}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Forecast failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleReviewDuplicate = async (id: string, status: 'confirmed_duplicate' | 'dismissed') => {
    try {
      await intelligenceApi.reviewDuplicate(id, status);
      showToast('Duplicate review recorded. Original complaints preserved.', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review failed.', 'error');
    }
  };

  const kpis = overview
    ? [
        { label: 'Total Grievances', value: overview.totals.total, icon: Activity, color: 'text-[#10243A] dark:text-white' },
        { label: 'New Today', value: overview.totals.newToday, icon: Sparkles, color: 'text-[#0F766E]' },
        { label: 'Pending', value: overview.totals.pending, icon: Clock, color: 'text-amber-600' },
        { label: 'Resolved', value: overview.totals.resolved, icon: CheckCircle2, color: 'text-[#10B981]' },
        { label: 'Overdue SLA', value: overview.totals.overdue, icon: AlertTriangle, color: 'text-red-600' },
        { label: 'SLA Compliance', value: `${overview.totals.slaComplianceRate}%`, icon: TrendingUp, color: 'text-[#0F766E]' },
        { label: 'Active Hotspots', value: overview.totals.hotspotsActive, icon: MapPin, color: 'text-orange-600' },
        { label: 'Duplicate Flags', value: overview.totals.duplicateCandidatesPending, icon: CopyCheck, color: 'text-indigo-600' },
        { label: 'Pending AI Recs', value: overview.totals.pendingRecommendations, icon: Sparkles, color: 'text-[#10B981]' },
        { label: 'Evidence Alerts', value: overview.totals.evidenceAlerts, icon: FileWarning, color: 'text-rose-600' },
      ]
    : [];

  return (
    <section className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#10243A] text-white rounded-2xl p-6 border border-[#1e3a57] shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#10B981] mb-1">
            {language === 'ta' ? 'தீர்வு AI 2.0 நுண்ணறிவு மையம்' : 'THEERVU AI 2.0 · Command Centre'}
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {language === 'ta' ? 'குடிமை நுண்ணறிவு கட்டுப்பாட்டு மையம்' : 'Civic Intelligence Command Centre'}
          </h1>
          {overview && (
            <p className="text-xs text-slate-300 mt-1 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[#10B981]" />
              Live database source: <code className="text-[#10B981]">{overview.dataSource}</code>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleRunForecast()}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0d625b] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <TrendingUp className="w-4 h-4" />
            Run 7-Day Forecast
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      {overview ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-4 shadow-sm"
              >
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>{kpi.label}</span>
                  <Icon className={`w-4 h-4 ${kpi.color}`} />
                </div>
                <p className={`text-2xl font-extrabold mt-2 font-mono ${kpi.color}`}>{kpi.value}</p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200 dark:bg-[#10243A] animate-pulse" />
          ))}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-[#1e3a57] pb-2">
        {(
          [
            ['overview', 'Analytics & Forecast'],
            ['hotspots', 'Hotspot Map (DBSCAN)'],
            ['recommendations', 'AI Recommendations'],
            ['evidence', 'Evidence Verification'],
            ['duplicates', `Duplicate Review (${duplicates.filter((d) => d.reviewStatus === 'pending').length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              subTab === id
                ? 'bg-[#10243A] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#16324f]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'overview' && overview && (
        <RiskAnalytics
          overview={overview}
          predictions={predictions}
          forecastCaveat={forecastCaveat}
          forecastExperimental={forecastExperimental}
        />
      )}

      {subTab === 'hotspots' && <PredictiveHotspotMap />}

      {subTab === 'recommendations' && <AIRecommendations />}

      {subTab === 'evidence' && <EvidenceVerification />}

      {subTab === 'duplicates' && (
        <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#10243A] dark:text-white">Duplicate Grievance Candidate Review</h3>
            <p className="text-xs text-slate-500">
              Original citizen complaints are always preserved and never automatically deleted.
            </p>
          </div>
          {duplicates.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No duplicate candidates flagged yet.</p>
          ) : (
            <div className="space-y-3">
              {duplicates.map((d) => (
                <div key={d.id} className="p-4 rounded-xl bg-[#F3F6F8] dark:bg-[#0d1d30] border border-slate-200 dark:border-[#1e3a57] flex flex-col sm:flex-row justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <p className="font-bold font-mono text-[#10243A] dark:text-white">
                      {d.sourceTrackId || d.sourceGrievanceId.slice(0, 8)} ↔ {d.matchedTrackId || d.matchedGrievanceId.slice(0, 8)}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{d.explanation}</p>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                      <span>Score: <strong>{Math.round(d.combinedScore * 100)}%</strong></span>
                      <span>Text: {Math.round(d.textSimilarity * 100)}%</span>
                      {d.geoDistanceKm !== null && d.geoDistanceKm !== undefined && (
                        <span>Distance: {d.geoDistanceKm} km</span>
                      )}
                      <span>Status: <strong>{d.reviewStatus}</strong></span>
                    </div>
                  </div>
                  {d.reviewStatus === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleReviewDuplicate(d.id, 'confirmed_duplicate')}
                        className="px-3 py-1.5 rounded-lg bg-[#0F766E] text-white font-semibold"
                      >
                        Confirm Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewDuplicate(d.id, 'dismissed')}
                        className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 font-semibold"
                      >
                        Not Duplicate
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
