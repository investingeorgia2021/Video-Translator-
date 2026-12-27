import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { formatUserFacingError } from '../firebase';
import { getUiText } from '../i18n/translations';
import type { UiLanguageCode } from '../shared/dubsync';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

function readStoredUiLang(): UiLanguageCode {
  try {
    const saved = localStorage.getItem('dubsync_ui_lang');
    if (saved === 'en' || saved === 'ru' || saved === 'ka') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ka';
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    const lang = readStoredUiLang();
    const readable = formatUserFacingError(error, lang);
    return { hasError: true, message: readable };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('DubSync KA ErrorBoundary:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      const lang = readStoredUiLang();
      const t = getUiText(lang);
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#f6f7fa] dark:bg-[#090b10] p-6 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="studio-panel max-w-lg rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-semibold">{t.errorBoundary.title}</h1>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {this.state.message || t.errorBoundary.fallbackMsg}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="btn-vip-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.errorBoundary.reloadBtn}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
