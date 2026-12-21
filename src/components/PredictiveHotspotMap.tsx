import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, RefreshCw, AlertTriangle } from 'lucide-react';
import type { CivicHotspot } from '../types';
import { intelligenceApi } from '../services/intelligenceApi';
import { useApp } from '../context/AppContext';

const RISK_COLORS: Record<string, string> = {
  Critical: '#dc2626',
  High: '#ea580c',
  Moderate: '#d97706',
  Low: '#10b981',
};

interface PredictiveHotspotMapProps {
  initialHotspots?: CivicHotspot[];
}

export const PredictiveHotspotMap: React.FC<PredictiveHotspotMapProps> = ({ initialHotspots }) => {
  const { language, showToast } = useApp();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [hotspots, setHotspots] = useState<CivicHotspot[]>(initialHotspots || []);
  const [engine, setEngine] = useState<string>('database-cache');
  const [loading, setLoading] = useState(false);

  const loadHotspots = async (refresh = false) => {
    setLoading(true);
    try {
      const res = await intelligenceApi.getHotspots(refresh);
      setHotspots(res.hotspots || []);
      setEngine(res.engine || 'dbscan');
      if (refresh) {
        showToast(
          language === 'ta'
            ? `${res.hotspots.length} ஹாட்ஸ்பாட் குழுக்கள் கணக்கிடப்பட்டன.`
            : `Computed ${res.hotspots.length} DBSCAN hotspot cluster(s) (${res.engine}).`,
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load hotspots.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialHotspots) {
      void loadHotspots(false);
    }
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [13.0827, 80.2707],
      zoom: 11,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (hotspots.length === 0) return;
    const bounds: L.LatLngExpression[] = [];

    for (const h of hotspots) {
      const color = RISK_COLORS[h.riskLevel] || '#0f766e';
      const circle = L.circle([h.centerLat, h.centerLng], {
        color,
        fillColor: color,
        fillOpacity: 0.28,
        weight: 2,
        radius: Math.max(300, h.radiusKm * 1000),
      });
      circle.bindPopup(`
        <div style="font-family:inherit;font-size:12px;min-width:190px;">
          <strong style="color:#10243A;">${h.clusterLabel}</strong><br/>
          <span><b>Risk:</b> ${h.riskLevel} (${h.riskScore}/100)</span><br/>
          <span><b>Category:</b> ${h.category}</span><br/>
          <span><b>Complaints:</b> ${h.complaintCount} (${h.criticalCount} high/critical)</span><br/>
          <p style="margin:6px 0 0;color:#475569;">${h.preventiveRecommendation}</p>
        </div>
      `);
      circle.addTo(group);
      bounds.push([h.centerLat, h.centerLng]);
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 14 });
    }
  }, [hotspots]);

  return (
    <div className="bg-white dark:bg-[#10243A] rounded-2xl border border-slate-200 dark:border-[#1e3a57] p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#10243A] dark:text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#10B981]" />
            {language === 'ta' ? 'DBSCAN புவியியல் ஹாட்ஸ்பாட் வரைபடம்' : 'DBSCAN Geospatial Hotspot Map'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Shows existing spatial complaint clusters (not future forecasts). Engine: <code className="text-[11px]">{engine}</code>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHotspots(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0d625b] text-white text-xs font-semibold transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {language === 'ta' ? 'மீண்டும் கணக்கிடு' : 'Recompute DBSCAN'}
        </button>
      </div>

      <div ref={mapContainerRef} className="w-full h-[360px] rounded-xl overflow-hidden border border-slate-200 dark:border-[#1e3a57]" />

      {hotspots.length === 0 && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            No geocoded complaint clusters yet. Submit grievances with consented GPS coordinates and click <strong>Recompute DBSCAN</strong> to identify real hotspots.
          </span>
        </div>
      )}

      {hotspots.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {hotspots.slice(0, 4).map((h) => (
            <div key={h.id} className="p-3 rounded-xl bg-[#F3F6F8] dark:bg-[#0d1d30] border border-slate-200 dark:border-[#1e3a57] text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#10243A] dark:text-white">{h.clusterLabel}</span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                  style={{ backgroundColor: RISK_COLORS[h.riskLevel] || '#0f766e' }}
                >
                  {h.riskLevel} · {h.riskScore}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{h.explanation}</p>
              <p className="text-[#0F766E] dark:text-[#10B981] font-medium">{h.preventiveRecommendation}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
