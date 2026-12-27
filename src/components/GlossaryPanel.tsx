import React, { useMemo, useState } from 'react';
import { BookOpen, Plus, Trash2, X, Check, RotateCcw } from 'lucide-react';
import { applyGlossaryToText, type GlossaryRule } from '../shared/dubsync';
import { DEFAULT_GLOSSARY_RULES } from '../utils/glossaryStore';

interface GlossaryPanelProps {
  open: boolean;
  onClose: () => void;
  rules: GlossaryRule[];
  onChangeRules: (next: GlossaryRule[]) => void;
}

export const GlossaryPanel: React.FC<GlossaryPanelProps> = ({
  open,
  onClose,
  rules,
  onChangeRules,
}) => {
  const [term, setTerm] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(true);
  const [note, setNote] = useState('');
  const [testText, setTestText] = useState('დღეს AI და DubSync სტუდიაში ვტესტავთ სუბტიტრებს.');

  const previewResult = useMemo(
    () => applyGlossaryToText(testText, rules),
    [testText, rules],
  );

  const activeCount = useMemo(() => rules.filter((r) => r.enabled).length, [rules]);

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTerm = term.trim();
    const cleanRep = replacement.trim();
    if (!cleanTerm) return;
    const newRule: GlossaryRule = {
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      term: cleanTerm,
      replacement: cleanRep,
      enabled: true,
      caseSensitive,
      wholeWord,
      note: note.trim() || undefined,
    };
    onChangeRules([newRule, ...rules]);
    setTerm('');
    setReplacement('');
    setNote('');
  };

  const toggleRule = (id: string) => {
    onChangeRules(rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const toggleFlag = (id: string, key: 'caseSensitive' | 'wholeWord') => {
    onChangeRules(rules.map((r) => (r.id === id ? { ...r, [key]: !r[key] } : r)));
  };

  const updateField = (id: string, key: 'term' | 'replacement', val: string) => {
    onChangeRules(rules.map((r) => (r.id === id ? { ...r, [key]: val } : r)));
  };

  const deleteRule = (id: string) => {
    onChangeRules(rules.filter((r) => r.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="studio-panel-gold w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#e5dfd3] dark:border-[#1f2636]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#d4a853]/15 border border-[#d4a853]/35 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-[#b8862d] dark:text-[#e8c474]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#14171f] dark:text-[#f2efe9] truncate">
                გამოთქმის ლექსიკონი და გლოსარი
              </h2>
              <p className="text-xs text-[#69635a] dark:text-[#8d94a5]">
                აქტიურია {activeCount} / {rules.length} წესი · მოქმედებს მხოლოდ ხმაზე (tts_text), სუბტიტრები უცვლელია
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[#69635a] dark:text-[#9ca3b5] cursor-pointer"
            aria-label="დახურვა"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Add new rule form */}
          <form
            onSubmit={handleAdd}
            className="rounded-xl border border-[#e5dfd3] dark:border-[#1d2433] bg-[#faf8f3] dark:bg-[#0a0e16] p-3.5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                  საწყისი სიტყვა / აბრევიატურა
                </label>
                <input
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="მაგ. AI, CEO, DubSync"
                  className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] px-3 py-2 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                  როგორ წაიკითხოს ხმამ (TTS)
                </label>
                <input
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  placeholder="მაგ. ეი აი, სი ი ოუ, დაბსინქ"
                  className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] px-3 py-2 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#55504a] dark:text-[#a8afbe]">
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={caseSensitive}
                    onChange={(e) => setCaseSensitive(e.target.checked)}
                    className="accent-[#d4a853]"
                  />
                  რეგისტრის გათვალისწინება (Aa)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={wholeWord}
                    onChange={(e) => setWholeWord(e.target.checked)}
                    className="accent-[#d4a853]"
                  />
                  მხოლოდ სრული სიტყვა
                </label>
              </div>
              <button
                type="submit"
                disabled={!term.trim()}
                className="btn-vip-gold px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                წესის დამატება
              </button>
            </div>
          </form>

          {/* Live test preview */}
          <div className="rounded-xl border border-[#e5dfd3] dark:border-[#1d2433] bg-[#f8f5ee] dark:bg-[#090d14] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#b8862d] dark:text-[#e8c474]">
                ცოცხალი შემოწმება
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#69635a] dark:text-[#8d94a5]">
                დამთხვევა: {previewResult.matchedCount}
              </span>
            </div>
            <input
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="ჩაწერეთ სატესტო წინადადება..."
              className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] px-3 py-1.5 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
            />
            <div className="rounded-lg bg-white/80 dark:bg-[#06090f] border border-[#e5dfd3] dark:border-[#1a2030] px-3 py-2 text-xs text-[#14171f] dark:text-[#e8c474]">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8d8578] dark:text-[#7c8498] mr-2">
                TTS წაიკითხავს:
              </span>
              {previewResult.text}
            </div>
          </div>

          {/* Rules list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#14171f] dark:text-[#f2efe9]">
                შენახული წესები ({rules.length})
              </h3>
              <button
                type="button"
                onClick={() => onChangeRules(DEFAULT_GLOSSARY_RULES)}
                className="text-[11px] text-[#69635a] dark:text-[#8d94a5] hover:text-[#d4a853] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                საწყისი მაგალითები
              </button>
            </div>

            {rules.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d8d0c0] dark:border-[#252d40] py-6 text-center text-xs text-[#69635a] dark:text-[#8d94a5]">
                ლექსიკონი ცარიელია. დაამატეთ პირველი წესი ზემოთ.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`rounded-xl border p-2.5 flex flex-col sm:flex-row sm:items-center gap-2 transition ${
                      rule.enabled
                        ? 'border-[#d4a853]/35 bg-[#d4a853]/5 dark:bg-[#d4a853]/8'
                        : 'border-[#e5dfd3] dark:border-[#1c2332] bg-white/50 dark:bg-[#080c13] opacity-70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRule(rule.id)}
                      className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                        rule.enabled
                          ? 'bg-[#d4a853] border-[#d4a853] text-[#0b0e15]'
                          : 'border-[#c8bfaf] dark:border-[#2c3448] text-transparent'
                      }`}
                      aria-label="წესის ჩართვა/გამორთვა"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>

                    <div className="grid grid-cols-2 gap-2 flex-1 min-w-0">
                      <input
                        value={rule.term}
                        onChange={(e) => updateField(rule.id, 'term', e.target.value)}
                        className="rounded-lg border border-[#ded7c9] dark:border-[#222a3c] bg-white dark:bg-[#070a10] px-2.5 py-1.5 text-xs font-mono text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                      />
                      <input
                        value={rule.replacement}
                        onChange={(e) => updateField(rule.id, 'replacement', e.target.value)}
                        className="rounded-lg border border-[#ded7c9] dark:border-[#222a3c] bg-white dark:bg-[#070a10] px-2.5 py-1.5 text-xs text-[#14171f] dark:text-[#e8c474] focus:outline-none focus:border-[#d4a853]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleFlag(rule.id, 'caseSensitive')}
                        className={`px-2 py-1 rounded-md text-[10px] font-mono border cursor-pointer ${
                          rule.caseSensitive
                            ? 'bg-[#d4a853]/20 border-[#d4a853]/50 text-[#855c12] dark:text-[#f4d794]'
                            : 'border-[#d8d0c0] dark:border-[#242c3e] text-[#69635a] dark:text-[#8d94a5]'
                        }`}
                        title="რეგისტრის გათვალისწინება"
                      >
                        Aa
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFlag(rule.id, 'wholeWord')}
                        className={`px-2 py-1 rounded-md text-[10px] font-mono border cursor-pointer ${
                          rule.wholeWord !== false
                            ? 'bg-[#d4a853]/20 border-[#d4a853]/50 text-[#855c12] dark:text-[#f4d794]'
                            : 'border-[#d8d0c0] dark:border-[#242c3e] text-[#69635a] dark:text-[#8d94a5]'
                        }`}
                        title="მხოლოდ სრული სიტყვა"
                      >
                        \b
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRule(rule.id)}
                        className="p-1.5 rounded-md text-[#8c5252] dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        aria-label="წაშლა"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#e5dfd3] dark:border-[#1f2636] bg-[#faf8f3] dark:bg-[#080c13]">
          <button
            type="button"
            onClick={onClose}
            className="btn-vip-gold px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
          >
            მზადაა
          </button>
        </div>
      </div>
    </div>
  );
};
