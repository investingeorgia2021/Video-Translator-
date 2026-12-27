import {
  ArrowUpRight,
  Cloud,
  Download,
  FolderKanban,
  HardDrive,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { getUiText } from '../i18n/translations';
import {
  formatTimecode,
  segmentsToSrt,
  type SavedProjectRecord,
  type StorageMode,
  type UiLanguageCode,
} from '../shared/dubsync';

interface ProjectsArchiveViewProps {
  projects: SavedProjectRecord[];
  storageMode: StorageMode;
  loading: boolean;
  uiLang: UiLanguageCode;
  onOpenProject: (project: SavedProjectRecord) => void;
  onDeleteProject: (project: SavedProjectRecord) => Promise<void>;
  onStartNewProject: () => void;
  onClearLocalStorage: () => void;
}

export function ProjectsArchiveView({
  projects,
  storageMode,
  loading,
  uiLang,
  onOpenProject,
  onDeleteProject,
  onStartNewProject,
  onClearLocalStorage,
}: ProjectsArchiveViewProps) {
  const t = getUiText(uiLang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'ready' | 'completed'>('all');

  const statusLabels: Record<'draft' | 'ready' | 'completed', string> = {
    draft: t.projects.statusDraft,
    ready: t.projects.statusReady,
    completed: t.projects.statusCompleted,
  };

  const locale = uiLang === 'en' ? 'en-US' : uiLang === 'ru' ? 'ru-RU' : 'ka-GE';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.sourceName.toLowerCase().includes(q) ||
        p.sourceUrl.toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  const hasLocalProjects = projects.some((p) => p.storageOrigin === 'local');

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="studio-panel overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-900/10 dark:border-white/[0.07] px-5 py-5 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {t.projects.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {storageMode === 'cloud'
                ? t.projects.descCloud
                : storageMode === 'local'
                  ? t.projects.descLocal
                  : t.projects.descSession}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasLocalProjects && (
              <button
                type="button"
                onClick={onClearLocalStorage}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.projects.clearLocal}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onStartNewProject}
              className="btn-vip-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.projects.newProject}</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/80 dark:bg-[#090d16] px-5 py-3 sm:px-6">
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.projects.searchPlaceholder}
                className="studio-inset w-full rounded-lg py-1.5 pl-8 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: `${t.common.all} (${projects.length})` },
                  { id: 'completed', label: t.projects.statusCompleted },
                  { id: 'ready', label: t.projects.statusReady },
                  { id: 'draft', label: t.projects.statusDraft },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                      : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {t.common.shown} {filtered.length} / {projects.length}
          </span>
        </div>

        {/* Project List */}
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-16 animate-pulse rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.04]"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] text-slate-500">
              <FolderKanban className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-800 dark:text-slate-200">
              {t.projects.emptyTitle}
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-600 dark:text-slate-400">
              {t.projects.emptyDesc}
            </p>
            <button
              type="button"
              onClick={onStartNewProject}
              className="btn-vip-gold mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.projects.goToStudio}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
            {filtered.map((proj) => {
              const dateStr = new Date(proj.updatedAtMs).toLocaleDateString(locale, {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={proj.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {proj.title}
                      </span>
                      <span className="text-slate-500" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          proj.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : proj.status === 'ready'
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {statusLabels[proj.status]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>
                        {proj.segmentCount} {t.common.segments}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimecode(proj.duration)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {proj.speakerChannels.length} {t.projects.speakerChannels}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        {proj.storageOrigin === 'cloud' ? (
                          <Cloud className="h-3 w-3 text-slate-900 dark:text-slate-100" />
                        ) : (
                          <HardDrive className="h-3 w-3 text-slate-600 dark:text-slate-400" />
                        )}
                        <span>
                          {proj.storageOrigin === 'cloud' ? t.common.cloud : t.common.local}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{dateStr}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 max-w-full sm:shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer"
                    >
                      <span>{t.common.open}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${proj.id}_segments.json`,
                          JSON.stringify(
                            {
                              title: proj.title,
                              duration: proj.duration,
                              segments: proj.segments,
                            },
                            null,
                            2,
                          ),
                          'application/json;charset=utf-8',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                      title="JSON"
                    >
                      <Download className="h-3 w-3" />
                      <span>JSON</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${proj.id}_subtitles.srt`,
                          segmentsToSrt(proj.segments),
                          'text/plain;charset=utf-8',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                      title="SRT"
                    >
                      <Download className="h-3 w-3" />
                      <span>SRT</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteProject(proj)}
                      className="rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      title={t.common.delete}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
