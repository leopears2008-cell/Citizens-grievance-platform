import React, { lazy, Suspense, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { LegalPage } from './components/LegalPage';
import { InteractiveMap } from './components/InteractiveMap';
import { TheervuLogo } from './components/TheervuLogo';
import { CheckCircle2, AlertCircle, X, BookOpen, ShieldCheck } from 'lucide-react';

const VoiceInputModal = lazy(() => import('./components/VoiceInputModal').then((m) => ({ default: m.VoiceInputModal })));
const GrievanceForm = lazy(() => import('./components/GrievanceForm').then((m) => ({ default: m.GrievanceForm })));
const CitizenVerification = lazy(() => import('./components/CitizenVerification').then((m) => ({ default: m.CitizenVerification })));
const CitizenTracker = lazy(() => import('./components/CitizenTracker').then((m) => ({ default: m.CitizenTracker })));
const CitizenHistory = lazy(() => import('./components/CitizenHistory').then((m) => ({ default: m.CitizenHistory })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminLogin = lazy(() => import('./components/AdminLogin').then((m) => ({ default: m.AdminLogin })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const MLADirectory = lazy(() => import('./components/MLADirectory').then((m) => ({ default: m.MLADirectory })));
const OfficerPortal = lazy(() => import('./components/OfficerPortal').then((m) => ({ default: m.OfficerPortal })));
const CivicKnowledgeAssistant = lazy(() => import('./components/CivicKnowledgeAssistant').then((m) => ({ default: m.CivicKnowledgeAssistant })));
const CivicIntelligenceDashboard = lazy(() => import('./components/CivicIntelligenceDashboard').then((m) => ({ default: m.CivicIntelligenceDashboard })));
const SuperAdminPortal = lazy(() => import('./components/SuperAdminPortal').then((m) => ({ default: m.SuperAdminPortal })));

const MainLayout: React.FC = () => {
  const {
    language,
    activeTab,
    setActiveTab,
    toasts,
    removeToast,
    isAdmin,
    isOfficer,
    isSuperAdmin,
    authLoading,
    isCitizenVerified,
  } = useApp();

  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [initialVoiceTranscript, setInitialVoiceTranscript] = useState('');
  const [initialVoiceLang, setInitialVoiceLang] = useState('Tamil');

  const handleVoiceTranscriptConfirmed = (transcript: string, langHint: string) => {
    setInitialVoiceTranscript(transcript);
    setInitialVoiceLang(langHint);
    setActiveTab('file');
  };

  return (
    <div className="min-h-screen bg-[#F3F6F8] dark:bg-[#0a1624] font-sans text-[#10243A] dark:text-slate-100 flex flex-col justify-between selection:bg-[#10B981] selection:text-white">
      {/* Toast Notification Container */}
      <div aria-live="polite" aria-relevant="additions text" className="fixed top-20 right-4 z-50 flex flex-col space-y-2 pointer-events-none max-w-sm w-full">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto p-4 rounded-2xl shadow-xl border flex items-start space-x-3 ${
              toast.type === 'success'
                ? 'bg-[#0F766E] text-white border-[#10B981]'
                : toast.type === 'error'
                ? 'bg-red-900 text-red-50 border-red-700'
                : toast.type === 'warning'
                ? 'bg-amber-900 text-amber-50 border-amber-700'
                : 'bg-[#10243A] text-white border-[#1f4268]'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <p className="text-xs font-medium leading-snug flex-1">{toast.message}</p>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="text-slate-300 hover:text-white p-0.5"
              aria-label={language === 'ta' ? 'அறிவிப்பை மூடு' : 'Dismiss notification'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Voice Modal */}
      {isVoiceModalOpen && (
        <Suspense fallback={null}>
          <VoiceInputModal
            isOpen={isVoiceModalOpen}
            onClose={() => setIsVoiceModalOpen(false)}
            onTranscriptConfirmed={handleVoiceTranscriptConfirmed}
          />
        </Suspense>
      )}

      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full flex-1 flex flex-col space-y-8">
        <Suspense
          fallback={
            <div role="status" className="py-12 text-center text-sm text-slate-500">
              {language === 'ta' ? 'பக்கத்தை ஏற்றுகிறது…' : 'Loading view…'}
            </div>
          }
        >
          {activeTab === 'home' && (
            <div className="space-y-10">
              <HeroSection
                onOpenVoiceModal={() => setIsVoiceModalOpen(true)}
                onSelectCategory={() => {
                  setInitialVoiceTranscript('');
                  setActiveTab('file');
                }}
              />
              {/* Quick Access Strip for RAG Guide & Civic Transparency */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('assistant')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#10243A] border border-slate-200 dark:border-[#1e3a57] hover:border-[#10B981] transition-colors shadow-sm flex items-start gap-4"
                >
                  <span className="p-2.5 rounded-xl bg-[#10B981]/15 text-[#0F766E] dark:text-[#10B981]">
                    <BookOpen className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#10243A] dark:text-white">
                      {language === 'ta' ? 'AI குடிமை வழிகாட்டி (RAG)' : 'Ask the Civic Knowledge Assistant (RAG)'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {language === 'ta'
                        ? 'புகார் வகைகள், தீர்வுக் காலம் மற்றும் மேல்முறையீடு விவரங்களை உடனே அறியவும்.'
                        : 'Get source-grounded answers on filing grievances, escalation timelines, and required evidence in Tamil or English.'}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('track')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#10243A] border border-slate-200 dark:border-[#1e3a57] hover:border-[#10B981] transition-colors shadow-sm flex items-start gap-4"
                >
                  <span className="p-2.5 rounded-xl bg-[#0F766E]/15 text-[#0F766E] dark:text-[#10B981]">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#10243A] dark:text-white">
                      {language === 'ta' ? 'தீர்வு சரிபார்ப்பு & கருத்து' : 'Transparent Tracking & Verification'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {language === 'ta'
                        ? 'ஒவ்வொரு புகாரின் நிலை மாற்றத்தையும் கண்காணித்து உங்கள் திருப்தியைப் பதிவு செய்யுங்கள்.'
                        : 'Follow every status transition with audit transparency and verify resolution before closure.'}
                    </p>
                  </div>
                </button>
              </div>
              <InteractiveMap />
            </div>
          )}

          {activeTab === 'file' && (
            authLoading ? (
              <div role="status" className="py-16 text-center text-sm text-slate-500">
                {language === 'ta' ? 'அங்கீகாரத்தைச் சரிபார்க்கிறது…' : 'Checking your account…'}
              </div>
            ) : isCitizenVerified ? (
              <GrievanceForm
                initialTranscript={initialVoiceTranscript}
                initialLanguage={initialVoiceLang}
                onOpenVoiceModal={() => setIsVoiceModalOpen(true)}
              />
            ) : (
              <CitizenVerification />
            )
          )}

          {activeTab === 'track' && <CitizenTracker />}
          {activeTab === 'history' && <CitizenHistory />}
          {activeTab === 'assistant' && <CivicKnowledgeAssistant />}
          {activeTab === 'directory' && <MLADirectory />}

          {activeTab === 'officer' && (
            authLoading ? (
              <div role="status" className="py-16 text-center text-sm text-slate-500">Checking officer access…</div>
            ) : isOfficer ? (
              <OfficerPortal />
            ) : (
              <AdminLogin />
            )
          )}

          {activeTab === 'intelligence' && (
            authLoading ? (
              <div role="status" className="py-16 text-center text-sm text-slate-500">Loading intelligence centre…</div>
            ) : isOfficer ? (
              <CivicIntelligenceDashboard />
            ) : (
              <AdminLogin />
            )
          )}

          {activeTab === 'admin' && (
            authLoading ? (
              <div role="status" className="py-16 text-center text-sm text-slate-500">Checking staff access…</div>
            ) : isAdmin ? (
              <AdminDashboard />
            ) : isOfficer ? (
              <OfficerPortal />
            ) : (
              <AdminLogin />
            )
          )}

          {activeTab === 'analytics' && isAdmin && <AnalyticsView />}

          {activeTab === 'superadmin' && (isSuperAdmin ? <SuperAdminPortal /> : <AdminLogin />)}

          {(activeTab === 'privacy' || activeTab === 'terms' || activeTab === 'cookies') && (
            <LegalPage type={activeTab} />
          )}
        </Suspense>
      </main>

      <footer className="bg-[#10243A] text-slate-300 text-xs border-t border-[#1e3a57] mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
            <div className="space-y-3 md:col-span-2">
              <TheervuLogo size={36} subtitle />
              <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                Your Voice. Our Priority. Smart Solutions. AI-assisted civic grievance and predictive intelligence platform. Configure verified operator identity, Firebase credentials, and Supabase database before public deployment.
              </p>
            </div>
            <div>
              <h4 className="font-bold text-white uppercase tracking-wider text-[11px] mb-3">
                {language === 'ta' ? 'அவசர உதவி' : 'Support & Helplines'}
              </h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Configure verified emergency and official support contact numbers for the deploying organization before launch.
              </p>
            </div>
            <div>
              <h4 className="font-bold text-white uppercase tracking-wider text-[11px] mb-3">
                {language === 'ta' ? 'பொறுப்பான AI' : 'Responsible AI'}
              </h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                AI classifications, duplicate flags, visual checks, and forecasts are assistive tools requiring authorized human verification.
              </p>
            </div>
          </div>

          <nav aria-label="Legal" className="pt-4 flex flex-wrap gap-4 text-xs text-slate-400">
            <button type="button" onClick={() => setActiveTab('privacy')} className="hover:text-[#10B981] underline underline-offset-2">Privacy Policy</button>
            <button type="button" onClick={() => setActiveTab('terms')} className="hover:text-[#10B981] underline underline-offset-2">Terms</button>
            <button type="button" onClick={() => setActiveTab('cookies')} className="hover:text-[#10B981] underline underline-offset-2">Cookie Policy</button>
          </nav>

          <div className="pt-6 mt-4 border-t border-[#1e3a57] flex flex-col sm:flex-row justify-between items-center text-[10px] text-slate-400 uppercase tracking-widest gap-2">
            <p>© 2026 THEERVU AI 2.0 (தீர்வு AI). Built on the NivaranAI foundation.</p>
            <p>Pre-production civic intelligence build</p>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}
