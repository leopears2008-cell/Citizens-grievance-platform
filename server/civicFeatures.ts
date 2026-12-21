import type { GrievanceCategory, GrievancePriority, GrievanceStatus } from '../src/types';

export interface DepartmentSpec {
  id: string;
  code: string;
  name: string;
  nameTamil: string;
  description: string;
  slaDays: number;
  iconName: string;
  categories: GrievanceCategory[];
}

export const DEFAULT_DEPARTMENTS: DepartmentSpec[] = [
  {
    id: 'dept-water',
    code: 'WTR',
    name: 'Water Supply & Drainage',
    nameTamil: 'குடிநீர் & கழிவுநீர்',
    description: 'Water pipe leakage, supply interruption, sewage overflow, contaminated water',
    slaDays: 2,
    iconName: 'Droplets',
    categories: ['Water Supply'],
  },
  {
    id: 'dept-electric',
    code: 'ELC',
    name: 'Electricity & Power Safety',
    nameTamil: 'மின்சாரம் & பாதுகாப்பு',
    description: 'Exposed wires, transformer sparks, outages, voltage fluctuation',
    slaDays: 1,
    iconName: 'Zap',
    categories: ['Electricity & Power'],
  },
  {
    id: 'dept-roads',
    code: 'RDS',
    name: 'Roads & Public Works',
    nameTamil: 'சாலைகள் & பொதுப்பணி',
    description: 'Potholes, damaged roads, footpath repairs, cave-ins',
    slaDays: 5,
    iconName: 'Construction',
    categories: ['Roads & Potholes'],
  },
  {
    id: 'dept-sanitation',
    code: 'SAN',
    name: 'Sanitation & Solid Waste',
    nameTamil: 'தூய்மை & திடக்கழிவு',
    description: 'Garbage collection, overflowing bins, street cleaning',
    slaDays: 2,
    iconName: 'Trash2',
    categories: ['Sanitation & Drainage', 'Other'],
  },
  {
    id: 'dept-streetlight',
    code: 'SLT',
    name: 'Street Lighting Infrastructure',
    nameTamil: 'தெருவிளக்கு பராமரிப்பு',
    description: 'Non-working streetlights, broken poles, timer issues',
    slaDays: 3,
    iconName: 'Lightbulb',
    categories: ['Street Light'],
  },
  {
    id: 'dept-health',
    code: 'HLT',
    name: 'Public Health & Vector Control',
    nameTamil: 'பொது சுகாதாரம்',
    description: 'Mosquito fogging, stagnant water, epidemic prevention',
    slaDays: 2,
    iconName: 'HeartPulse',
    categories: ['Public Health & Fogging'],
  },
  {
    id: 'dept-transport',
    code: 'TRN',
    name: 'Transport & Traffic Signals',
    nameTamil: 'போக்குவரத்து & சிக்னல்கள்',
    description: 'Broken signals, bus shelter repairs, traffic signage',
    slaDays: 3,
    iconName: 'TrafficCone',
    categories: ['Transport & Traffic'],
  },
  {
    id: 'dept-parks',
    code: 'PRK',
    name: 'Parks & Encroachment',
    nameTamil: 'பூங்காக்கள் & ஆக்கிரமிப்பு',
    description: 'Park maintenance, public land encroachment',
    slaDays: 7,
    iconName: 'Trees',
    categories: ['Encroachment & Parks'],
  },
];

export const VALID_CATEGORIES: GrievanceCategory[] = [
  'Street Light',
  'Water Supply',
  'Roads & Potholes',
  'Sanitation & Drainage',
  'Electricity & Power',
  'Public Health & Fogging',
  'Transport & Traffic',
  'Encroachment & Parks',
  'Other',
];

export const VALID_PRIORITIES: GrievancePriority[] = ['Critical', 'High', 'Medium', 'Low'];

export const VALID_STATUSES: GrievanceStatus[] = [
  'Submitted',
  'AI Classified',
  'Assigned',
  'Under Review',
  'In Progress',
  'Resolved',
  'Reopened',
  'Rejected',
];

export const ACTIVE_STATUSES: GrievanceStatus[] = [
  'Submitted',
  'AI Classified',
  'Assigned',
  'Under Review',
  'In Progress',
  'Reopened',
];

export const ALLOWED_STATUS_TRANSITIONS: Record<GrievanceStatus, GrievanceStatus[]> = {
  Submitted: ['AI Classified', 'Assigned', 'Under Review', 'In Progress', 'Rejected'],
  'AI Classified': ['Assigned', 'Under Review', 'In Progress', 'Rejected'],
  Assigned: ['Under Review', 'In Progress', 'Resolved', 'Rejected'],
  'Under Review': ['Assigned', 'In Progress', 'Resolved', 'Rejected'],
  'In Progress': ['Resolved', 'Under Review', 'Rejected'],
  Resolved: ['Reopened'],
  Reopened: ['Assigned', 'Under Review', 'In Progress', 'Resolved'],
  Rejected: ['Reopened'],
};

