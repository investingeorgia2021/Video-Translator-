import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  inMemoryPersistence,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let persistencePromise: Promise<'local' | 'session' | 'memory'> | null = null;

/**
 * Ensures Firebase Auth picks the strongest storage persistence available in the current browser/iframe.
 * Prevents immediate popup/session failures when third-party storage or IndexedDB is blocked in preview iframes.
 */
export function ensureAuthPersistence(): Promise<'local' | 'session' | 'memory'> {
  if (persistencePromise) return persistencePromise;
  persistencePromise = (async () => {
    try {
      await setPersistence(auth, browserLocalPersistence);
      return 'local';
    } catch {
      try {
        await setPersistence(auth, browserSessionPersistence);
        return 'session';
      } catch {
        try {
          await setPersistence(auth, inMemoryPersistence);
        } catch {
          // ignore — Firebase will keep default fallback
        }
        return 'memory';
      }
    }
  })();
  return persistencePromise;
}

void ensureAuthPersistence();

export function createGoogleAccountPickerProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getCurrentOriginHost(): string {
  try {
    return window.location.hostname || '';
  } catch {
    return '';
  }
}

export function buildStandaloneAuthUrl(): string {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('auth', 'signin');
    return url.toString();
  } catch {
    return typeof window !== 'undefined' ? window.location.href : '#';
  }
}

export interface AuthErrorDisplay {
  code: string;
  message: string;
  shouldTryRedirect: boolean;
  shouldSuggestFullTab: boolean;
  showRedirectFallback: boolean;
  showOriginCopy: boolean;
  originHost: string;
  isBenign: boolean;
}

