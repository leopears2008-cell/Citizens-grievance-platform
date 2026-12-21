import type { RAGCitation, RAGAnswer } from '../src/types';
import { GoogleGenAI } from '@google/genai';
import { config } from './config';

interface KnowledgeDoc {
  docId: string;
  title: string;
  titleTa: string;
  section: string;
  content: string;
  contentTa: string;
  keywords: string[];
}

/**
 * Curated platform & general civic-workflow reference corpus.
 * Deliberately avoids fabricating official government phone numbers, fees, or statutes.
 */
const CIVIC_KNOWLEDGE_CORPUS: KnowledgeDoc[] = [
  {
    docId: 'guide-roads-01',
    title: 'Reporting Road Damage & Potholes',
    titleTa: 'சாலை சேதம் & பள்ளங்கள் புகார் அளிக்கும் முறை',
    section: 'Filing Guide',
    content:
      'To report potholes, broken tar roads, or footpath damage, select the "Roads & Potholes" category (assigned to the Roads & Public Works service area, default SLA target: 5 days, or 1–2 days for critical hazards). Provide the street name, nearest landmark, ward number, and an optional clear photograph. GPS coordinates are attached only with explicit citizen consent.',
    contentTa:
      'சாலைப் பள்ளங்கள் அல்லது சேதமடைந்த சாலைகளைப் புகாரளிக்க "Roads & Potholes" வகையைத் தேர்ந்தெடுக்கவும் (இயல்புநிலை தீர்வுக் கால இலக்கு: 5 நாட்கள்; அவசர ஆபத்துகளுக்கு 1–2 நாட்கள்). தெருப் பெயர், அருகிலுள்ள அடையாளம், வார்டு எண் மற்றும் தெளிவான புகைப்படத்தை இணைக்கவும்.',
    keywords: ['road', 'pothole', 'tar', 'footpath', 'damage', 'சாலை', 'பள்ளம்', 'report'],
  },
  {
    docId: 'guide-water-02',
    title: 'Drinking Water Supply & Drainage Complaints',
    titleTa: 'குடிநீர் & கழிவுநீர் புகார்கள்',
    section: 'Department Routing',
    content:
      'Drinking water pipe leaks, contamination, low water pressure, and sewage overflow are routed to the Water Supply & Drainage service area (default SLA target: 2 days; critical pipe bursts or contamination target: 1 day). Include how long the leak has persisted and whether nearby homes are affected.',
    contentTa:
      'குடிநீர் குழாய் கசிவு, மாசுபட்ட நீர், குறைந்த அழுத்தம் மற்றும் கழிவுநீர் வழிதல் ஆகியவை "Water Supply & Drainage" பிரிவிற்கு அனுப்பப்படும் (இயல்புநிலை கால இலக்கு: 2 நாட்கள்; முக்கிய உடைப்புகளுக்கு 1 நாள்).',
    keywords: ['water', 'pipe', 'leak', 'drainage', 'sewage', 'drinking', 'தண்ணீர்', 'குடிநீர்', 'குழாய்', 'கழிவுநீர்'],
  },
  {
    docId: 'guide-electricity-03',
    title: 'Electricity Safety & Street Lighting',
    titleTa: 'மின்சார பாதுகாப்பு & தெருவிளக்கு',
    section: 'Safety & Routing',
    content:
      'Exposed live wires, transformer sparks, and power outages are routed to Electricity & Power Safety (critical safety SLA target: 1 day). Non-working streetlights and broken poles go to Street Lighting Infrastructure (default SLA target: 3 days). Citizens facing an immediate life-threatening electrical hazard should stay at a safe distance and contact their local official utility emergency helpline.',
    contentTa:
      'திறந்த மின் கம்பிகள், மின்மாற்றி தீப்பொறி போன்றவை மின்சார பாதுகாப்பு பிரிவிற்கு (அவசர இலக்கு: 1 நாள்) அனுப்பப்படும். தெருவிளக்கு பழுதுகள் தெருவிளக்கு பிரிவிற்கு (3 நாட்கள்) அனுப்பப்படும். உடனடி ஆபத்து இருந்தால் பாதுகாப்பான தொலைவில் இருந்து உள்ளூர் அவசர சேவையைத் தொடர்பு கொள்ளவும்.',
    keywords: ['electricity', 'wire', 'spark', 'transformer', 'power', 'light', 'streetlight', 'மின்சாரம்', 'தெருவிளக்கு', 'விளக்கு'],
  },
  {
    docId: 'guide-sanitation-04',
    title: 'Sanitation, Waste Collection & Public Health',
    titleTa: 'தூய்மை, குப்பை சேகரிப்பு & பொது சுகாதாரம்',
    section: 'Department Routing',
    content:
      'Uncollected garbage, overflowing bins, and street cleanliness issues route to Sanitation & Solid Waste (default SLA target: 2 days). Mosquito breeding, stagnant water, and fogging requests route to Public Health & Vector Control (default SLA target: 2 days).',
    contentTa:
      'குப்பை தேக்கம் மற்றும் தூய்மைப் பிரச்சினைகள் "Sanitation & Solid Waste" பிரிவிற்கும், கொசு ஒழிப்பு மற்றும் டெங்கு தடுப்பு கோரிக்கைகள் "Public Health & Vector Control" பிரிவிற்கும் (கால இலக்கு: 2 நாட்கள்) அனுப்பப்படும்.',
    keywords: ['garbage', 'waste', 'sanitation', 'mosquito', 'dengue', 'fogging', 'குப்பை', 'கொசு', 'டெங்கு', 'சுகாதாரம்'],
  },
  {
    docId: 'guide-escalation-05',
    title: 'Complaint Lifecycle & Escalation Process',
    titleTa: 'புகார் நிலை & மேல்முறையீடு செயல்முறை',
    section: 'Workflow Policy',
    content:
      'Each grievance receives a unique tracking ID (format GRV-YYYY-XXXXXXXX) and progresses through Submitted → AI Classified → Assigned → Under Review → In Progress → Resolved. If a target resolution date passes without resolution, administrators or supervisors can escalate the complaint to Critical priority and record an escalation reason in the audit log. Citizens who are unsatisfied after resolution may submit feedback marking the issue unresolved, which automatically reopens the complaint for review.',
    contentTa:
      'ஒவ்வொரு புகாருக்கும் தனித்துவமான கண்காணிப்பு எண் (GRV-YYYY-XXXXXXXX) வழங்கப்படும். காலக்கெடு முடிந்தும் தீர்வு கிடைக்காவிட்டால் அதிகாரிகள் மேல்முறையீடு (Escalation) செய்யலாம். தீர்வில் திருப்தி இல்லாத குடிமக்கள் கருத்து தெரிவித்தால் புகார் மீண்டும் திறக்கப்படும் (Reopened).',
    keywords: ['escalat', 'process', 'status', 'track', 'reopen', 'sla', 'overdue', 'lifecycle', 'மேல்முறையீடு', 'நிலை'],
  },
  {
    docId: 'guide-documents-06',
    title: 'Supporting Evidence & Privacy Requirements',
    titleTa: 'ஆதாரங்கள் & தனியுரிமை விதிகள்',
    section: 'Submission Requirements',
    content:
      'Submitting a grievance requires a verified phone number or verified email address through Firebase Authentication. Optional photo evidence accepts JPEG, PNG, or WebP images. Photos are reviewed by authorized staff; automated computer vision detection cannot independently prove authenticity or automatically approve complaint resolution. Avoid uploading sensitive personal ID documents unless explicitly requested by an authorized officer.',
    contentTa:
      'புகார் அளிக்க சரிபார்க்கப்பட்ட தொலைபேசி எண் அல்லது மின்னஞ்சல் அவசியம். JPEG, PNG, WebP வடிவங்களில் புகைப்பட ஆதாரம் இணைக்கலாம். தானியங்கி AI பார்வை பரிசோதனை மட்டும் தீர்வை உறுதிப்படுத்தாது; அதிகாரி சரிபார்ப்பு கட்டாயம்.',
    keywords: ['document', 'photo', 'evidence', 'upload', 'require', 'privacy', 'verify', 'ஆவணம்', 'புகைப்படம்', 'தனியுரிமை'],
  },
  {
    docId: 'guide-duplicates-07',
    title: 'How Duplicate Detection Works',
    titleTa: 'நகல் புகார் கண்டறிதல் முறை',
    section: 'AI Transparency',
    content:
      'THEERVU AI compares complaint text, category, and optional geographic proximity to flag potential duplicate incidents for officer review. Every citizen’s original grievance record is preserved and never automatically deleted. Officers confirm or dismiss duplicate flags manually.',
    contentTa:
      'THEERVU AI புகார் உரை, வகை மற்றும் இடத்தின் அடிப்படையில் ஒரே மாதிரியான புகார்களைக் கண்டறியும். ஒவ்வொரு குடிமக்களின் அசல் புகாரும் பாதுகாக்கப்படும்; தானாக நீக்கப்படாது.',
    keywords: ['duplicate', 'similar', 'delete', 'repeat', 'merge', 'நகல்', 'ஒரே'],
  },
];