export function getDepartmentForCategory(category: GrievanceCategory): DepartmentSpec {
  return (
    DEFAULT_DEPARTMENTS.find((d) => d.categories.includes(category)) ||
    DEFAULT_DEPARTMENTS.find((d) => d.id === 'dept-sanitation')!
  );
}

export function getSlaDays(category: GrievanceCategory, priority: GrievancePriority): number {
  const dept = getDepartmentForCategory(category);
  if (priority === 'Critical') return 1;
  if (priority === 'High') return Math.max(1, Math.min(dept.slaDays, 2));
  if (priority === 'Low') return dept.slaDays + 2;
  return dept.slaDays;
}

export function computeTargetResolutionDate(createdAtIso: string, estimatedDays: number): string {
  const base = new Date(createdAtIso).getTime();
  const safeDays = Number.isFinite(estimatedDays) ? Math.max(0, Math.min(365, estimatedDays)) : 3;
  return new Date((Number.isFinite(base) ? base : Date.now()) + safeDays * 86_400_000).toISOString();
}

export function isOverdue(status: GrievanceStatus, targetResolutionDate: string, nowMs = Date.now()): boolean {
  if (status === 'Resolved' || status === 'Rejected') return false;
  const target = new Date(targetResolutionDate).getTime();
  return Number.isFinite(target) && target < nowMs;
}

export function computeRiskLevel(score: number): 'Low' | 'Moderate' | 'High' | 'Critical' {
  if (score >= 75) return 'Critical';
  if (score >= 55) return 'High';
  if (score >= 30) return 'Moderate';
  return 'Low';
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function detectLanguage(text: string): 'Tamil' | 'English' | 'Tanglish' | 'Other' {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'Tamil';
  const lower = text.toLowerCase();
  const tanglishMarkers = [
    'enga', 'namma', 'iruku', 'irukku', 'aaguthu', 'aguthu', 'illai', 'illa',
    'theru', 'saalai', 'salai', 'tanni', 'thanni', 'thanneer', 'kuppai',
    'vilakku', 'naal', 'naala', 'varala', 'pochu', 'udanju', 'odanju',
    'vazhi', 'romba', 'mika', 'pakkathula', 'kitta', 'kudineer', 'konjam',
    'kuzhai', 'kozha', 'veedu', 'odai', 'naatram', 'kosu',
  ];
  const hits = tanglishMarkers.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower));
  if (hits.length >= 1) return 'Tanglish';
  if (/[a-zA-Z]/.test(text)) return 'English';
  return 'Other';
}

function extractDuration(text: string): string | undefined {
  const patterns: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
    [/(\d+)\s*(day|days|naal|naatkal|நாள்|நாட்கள்)/i, (m) => `${m[1]} day(s)`],
    [/(\d+)\s*(week|weeks|vaaram|வாரம்|வாரங்கள்)/i, (m) => `${m[1]} week(s)`],
    [/(\d+)\s*(month|months|maasam|மாதம்|மாதங்கள்)/i, (m) => `${m[1]} month(s)`],
    [/(\d+)\s*(hour|hours|mani|மணி)/i, (m) => `${m[1]} hour(s)`],
    [/(yesterday|நேற்று)/i, () => 'Since yesterday'],
    [/(today|இன்று)/i, () => 'Since today'],
  ];
  for (const [regex, formatter] of patterns) {
    const match = text.match(regex);
    if (match) return formatter(match);
  }
  return undefined;
}

/**
 * Deterministic multilingual heuristic NLP analyzer.
 * Serves as a transparent fallback when Gemini or FastAPI is offline.
 * Never fabricates locations, phone numbers, or personal details.
 */
