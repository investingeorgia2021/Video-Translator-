import type { GlossaryRule } from '../shared/dubsync';

const GLOSSARY_STORAGE_KEY = 'dubsync_glossary_rules_v1';

export const DEFAULT_GLOSSARY_RULES: GlossaryRule[] = [
  {
    id: 'default_ai',
    term: 'AI',
    replacement: 'ეი აი',
    enabled: false,
    caseSensitive: true,
    wholeWord: true,
    note: 'აბრევიატურის ბუნებრივი ქართული გამოთქმა',
  },
  {
    id: 'default_dubsync',
    term: 'DubSync',
    replacement: 'დაბსინქ',
    enabled: false,
    caseSensitive: false,
    wholeWord: true,
    note: 'ბრენდის სახელის სწორი გამოთქმა',
  },
];

export function loadGlossaryRules(): GlossaryRule[] {
  try {
    const raw = window.localStorage.getItem(GLOSSARY_STORAGE_KEY);
    if (!raw) return DEFAULT_GLOSSARY_RULES;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_GLOSSARY_RULES;
    return parsed
      .filter((r): r is GlossaryRule => Boolean(r && typeof r === 'object' && typeof (r as GlossaryRule).term === 'string'))
      .map((r, i) => ({
        id: r.id || `rule_${i + 1}`,
        term: String(r.term),
        replacement: String(r.replacement ?? ''),
        enabled: r.enabled !== false,
        caseSensitive: Boolean(r.caseSensitive),
        wholeWord: r.wholeWord !== false,
        note: r.note ? String(r.note) : undefined,
      }));
  } catch {
    return DEFAULT_GLOSSARY_RULES;
  }
}

export function saveGlossaryRules(rules: GlossaryRule[]): void {
  try {
    window.localStorage.setItem(GLOSSARY_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage quota errors
  }
}
