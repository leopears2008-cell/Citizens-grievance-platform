import React, { useEffect, useState } from 'react';
import { Server, Shield, Cpu, Users, RefreshCw, Activity } from 'lucide-react';
import type { AIModelRun, AuditLog, SystemHealth, UserProfile, UserRole } from '../types';
import { intelligenceApi } from '../services/intelligenceApi';
import { useApp } from '../context/AppContext';

export const SuperAdminPortal: React.FC = () => {
  const { showToast } = useApp();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [modelRuns, setModelRuns] = useState<AIModelRun[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [h, u, m, a] = await Promise.all([
        intelligenceApi.getSystemHealth(),
        intelligenceApi.getUsers().catch(() => []),
        intelligenceApi.getModelMetrics().catch(() => ({ runs: [], count: 0 })),
        intelligenceApi.getAuditLogs(50).catch(() => []),
      ]);
      setHealth(h);
      setUsers(u);
      setModelRuns(m.runs);
      setAuditLogs(a);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load system status.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRoleChange = async (uid: string, role: UserRole) => {
    try {
      await intelligenceApi.updateUserRole(uid, role, true);
      showToast(`Updated role to ${role}.`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Role update failed.', 'error');
    }
  };

  return (
    <section className="space-y-6">
      <div className="bg-[#10243A] text-white rounded-2xl p-6 border border-[#1e3a57] flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#10B981]">Super Admin Governance</p>
          <h1 className="text-2xl font-extrabold">Platform Health, Roles &amp; AI Model Registry</h1>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* System Health Cards */}
      {health && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-[#10243A] dark:text-white">
              <Server className="w-4 h-4 text-[#10B981]" /> Database
            </div>
            <p>Driver: <strong>{health.database.driver}</strong></p>
            <p>Status: <strong className={health.database.status === 'connected' ? 'text-[#10B981]' : 'text-red-600'}>{health.database.status}</strong></p>
            <p className="truncate text-slate-500">Target: {health.database.pathOrHost}</p>
          </div>
          <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-[#10243A] dark:text-white">
              <Shield className="w-4 h-4 text-[#10B981]" /> Security &amp; Auth
            </div>
            <p>Firebase Admin: <strong>{health.auth.firebaseAdminConfigured ? 'Configured' : 'Missing key'}</strong></p>
            <p>Dev Auth Bypass: <strong>{health.auth.devAuthEnabled ? 'ON (non-prod)' : 'OFF'}</strong></p>
            <p>Uptime: <strong>{health.uptimeSeconds}s</strong></p>
          </div>
          <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-[#10243A] dark:text-white">
              <Cpu className="w-4 h-4 text-[#10B981]" /> AI Engines
            </div>
            <p>Gemini API: <strong>{health.ai.geminiConfigured ? 'Configured' : 'Fallback mode'}</strong></p>
            <p>FastAPI AI Service: <strong className={health.ai.fastApiReachable ? 'text-[#10B981]' : 'text-amber-600'}>{health.ai.fastApiReachable ? 'Online' : 'Offline (fallback)'}</strong></p>
            <p className="truncate text-slate-500">{health.ai.fastApiUrl}</p>
          </div>
        </div>
      )}

      {/* User Role Management */}
      <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2"><Users className="w-4 h-4 text-[#10B981]" /> User Roles ({users.length})</h2>
        {users.length === 0 ? (
          <p className="text-xs text-slate-400">No user profiles registered in SQL store yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1e3a57] text-slate-500">
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email / Phone</th>
                  <th className="py-2 pr-4">Current Role</th>
                  <th className="py-2">Change Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1e3a57]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 pr-4 font-semibold">{u.fullName}</td>
                    <td className="py-2 pr-4 text-slate-500">{u.email || u.phone || u.externalUid.slice(0, 12)}</td>
                    <td className="py-2 pr-4"><span className="px-2 py-0.5 rounded bg-[#10243A] text-white text-[10px] font-bold">{u.role}</span></td>
                    <td className="py-2">
                      <select
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u.externalUid, e.target.value as UserRole)}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-[#1e3a57] bg-transparent text-xs"
                      >
                        <option value="CITIZEN">CITIZEN</option>
                        <option value="OFFICER">OFFICER</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Model Evaluation Runs & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2"><Cpu className="w-4 h-4 text-[#0F766E]" /> AI Model Runs ({modelRuns.length})</h2>
          {modelRuns.length === 0 ? (
            <p className="text-xs text-slate-400">Run <code>python ai-service/training/train_models.py</code> to generate benchmark evaluations.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {modelRuns.map((run) => (
                <div key={run.id} className="p-3 rounded-xl bg-[#F3F6F8] dark:bg-[#0d1d30] border border-slate-200 dark:border-[#1e3a57]">
                  <p className="font-bold">{run.modelName} v{run.modelVersion} ({run.taskType})</p>
                  <p className="text-slate-500">Dataset: {run.datasetVersion} · Train {run.trainSize} / Test {run.testSize}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2"><Activity className="w-4 h-4 text-[#10B981]" /> Recent Audit Logs ({auditLogs.length})</h2>
          <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {auditLogs.length === 0 ? (
              <p className="text-slate-400">No audit entries yet.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="p-2.5 rounded-lg bg-[#F3F6F8] dark:bg-[#0d1d30] border border-slate-200 dark:border-[#1e3a57]">
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-[#0F766E] dark:text-[#10B981]">{log.action}</span>
                    <span className="text-[10px] text-slate-400">{new Date(log.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{log.details}</p>
                  <p className="text-[10px] text-slate-400">By {log.userName} ({log.userRole})</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
