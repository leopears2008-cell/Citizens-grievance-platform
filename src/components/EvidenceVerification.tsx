import React, { useState } from 'react';
import { Camera, ShieldAlert, CheckCircle2, AlertTriangle, Eye } from 'lucide-react';
import type { AIEvidenceResult } from '../types';
import { intelligenceApi } from '../services/intelligenceApi';
import { useApp } from '../context/AppContext';

export const EvidenceVerification: React.FC = () => {
  const { showToast } = useApp();
  const [grievanceId, setGrievanceId] = useState('');
  const [expectedCategory, setExpectedCategory] = useState('Roads & Potholes');
  const [primaryImage, setPrimaryImage] = useState<string>('');
  const [beforeImage, setBeforeImage] = useState<string>('');
  const [result, setResult] = useState<AIEvidenceResult | null>(null);
  const [loading, setLoading] = useState(false);

  const readFileAsDataUrl = (file: File, setter: (v: string) => void) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Only JPEG, PNG, or WebP images are supported.', 'warning');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be under 5 MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grievanceId.trim() || !primaryImage) {
      showToast('Provide a grievance tracking ID and upload a photograph.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await intelligenceApi.analyzeEvidence({
        grievanceId: grievanceId.trim(),
        imageBase64: primaryImage,
        beforeImageBase64: beforeImage || undefined,
        expectedCategory,
      });
      setResult(res);
      showToast('Evidence analysis completed — awaiting human verification.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Evidence analysis failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleHumanReview = async (status: 'verified' | 'flagged' | 'rejected') => {
    if (!result) return;
    try {
      const updated = await intelligenceApi.reviewEvidenceResult(result.id, status);
      setResult(updated);
      showToast(`Human review recorded: ${status}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save review.', 'error');
    }
  };

  return (
    <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm space-y-5">
      <div>
        <h3 className="text-sm font-bold text-[#10243A] dark:text-white flex items-center gap-2">
          <Camera className="w-4 h-4 text-[#10B981]" />
          Computer Vision Evidence Intelligence
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Validates image quality, compares original vs resolution photos, and highlights mismatches for human review.
        </p>
      </div>

      <form onSubmit={(e) => void handleAnalyze(e)} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Grievance Tracking ID *</label>
            <input
              type="text"
              value={grievanceId}
              onChange={(e) => setGrievanceId(e.target.value)}
              placeholder="e.g., GRV-2026-A1B2C3D4"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#1e3a57] bg-transparent text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Expected Category</label>
            <select
              value={expectedCategory}
              onChange={(e) => setExpectedCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#1e3a57] bg-white dark:bg-[#0d1d30] text-xs"
            >
              <option>Roads &amp; Potholes</option>
              <option>Water Supply</option>
              <option>Sanitation &amp; Drainage</option>
              <option>Street Light</option>
              <option>Electricity &amp; Power</option>
              <option>Public Health &amp; Fogging</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Primary / Resolution Photo *</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => e.target.files?.[0] && readFileAsDataUrl(e.target.files[0], setPrimaryImage)}
              className="w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Original Before Photo (optional comparison)</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => e.target.files?.[0] && readFileAsDataUrl(e.target.files[0], setBeforeImage)}
              className="w-full text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#0d625b] text-white text-xs font-bold transition-colors disabled:opacity-60"
          >
            {loading ? 'Analyzing Evidence…' : 'Run Evidence Check'}
          </button>
        </div>

        {/* Preview with optional bounding boxes */}
        <div className="relative rounded-xl border border-slate-200 dark:border-[#1e3a57] bg-[#F3F6F8] dark:bg-[#0d1d30] min-h-[240px] flex items-center justify-center overflow-hidden">
          {primaryImage ? (
            <div className="relative w-full">
              <img src={primaryImage} alt="Evidence preview" className="w-full max-h-[300px] object-contain" />
              {result?.detections?.map((det, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${det.bbox[0] * 100}%`,
                    top: `${det.bbox[1] * 100}%`,
                    width: `${det.bbox[2] * 100}%`,
                    height: `${det.bbox[3] * 100}%`,
                  }}
                  className="absolute border-2 border-[#10B981] bg-[#10B981]/10 pointer-events-none"
                >
                  <span className="text-[10px] font-bold bg-[#10B981] text-white px-1 rounded-br">
                    {det.label} {Math.round(det.confidence * 100)}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center text-xs text-slate-400 space-y-1 p-6">
              <Eye className="w-6 h-6 mx-auto opacity-50" />
              <p>Upload a JPEG, PNG, or WebP photograph to inspect quality and detections.</p>
            </div>
          )}
        </div>
      </form>

      {result && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-[#1e3a57] bg-[#F3F6F8] dark:bg-[#0d1d30] space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#10243A] dark:text-white">
              Engine: <code>{result.detectorEngine}</code>
            </span>
            <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
              Review: {result.humanReviewStatus}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div><span className="text-slate-500 block">Valid Image</span><strong>{result.imageValid ? 'Yes' : 'No'}</strong></div>
            <div><span className="text-slate-500 block">Sharpness</span><strong>{result.blurScore ?? '—'}</strong></div>
            <div><span className="text-slate-500 block">Similarity</span><strong>{result.comparisonScore !== null && result.comparisonScore !== undefined ? `${Math.round(result.comparisonScore * 100)}%` : 'N/A'}</strong></div>
            <div><span className="text-slate-500 block">Detections</span><strong>{result.detections.length}</strong></div>
          </div>
          {result.mismatchAlert && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 text-red-800 dark:text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{result.mismatchReason || 'Visual mismatch detected — manual inspection required.'}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" onClick={() => void handleHumanReview('verified')} className="px-3 py-1.5 rounded-lg bg-[#10B981] text-white font-semibold inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Mark Verified (Human)
            </button>
            <button type="button" onClick={() => void handleHumanReview('flagged')} className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-semibold">
              Flag for Site Check
            </button>
            <button type="button" onClick={() => void handleHumanReview('rejected')} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold">
              Reject Evidence
            </button>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 text-[11px] text-slate-500">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          Automated object detection cannot verify authenticity or automatically approve complaint resolution. Authorized human review is mandatory.
        </span>
      </div>
    </div>
  );
};