export function analyzeComplaintHeuristic(text: string) {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const language = detectLanguage(trimmed);

  let category: GrievanceCategory = 'Other';
  let priority: GrievancePriority = 'Medium';
  let priorityReason = 'Standard civic maintenance request pending officer verification.';
  let equipment: string | undefined;
  const urgencyMarkers: string[] = [];

  if (/(wire|spark|மின்சாரம்|மின்மாற்றி|current|shock|transformer|power cut|blackout|voltage|மின் தடை)/.test(lower)) {
    category = 'Electricity & Power';
    priority = /(spark|wire|shock|தீப்பொறி|அபாயம்|exposed|fire)/.test(lower) ? 'Critical' : 'High';
    priorityReason =
      priority === 'Critical'
        ? 'Potential electrical shock or fire hazard requiring urgent safety inspection.'
        : 'Power outage or electrical infrastructure disruption.';
    equipment = 'Electrical line / transformer';
    if (priority === 'Critical') urgencyMarkers.push('life_safety_hazard');
  } else if (/(water|pipe|leak|தண்ணீர்|குடிநீர்|குழாய்|thanni|tanni|kuzhai|kozha|drainage|sewage|கழிவுநீர்|overflow|burst)/.test(lower)) {
    category = 'Water Supply';
    priority = /(burst|flood|contaminated|உடைந்து|கழிவுநீர்|overflow|home|house|3 days|4 days|week)/.test(lower)
      ? 'High'
      : 'Medium';
    if (/(main burst|major burst|contaminated|உடைந்து)/.test(lower)) priority = 'Critical';
    priorityReason = 'Essential drinking water or drainage service disruption affecting residents.';
    equipment = /pipe|குழாய்|kuzhai|kozha/.test(lower) ? 'Water pipeline' : 'Water / drainage system';
    if (/(leak|ஒழுகு|leakage)/.test(lower)) urgencyMarkers.push('water_loss');
  } else if (/(light|lamp|விளக்கு|vilakku|dark|இருட்டு|street ?light|pole)/.test(lower)) {
    category = 'Street Light';
    priority = /(accident|school|hospital|main road|dark|week|வாரம்)/.test(lower) ? 'High' : 'Medium';
    priorityReason = 'Reduced night visibility affecting pedestrian and road safety.';
    equipment = 'Streetlight luminaire / pole';
  } else if (/(road|pothole|சாலை|பள்ளம்|saalai|tar|footpath|cave-in|speed breaker|damag)/.test(lower)) {
    category = 'Roads & Potholes';
    priority = /(accident|deep|cave|blocked|விபத்து|பெரிய பள்ளம்)/.test(lower) ? 'High' : 'Medium';
    priorityReason = 'Road surface defect posing vehicular and pedestrian safety risk.';
    equipment = 'Road surface / pothole';
  } else if (/(mosquito|கொசு|kosu|dengue|டெங்கு|malaria|fever|fogging|stagnant|மருந்து)/.test(lower)) {
    category = 'Public Health & Fogging';
    priority = /(dengue|malaria|fever|டெங்கு|குழந்தை|child|school)/.test(lower) ? 'High' : 'Medium';
    priorityReason = 'Vector-borne disease prevention and public health protection.';
    equipment = 'Fogging / vector control';
    urgencyMarkers.push('public_health');
  } else if (/(garbage|குப்பை|kuppai|waste|bin|smell|நாற்றம்|naatram|sanitation|toilet|clean)/.test(lower)) {
    category = 'Sanitation & Drainage';
    priority = /(smell|நாற்றம்|5 days|week|hospital|school|overflow)/.test(lower) ? 'High' : 'Medium';
    priorityReason = 'Public hygiene and solid waste management issue.';
    equipment = 'Waste collection / bin';
  } else if (/(signal|traffic|bus|சிக்னல்|போக்குவரத்து|shelter|parking)/.test(lower)) {
    category = 'Transport & Traffic';
    priority = /(signal|blocked|accident|விபத்து)/.test(lower) ? 'High' : 'Medium';
    priorityReason = 'Traffic safety or public transport infrastructure issue.';
    equipment = 'Traffic signal / shelter';
  } else if (/(park|encroach|பூங்கா|ஆக்கிரமிப்பு|bench|playground)/.test(lower)) {
    category = 'Encroachment & Parks';
    priority = 'Low';
    priorityReason = 'Public space maintenance or encroachment review request.';
    equipment = 'Park / public land';
  }

  const dept = getDepartmentForCategory(category);
  const duration = extractDuration(trimmed);
  if (duration) urgencyMarkers.push(`duration:${duration}`);

  const clarificationQuestions: string[] = [];
  if (!/(street|road|nagar|ward|theru|தெரு|நகர்|வார்டு|near|pakkathula|அருகில்)/i.test(trimmed)) {
    clarificationQuestions.push('Which street, landmark, or ward number is affected?');
  }
  if (category === 'Other') {
    clarificationQuestions.push('Could you describe the specific civic service issue (e.g., water, road, electricity, garbage)?');
  }

  const confidence = category === 'Other' ? 0.35 : duration ? 0.72 : 0.62;

  return {
    language,
    category,
    department: dept.name,
    departmentId: dept.id,
    priority,
    priorityReason,
    location: '', // Never invent locations!
    summary: trimmed.length > 140 ? `${trimmed.slice(0, 137)}...` : trimmed,
    summaryTamil:
      language === 'Tamil'
        ? trimmed.length > 140
          ? `${trimmed.slice(0, 137)}...`
          : trimmed
        : `${dept.nameTamil} தொடர்பான குடிமக்கள் புகார் — அதிகாரி சரிபார்ப்பு தேவை.`,
    confidence,
    entities: {
      duration,
      equipment,
      urgencyMarkers,
    },
    suggestedOfficerRole: priority === 'Critical' ? 'Executive Engineer (Urgent)' : 'Assistant Engineer',
    estimatedDays: getSlaDays(category, priority),
    isLowConfidence: confidence < 0.5,
    clarificationQuestions,
    engine: 'heuristic-fallback',
  };
}

/**
 * Neutralize CSV formula injection (Excel/Sheets).
 */
export function csvSafeCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Compute Jaccard + token overlap similarity (used as fast fallback when FastAPI is offline).
 */
export function textOverlapSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 1000) / 1000;
}

export function generateTrackId(): string {
  const year = new Date().getFullYear();
  const hex = Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0');
  return `GRV-${year}-${hex}`;
}
