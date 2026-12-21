import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import type { AIPrediction, IntelligenceOverview } from '../types';

const PALETTE = ['#10243A', '#10B981', '#0F766E', '#0ea5e9', '#f59e0b', '#ef4444', '#6366f1', '#64748b'];

interface RiskAnalyticsProps {
  overview: IntelligenceOverview;
  predictions: AIPrediction[];
  forecastCaveat?: string;
  forecastExperimental?: boolean;
}

export const RiskAnalytics: React.FC<RiskAnalyticsProps> = ({
  overview,
  predictions,
  forecastCaveat,
  forecastExperimental,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Monthly Complaint Trends */}
      <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#10243A] dark:text-white mb-1">Monthly Grievance Trends</h3>
        <p className="text-xs text-slate-500 mb-4">Submitted vs resolved records from the active database</p>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={overview.monthlyTrends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="submitted" name="Submitted" stroke="#10243A" strokeWidth={2.5} />
              <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#10B981" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Distribution */}
      <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#10243A] dark:text-white mb-1">Category Distribution</h3>
        <p className="text-xs text-slate-500 mb-4">Breakdown across civic service areas</p>
        <div className="h-64">
          {overview.categoryBreakdown.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              No grievance records yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.categoryBreakdown} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis dataKey="category" type="category" width={120} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" name="Total" fill="#0F766E" radius={[0, 4, 4, 0]} />
                <Bar dataKey="resolved" name="Resolved" fill="#10B981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* SLA Compliance by Department */}
      <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#10243A] dark:text-white mb-1">Department SLA Compliance (%)</h3>
        <p className="text-xs text-slate-500 mb-4">Calculated against target resolution dates</p>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={overview.departmentPerformance}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 9 }} interval={0} angle={-18} textAnchor="end" height={55} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="slaComplianceRate" name="SLA %" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Risk Distribution */}
      <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#10243A] dark:text-white mb-1">Risk Level Distribution</h3>
        <p className="text-xs text-slate-500 mb-4">From active hotspots or priority severity levels</p>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={overview.riskDistribution}
                dataKey="count"
                nameKey="level"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={86}
                paddingAngle={3}
              >
                {overview.riskDistribution.map((entry, idx) => (
                  <Cell key={entry.level} fill={PALETTE[idx % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Predictive Forecasting vs Baseline */}
      <div className="lg:col-span-2 bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#10243A] dark:text-white">Predicted Complaint Volume vs Baseline</h3>
            <p className="text-xs text-slate-500">
              Time-series forecast (separate from DBSCAN clustering) evaluated chronologically
            </p>
          </div>
          {forecastExperimental && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
              Experimental Forecast
            </span>
          )}
        </div>
        {forecastCaveat && (
          <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
            {forecastCaveat}
          </p>
        )}
        <div className="h-60">
          {predictions.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              Run a forecast from the Intelligence Command Centre to plot predicted volume vs baseline.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={predictions}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="forecastDate" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="predictedVolume" name="Predicted Volume" stroke="#0F766E" strokeWidth={2.5} />
                <Line type="monotone" dataKey="baselineVolume" name="7d Baseline" stroke="#94a3b8" strokeDasharray="5 5" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
