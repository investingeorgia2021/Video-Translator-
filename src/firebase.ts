import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export interface AuthErrorDisplay {
  code: string;
  message: string;
  shouldTryRedirect: boolean;
  shouldSuggestFullTab: boolean;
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

  if (code === 'auth/cancelled-popup-request') {
    return { code, message: '', shouldTryRedirect: false, shouldSuggestFullTab: false, isBenign: true };
  }

  if (code === 'auth/popup-closed-by-user') {
    const message =
      uiLang === 'en'
        ? inIframe
          ? 'Google sign-in window closed before completing. In mobile preview, open the app in a new tab to switch accounts cleanly.'
          : 'Google sign-in window was closed before completing.'
        : uiLang === 'ru'
          ? inIframe
            ? 'Окно входа Google закрылось до завершения. В мобильном предпросмотре откройте приложение в отдельной вкладке.'
            : 'Окно входа Google было закрыто до завершения.'
          : inIframe
            ? 'Google-ის შესვლის ფანჯარა დასრულებამდე დაიხურა. მობილურ პრევიუში სხვა ანგარიშზე გადასასვლელად გახსენით აპი ცალკე ტაბში.'
            : 'Google-ის შესვლის ფანჯარა დასრულებამდე დაიხურა.';
    return {
      code,
      message,
      shouldTryRedirect: false,
      shouldSuggestFullTab: inIframe,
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
          ? 'The browser blocked the Google sign-in popup inside the preview frame. Open the app in a standalone tab to sign in or switch accounts.'
          : 'The browser blocked the Google sign-in popup. Redirecting to Google sign-in...'
        : uiLang === 'ru'
          ? inIframe
            ? 'Браузер заблокировал всплывающее окно Google внутри предпросмотра. Откройте приложение в отдельной вкладке.'
            : 'Браузер заблокировал всплывающее окно Google. Переходим на страницу входа...'
          : inIframe
            ? 'ბრაუზერმა პრევიუ ფანჯარაში დაბლოკა Google-ის ავტორიზაცია. ანგარიშის შესაცვლელად გახსენით აპი ცალკე ტაბში.'
            : 'ბრაუზერმა დაბლოკა Google-ის popup ფანჯარა. მიმდინარეობს პირდაპირი გადამისამართება...';
    return {
      code,
      message,
      shouldTryRedirect: !inIframe,
      shouldSuggestFullTab: inIframe,
      isBenign: false,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    const message =
      uiLang === 'en'
        ? 'This preview domain is not yet authorized in Firebase Auth. Try opening the main app URL or adding the domain in Firebase Console.'
        : uiLang === 'ru'
          ? 'Этот домен предпросмотра не добавлен в Firebase Auth. Откройте основной URL или добавьте домен в Firebase Console.'
          : 'ეს დომენი Firebase Auth-ში ჯერ არ არის დამატებული. გახსენით აპი ცალკე ტაბში ან დაამატეთ დომენი Firebase Console-ში.';
    return { code, message, shouldTryRedirect: false, shouldSuggestFullTab: inIframe, isBenign: false };
  }

  if (code === 'auth/network-request-failed') {
    const message =
      uiLang === 'en'
        ? 'Network error during Google sign-in. Check your connection and try again.'
        : uiLang === 'ru'
          ? 'Сетевая ошибка при входе через Google. Проверьте подключение и повторите.'
          : 'ქსელის შეცდომა Google ავტორიზაციისას. შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.';
    return { code, message, shouldTryRedirect: false, shouldSuggestFullTab: false, isBenign: false };
  }

  const fallback =
    uiLang === 'en'
      ? `Google sign-in failed${code ? ` (${code})` : ''}. ${rawMsg || 'Please try again.'}`
      : uiLang === 'ru'
        ? `Ошибка входа через Google${code ? ` (${code})` : ''}. ${rawMsg || 'Попробуйте снова.'}`
        : `Google ავტორიზაცია ვერ შესრულდა${code ? ` (${code})` : ''}. ${inIframe ? 'სცადეთ ცალკე ტაბში გახსნა.' : 'სცადეთ თავიდან.'}`;

  return {
    code: code || 'auth/unknown',
    message: fallback,
    shouldTryRedirect: false,
    shouldSuggestFullTab: inIframe,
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
