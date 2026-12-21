import React, { useState } from 'react';
import { BookOpen, Send, ShieldCheck, AlertCircle } from 'lucide-react';
import type { RAGAnswer } from '../types';
import { intelligenceApi } from '../services/intelligenceApi';
import { useApp } from '../context/AppContext';

const SAMPLE_QUESTIONS = {
  en: [
    'How can I report road damage?',
    'Which department handles drinking water complaints?',
    'What is the official complaint escalation process?',
    'What documents are required to submit a grievance?',
  ],
  ta: [
    'சாலை சேதத்தை எவ்வாறு புகாரளிப்பது?',
    'குடிநீர் புகார்களை எந்த பிரிவு கையாளும்?',
    'புகார் மேல்முறையீடு செயல்முறை என்ன?',
    'புகார் அளிக்க என்ன ஆவணங்கள் தேவை?',
  ],
};

export const CivicKnowledgeAssistant: React.FC = () => {
  const { language, showToast } = useApp();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<Array<{ q: string; a: RAGAnswer }>>([]);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const answer = await intelligenceApi.askKnowledgeAssistant(trimmed, language);
      setHistory((prev) => [{ q: trimmed, a: answer }, ...prev]);
      setQuestion('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assistant unavailable.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="max-w-4xl mx-auto space-y-6">
      <div className="bg-[#10243A] text-white rounded-2xl p-6 sm:p-8 border border-[#1e3a57] shadow-lg">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/20 text-[#10B981] flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold">
              {language === 'ta' ? 'THEERVU AI குடிமை தகவல் உதவியாளர்' : 'THEERVU AI Civic Knowledge Assistant'}
            </h1>
            <p className="text-xs text-slate-300">
              {language === 'ta'
                ? 'ஆதாரங்களுடன் கூடிய தமிழ் மற்றும் ஆங்கில வழிகாட்டுதல் (RAG)'
                : 'Source-grounded answers with citations from verified platform reference guides (RAG)'}
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          className="mt-5 flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'உங்கள் கேள்வியை இங்கே கேளுங்கள்...'
                : 'Ask about reporting issues, SLA timelines, escalation, or evidence...'
            }
            className="flex-1 px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#10B981]"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="px-5 py-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white font-bold text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? '…' : language === 'ta' ? 'கேள்' : 'Ask'}</span>
          </button>
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS[language].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => void ask(sample)}
              className="text-xs px-3 py-1.5 rounded-full bg-white/10 hover:bg-[#10B981]/25 border border-white/15 text-slate-100 transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {history.length === 0 && (
          <div className="bg-white dark:bg-[#10243A] border border-slate-200 dark:border-[#1e3a57] rounded-2xl p-8 text-center text-xs text-slate-500">
            {language === 'ta'
              ? 'மேலே உள்ள மாதிரி கேள்வியைத் தேர்ந்தெடுக்கவும் அல்லது உங்கள் சொந்த கேள்வியை உள்ளிடவும்.'
              : 'Select a sample question above or ask anything about grievance workflows. Answers include source citations and refuse to fabricate policies or phone numbers.'}
          </div>
        )}
        {history.map((item, idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-[#10243A] border border-slate-200 dark:border-[#1e3a57] rounded-2xl p-5 shadow-sm space-y-3"
          >
            <p className="text-xs font-bold text-[#0F766E] dark:text-[#10B981]">Q: {item.q}</p>
            <div className="text-sm text-[#10243A] dark:text-slate-100 whitespace-pre-line leading-relaxed">
              {item.a.answer}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {item.a.grounded ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                  <ShieldCheck className="w-3 h-3" /> Source-grounded
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                  <AlertCircle className="w-3 h-3" /> Insufficient source evidence
                </span>
              )}
              <span className="text-slate-400">Engine: {item.a.engine}</span>
            </div>
            {item.a.citations.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-[#1e3a57] space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Citations</p>
                {item.a.citations.map((c, ci) => (
                  <div key={c.docId} className="text-[11px] text-slate-600 dark:text-slate-300 bg-[#F3F6F8] dark:bg-[#0d1d30] rounded-lg px-3 py-2">
                    <strong className="text-[#10243A] dark:text-white">[{ci + 1}] {c.title}</strong> ({c.section} · score {c.score})
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400 italic">{item.a.disclaimer}</p>
          </div>
        ))}
      </div>
    </section>
  );
};