export function describeFirebaseAuthError(
  error: unknown,
  uiLang: 'ka' | 'en' | 'ru' = 'ka',
  inIframe = isInsideIframe(),
): AuthErrorDisplay {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  const rawMsg =
    error instanceof Error ? error.message : typeof errObj?.message === 'string' ? errObj.message : '';
  const originHost = getCurrentOriginHost();

  if (code === 'auth/cancelled-popup-request') {
    return {
      code,
      message: '',
      shouldTryRedirect: false,
      shouldSuggestFullTab: false,
      showRedirectFallback: false,
      showOriginCopy: false,
      originHost,
      isBenign: true,
    };
  }

  if (code === 'auth/popup-closed-by-user') {
    const message =
      uiLang === 'en'
        ? inIframe
          ? 'The Google sign-in popup closed before finishing. Preview iframes frequently block Google popups — open the app in a standalone tab to sign in cleanly.'
          : 'Google sign-in window closed before completing. Try again or use Redirect sign-in.'
        : uiLang === 'ru'
          ? inIframe
            ? 'Окно входа Google закрылось до завершения. Фрейм предпросмотра часто блокирует popup-окна — откройте приложение в отдельной вкладке.'
            : 'Окно входа Google закрылось до завершения. Повторите попытку или используйте вход через Redirect.'
          : inIframe
            ? 'Google-ის შესვლის ფანჯარა დასრულებამდე დაიხურა. AI Studio-ის პრევიუში ბრაუზერი ხშირად ბლოკავს popup ფანჯარას — გახსენით აპი ცალკე ტაბში.'
            : 'Google-ის შესვლის ფანჯარა დასრულებამდე დაიხურა. სცადეთ თავიდან ან გამოიყენეთ Redirect შესვლა.';
    return {
      code,
      message,
      shouldTryRedirect: false,
      shouldSuggestFullTab: inIframe,
      showRedirectFallback: !inIframe,
      showOriginCopy: inIframe,
      originHost,
      isBenign: !inIframe,
    };
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported'
  ) {
    const message =
      uiLang === 'en'
        ? inIframe
          ? 'The browser blocked the Google sign-in popup inside the preview frame. Open the app in a standalone tab or use Redirect sign-in there.'
          : 'The browser blocked the Google sign-in popup. Redirecting to Google sign-in...'
        : uiLang === 'ru'
          ? inIframe
            ? 'Браузер заблокировал всплывающее окно Google внутри предпросмотра. Откройте приложение в отдельной вкладке.'
            : 'Браузер заблокировал всплывающее окно Google. Переходим на страницу входа...'
          : inIframe
            ? 'ბრაუზერმა პრევიუ ფანჯარაში დაბლოკა Google-ის popup ავტორიზაცია. გახსენით აპი ცალკე ტაბში და შედით Popup ან Redirect რეჟიმით.'
            : 'ბრაუზერმა დაბლოკა Google-ის popup ფანჯარა. მიმდინარეობს Redirect გადამისამართება...';
    return {
      code,
      message,
      shouldTryRedirect: !inIframe,
      shouldSuggestFullTab: inIframe,
      showRedirectFallback: !inIframe,
      showOriginCopy: false,
      originHost,
      isBenign: false,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    const message =
      uiLang === 'en'
        ? `This domain (${originHost || 'preview'}) is not yet in Firebase Auth Authorized domains. Copy the domain and add it in Firebase Console → Authentication → Settings.`
        : uiLang === 'ru'
          ? `Этот домен (${originHost || 'preview'}) не добавлен в Firebase Auth (Authorized domains). Скопируйте домен и добавьте его в Firebase Console → Authentication → Settings.`
          : `ეს დომენი (${originHost || 'პრევიუ'}) ჯერ არ არის დამატებული Firebase Auth-ის Authorized domains სიაში. დააკოპირეთ დომენი და დაამატეთ Firebase Console-ში.`;
    return {
      code,
      message,
      shouldTryRedirect: false,
      shouldSuggestFullTab: inIframe,
      showRedirectFallback: false,
      showOriginCopy: true,
      originHost,
      isBenign: false,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    const message =
      uiLang === 'en'
        ? 'Google sign-in provider is disabled in Firebase Console. Enable Google under Authentication → Sign-in method.'
        : uiLang === 'ru'
          ? 'Вход через Google отключён в Firebase Console. Включите его в Authentication → Sign-in method.'
          : 'Google ავტორიზაცია გამორთულია Firebase Console-ში. ჩართეთ Google პროვაიდერი Authentication → Sign-in method განყოფილებაში.';
    return {
      code,
      message,
      shouldTryRedirect: false,
      shouldSuggestFullTab: false,
      showRedirectFallback: false,
      showOriginCopy: false,
      originHost,
      isBenign: false,
    };
  }

  if (code === 'auth/network-request-failed') {
    const message =
      uiLang === 'en'
        ? 'Network error during Google sign-in. Check your connection and try again.'
        : uiLang === 'ru'
          ? 'Сетевая ошибка при входе через Google. Проверьте подключение и повторите.'
          : 'ქსელის შეცდომა Google ავტორიზაციისას. შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.';
    return {
      code,
      message,
      shouldTryRedirect: false,
      shouldSuggestFullTab: false,
      showRedirectFallback: !inIframe,
      showOriginCopy: false,
      originHost,
      isBenign: false,
    };
  }

  const fallback =
    uiLang === 'en'
      ? `Google sign-in failed${code ? ` (${code})` : ''}. ${rawMsg || (inIframe ? 'Open in a standalone tab or try Redirect.' : 'Please try again or use Redirect.')}`
      : uiLang === 'ru'
        ? `Ошибка входа через Google${code ? ` (${code})` : ''}. ${rawMsg || (inIframe ? 'Откройте в отдельной вкладке.' : 'Попробуйте снова или выберите Redirect.')}`
        : `Google ავტორიზაცია ვერ შესრულდა${code ? ` (${code})` : ''}. ${inIframe ? 'გახსენით აპი ცალკე ტაბში ან შეამოწმეთ დომენი.' : 'სცადეთ თავიდან ან გამოიყენეთ Redirect შესვლა.'}`;

  return {
    code: code || 'auth/unknown',
    message: fallback,
    shouldTryRedirect: false,
    shouldSuggestFullTab: inIframe,
    showRedirectFallback: !inIframe,
    showOriginCopy: Boolean(originHost),
    originHost,
    isBenign: false,
  };
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'investingeorgia2021@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatUserFacingError(
  error: unknown,
  uiLang: 'ka' | 'en' | 'ru' = 'ka',
): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  let inner = raw;
  if (raw.trim().startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        inner = parsed.error;
      }
    } catch {
      // keep raw
    }
  }

  const lower = inner.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    if (uiLang === 'en') return 'Access denied for this cloud operation. Please sign in with an authorized account.';
    if (uiLang === 'ru') return 'Нет прав для этой облачной операции. Войдите в авторизованный аккаунт.';
    return 'ამ ღრუბლოვან ოპერაციაზე წვდომა შეზღუდულია. გთხოვთ შეამოწმოთ ავტორიზაცია.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    if (uiLang === 'en') return 'Cloud service is temporarily unreachable. Check your internet connection.';
    if (uiLang === 'ru') return 'Облачный сервис временно недоступен. Проверьте подключение к интернету.';
    return 'ღრუბლოვან სერვისთან კავშირი დროებით შეფერხებულია. შეამოწმეთ ინტერნეტი.';
  }

  if (!inner.trim()) {
    if (uiLang === 'en') return 'An unexpected error occurred. Please try again.';
    if (uiLang === 'ru') return 'Произошла непредвиденная ошибка. Попробуйте снова.';
    return 'მოულოდნელი შეცდომა დაფიქსირდა. სცადეთ თავიდან.';
  }
  return inner;
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase კონფიგურაციის შეცდომა: კლიენტი ოფლაინ რეჟიმშია.');
    }
  }
}

void testConnection();