interface Chunk {
  docId: string;
  title: string;
  section: string;
  text: string;
  textTa: string;
  tokens: Set<string>;
}

const STOPWORDS = new Set([
  'the', 'is', 'in', 'on', 'at', 'to', 'of', 'for', 'a', 'an', 'and', 'or',
  'who', 'what', 'when', 'where', 'why', 'how', 'can', 'i', 'my', 'me', 'we',
  'our', 'you', 'your', 'do', 'does', 'did', 'be', 'are', 'was', 'were',
  'it', 'this', 'that', 'with', 'from', 'by', 'as', 'if', 'about', 'into',
  'there', 'have', 'has', 'had', 'will', 'would', 'should', 'could', 'get',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

const INDEXED_CHUNKS: Chunk[] = CIVIC_KNOWLEDGE_CORPUS.map((doc) => ({
  docId: doc.docId,
  title: doc.title,
  section: doc.section,
  text: doc.content,
  textTa: doc.contentTa,
  tokens: new Set([
    ...tokenize(doc.title),
    ...tokenize(doc.content),
    ...tokenize(doc.contentTa),
    ...doc.keywords.map((k) => k.toLowerCase()),
  ]),
}));

export function retrieveChunks(question: string, topK = 3): RAGCitation[] {
  const qTokens = tokenize(question);
  if (qTokens.length === 0) return [];
  const lower = question.toLowerCase();

  const scored = INDEXED_CHUNKS.map((chunk, idx) => {
    const doc = CIVIC_KNOWLEDGE_CORPUS[idx];
    let matches = 0;
    for (const token of qTokens) {
      if (chunk.tokens.has(token)) matches += 1;
    }
    let keywordBoost = 0;
    for (const kw of doc.keywords) {
      if (lower.includes(kw.toLowerCase())) keywordBoost += 0.35;
    }
    const base = matches / Math.sqrt(Math.max(1, qTokens.length));
    const score = Math.round(Math.min(1, base * 0.45 + keywordBoost) * 1000) / 1000;
    return { doc, score };
  })
    .filter((item) => item.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map(({ doc, score }) => ({
    docId: doc.docId,
    title: doc.title,
    section: doc.section,
    snippet: doc.content,
    score,
  }));
}

export async function answerCivicQuestion(
  question: string,
  language: 'en' | 'ta' = 'en'
): Promise<RAGAnswer> {
  const citations = retrieveChunks(question, 3);
  const disclaimer =
    language === 'ta'
      ? 'இது THEERVU AI தளத்தின் குறிப்பு வழிகாட்டியின் அடிப்படையில் மட்டுமே உருவாக்கப்பட்டது. அதிகாரப்பூர்வ அரசு விதிகள் மற்றும் உதவி எண்களை சம்பந்தப்பட்ட அமைப்பிடம் சரிபார்க்கவும்.'
      : 'Grounded strictly in the THEERVU AI platform reference guide. Confirm official government policies, helplines, and legal requirements with the deploying authority.';

  if (citations.length === 0) {
    return {
      answer:
        language === 'ta'
          ? 'என்னிடம் உள்ள சரிபார்க்கப்பட்ட வழிகாட்டி ஆவணங்களில் இந்தக் கேள்விக்கான போதிய ஆதாரம் இல்லை. தயவுசெய்து புகார் வகை, கண்காணிப்பு, மேல்முறையீடு அல்லது ஆதாரப் பதிவேற்றம் குறித்துக் கேளுங்கள்.'
          : 'I do not have enough verified reference documents to answer that reliably. I will not fabricate official policies or phone numbers. Try asking about reporting roads, water leaks, electricity safety, sanitation, escalation, required documents, or duplicate checks.',
      language,
      grounded: false,
      citations: [],
      disclaimer,
      engine: 'rag-abstention',
    };
  }

  // Optional Gemini synthesis grounded strictly in retrieved snippets
  if (config.geminiApiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
      const contextBlock = citations
        .map((c, i) => `[${i + 1}] ${c.title} (${c.docId}): ${c.snippet}`)
        .join('\n\n');
      const prompt = `You are the THEERVU AI Civic Knowledge Assistant.
Answer the user question ONLY using the verified context snippets below.
Do NOT invent phone numbers, government websites, fees, or official statutes not present in the context.
Respond in ${language === 'ta' ? 'clear Tamil (தமிழ்)' : 'clear concise English'}.
Cite snippet numbers like [1].

Verified Context:
${contextBlock}

User Question: ${question}`;
      const res = await ai.models.generateContent({
        model: config.geminiModel,
        contents: prompt,
      });
      if (res.text) {
        return {
          answer: res.text.trim(),
          language,
          grounded: true,
          citations,
          disclaimer,
          engine: `rag-gemini:${config.geminiModel}`,
        };
      }
    } catch {
      // Fall through to deterministic extractive grounded answer
    }
  }

  // Deterministic extractive grounded response (zero hallucination risk)
  const docMap = new Map(CIVIC_KNOWLEDGE_CORPUS.map((d) => [d.docId, d]));
  const answerLines = citations.map((c, idx) => {
    const doc = docMap.get(c.docId);
    const body = language === 'ta' && doc?.contentTa ? doc.contentTa : c.snippet;
    return `[${idx + 1}] ${language === 'ta' && doc?.titleTa ? doc.titleTa : c.title}: ${body}`;
  });

  return {
    answer: answerLines.join('\n\n'),
    language,
    grounded: true,
    citations,
    disclaimer,
    engine: 'rag-extractive',
  };
}

export function listKnowledgeDocuments() {
  return CIVIC_KNOWLEDGE_CORPUS.map((d) => ({
    docId: d.docId,
    title: d.title,
    titleTa: d.titleTa,
    section: d.section,
  }));
}
