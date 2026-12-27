import {
  ArrowUpRight,
  Bookmark,
  Clock,
  Film,
  Loader2,
  Search,
  Trash2,
  Tv,
} from 'lucide-react';
import { useState } from 'react';
import { formatUserFacingError } from '../firebase';
import { getUiText } from '../i18n/translations';
import {
  formatTimecode,
  type ChannelInspectResponse,
  type ChannelVideoItem,
  type SavedChannelRecord,
  type StorageMode,
  type UiLanguageCode,
} from '../shared/dubsync';
import { safeFetchJson } from '../utils/safeFetch';

interface ChannelImporterViewProps {
  savedChannels: SavedChannelRecord[];
  storageMode: StorageMode;
  uiLang: UiLanguageCode;
  onSaveChannel: (payload: {
    title: string;
    url: string;
    platform: 'youtube' | 'tiktok' | 'instagram' | 'other';
    videoCount: number;
  }) => Promise<void>;
  onDeleteChannel: (channelId: string) => Promise<void>;
  onOpenVideoInStudio: (videoUrl: string, videoTitle: string) => void;
}

export function ChannelImporterView({
  savedChannels,
  storageMode,
  uiLang,
  onSaveChannel,
  onDeleteChannel,
  onOpenVideoInStudio,
}: ChannelImporterViewProps) {
  const t = getUiText(uiLang);
  const [channelUrl, setChannelUrl] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ChannelInspectResponse | null>(null);
  const [filterText, setFilterText] = useState('');

  const platformLabels: Record<'youtube' | 'tiktok' | 'instagram' | 'other', string> = {
    youtube: 'YouTube',
    tiktok: 'TikTok',
    instagram: 'Instagram',
    other: t.channels.webChannel,
  };

  const runInspect = async (targetUrl: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;
    setInspecting(true);
    setError(null);
    setChannelUrl(trimmed);
    try {
      const data = await safeFetchJson<ChannelInspectResponse>('/api/channel-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, limit: 20 }),
      });
      setResult(data);
    } catch (err) {
      setError(formatUserFacingError(err, uiLang));
      setResult(null);
    } finally {
      setInspecting(false);
    }
  };

  const handleBookmarkCurrent = async () => {
    if (!result) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveChannel({
        title: result.channelTitle,
        url: result.channelUrl,
        platform: result.platform,
        videoCount: result.videos.length,
      });
    } catch (err) {
      setError(formatUserFacingError(err, uiLang));
    } finally {
      setSaving(false);
    }
  };

  const filteredVideos: ChannelVideoItem[] = (result?.videos || []).filter((v) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return v.title.toLowerCase().includes(q) || (v.uploader || '').toLowerCase().includes(q);
  });

  const isAlreadySaved = Boolean(
    result && savedChannels.some((c) => c.url === result.channelUrl),
  );

  return (
    <div className="space-y-6">
      {/* Channel Scanner Panel */}
      <section className="studio-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t.channels.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.channels.subtitle}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runInspect(channelUrl);
          }}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1 min-w-0">
            <Tv className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="url"
              value={channelUrl}
              onChange={(e) => setChannelUrl(e.target.value)}
              placeholder={t.channels.urlPlaceholder}
              disabled={inspecting}
              className="studio-inset w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={inspecting || !channelUrl.trim()}
            className="btn-vip-gold inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-45 shrink-0"
          >
            {inspecting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>{inspecting ? t.channels.scanningBtn : t.channels.scanBtn}</span>
          </button>
        </form>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 break-words">
            {error}
          </div>
        )}
      </section>

      {/* Scanned Channel Video List */}
      {inspecting && (
        <section className="studio-panel rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="h-5 w-56 animate-pulse rounded bg-slate-900/[0.08] dark:bg-white/[0.06]" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-24 animate-pulse rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.04]"
              />
            ))}
          </div>
        </section>
      )}

      {!inspecting && result && (
        <section className="studio-panel overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/10 dark:border-white/[0.07] px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-50">
                {result.channelTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                {platformLabels[result.platform]} · {t.channels.foundVideos} {result.videos.length}{' '}
                {t.common.videos}
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-44">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={t.channels.filterPlaceholder}
                  className="studio-inset w-full rounded-lg py-1.5 pl-8 pr-2.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                />
              </div>

              {storageMode !== 'session' && (
                <button
                  type="button"
                  disabled={saving || isAlreadySaved}
                  onClick={() => void handleBookmarkCurrent()}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Bookmark className="h-3.5 w-3.5 shrink-0" />
                  <span>{isAlreadySaved ? t.channels.savedBadge : t.channels.saveChannelBtn}</span>
                </button>
              )}
            </div>
          </div>

          {filteredVideos.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600 dark:text-slate-400">
              {t.channels.emptyVideos}
            </div>
          ) : (
            <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
              {filteredVideos.map((video) => (
                <div
                  key={video.id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#06080d] flex items-center justify-center">
                      {video.thumbnail ? (
                        <img
                          src={video.thumbnail}
                          alt={video.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Film className="h-5 w-5 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {video.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {video.duration > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-500" />
                            <span>{formatTimecode(video.duration)}</span>
                          </span>
                        )}
                        {video.uploader && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{video.uploader}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenVideoInStudio(video.url, video.title)}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer sm:shrink-0"
                  >
                    <span>{t.channels.openInStudio}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Saved Channels Library */}
      <section className="studio-panel overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-900/10 dark:border-white/[0.07] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t.channels.savedChannelsTitle}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {storageMode === 'session' ? t.channels.savedDescSession : t.channels.savedDescNormal}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
            {savedChannels.length} {t.channels.channelUnit}
          </span>
        </div>

        {savedChannels.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            {t.channels.emptySaved}
          </div>
        ) : (
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
            {savedChannels.map((ch) => (
              <div
                key={ch.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6 hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {ch.title}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-600 dark:text-slate-400">
                    <span>{platformLabels[ch.platform]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {ch.videoCount} {t.common.videos}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ch.storageOrigin === 'cloud' ? t.common.cloud : t.common.local}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void runInspect(ch.url)}
                    className="rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-slate-900 dark:text-slate-100 transition-colors cursor-pointer"
                  >
                    {t.channels.viewVideosBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteChannel(ch.id)}
                    title={t.common.delete}
                    className="rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
