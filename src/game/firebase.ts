import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Если popup закрылся быстрее 1.2 с, скорее всего его заблокировал браузер/iframe, а не сам игрок
const FAST_POPUP_CLOSE_MS = 1200;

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

/**
 * Единый обработчик ошибок Firestore с контекстом авторизации и пути документа.
 */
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

/** Проверка подключения к Firestore при старте приложения. */
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

let lastRedirectAuthError: string | undefined;

export function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getLastRedirectAuthError(): string | undefined {
  return lastRedirectAuthError;
}

export function clearLastRedirectAuthError(): void {
  lastRedirectAuthError = undefined;
}

export function getCurrentUser(): User | null {
  return auth.currentUser;
}

export function isVerifiedSignedIn(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export type GoogleSignInResult = {
  user: User | null;
  cancelled?: boolean;
  errorCode?: string;
  errorMessage?: string;
};

let signInInFlight: Promise<GoogleSignInResult> | null = null;

function describeGoogleAuthError(code: string | undefined): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  switch (code) {
    case 'auth/popup-blocked':
      return 'Браузер заблокировал всплывающее окно Google. Разреши всплывающие окна или нажми кнопку входа в этой вкладке.';
    case 'auth/unauthorized-domain':
      return host
        ? `Домен «${host}» не добавлен в разрешённые домены Firebase Authentication (Firebase Console → Authentication → Settings → Authorized domains).`
        : 'Этот адрес сайта ещё не добавлен в разрешённые домены Firebase Authentication.';
    case 'auth/operation-not-allowed':
      return 'Вход через Google отключён в настройках Firebase проекта.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Этот браузер не поддерживает всплывающий вход. Попробуй войти в этой вкладке или открой игру в обычном браузере.';
    case 'auth/network-request-failed':
      return 'Нет соединения с серверами Google. Проверь интернет и попробуй снова.';
    case 'auth/popup-closed-by-user':
      return isRunningInIframe()
        ? 'Окно Google сразу закрылось — встроенный просмотр или браузер заблокировал popup. Открой игру в отдельной вкладке или разреши всплывающие окна.'
        : 'Окно Google сразу закрылось. Попробуй «ВОЙТИ В ЭТОЙ ВКЛАДКЕ» ниже или разреши всплывающие окна.';
    default:
      return code
        ? `Не удалось выполнить вход через Google (${code}). Попробуй снова или используй вход в этой вкладке.`
        : 'Не удалось открыть окно входа Google. Попробуй снова или открой игру в отдельной вкладке.';
  }
}

// Завершаем редиректный вход, если пользователь вернулся со страницы Google в обычном браузере
void getRedirectResult(auth).catch((error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  if (code) {
    console.error('Google redirect sign-in error:', error);
    lastRedirectAuthError = describeGoogleAuthError(code);
  }
});

/** Вход через Google (popup) для записи рекордов в общую онлайн-таблицу. */
export function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (signInInFlight) return signInInFlight;

  const startedAt = Date.now();
  const request = signInWithPopup(auth, googleProvider)
    .then((credential): GoogleSignInResult => {
      clearLastRedirectAuthError();
      return { user: credential.user };
    })
    .catch((error: unknown): GoogleSignInResult => {
      const code = (error as { code?: string } | null)?.code;
      const elapsedMs = Date.now() - startedAt;

      if (code === 'auth/cancelled-popup-request') {
        return { user: null, cancelled: true, errorCode: code };
      }
      if (code === 'auth/popup-closed-by-user' && elapsedMs >= FAST_POPUP_CLOSE_MS) {
        return { user: null, cancelled: true, errorCode: code };
      }

      console.error('Google sign-in error:', error);
      return {
        user: null,
        errorCode: code,
        errorMessage: describeGoogleAuthError(code),
      };
    })
    .finally(() => {
      signInInFlight = null;
    });

  signInInFlight = request;
  return request;
}

/**
 * Резервный вход через редирект в текущей вкладке — используется только вне iframe,
 * когда мобильный браузер или блокировщик полностью запрещает всплывающие окна.
 */
export async function signInWithGoogleRedirect(): Promise<GoogleSignInResult> {
  if (isRunningInIframe()) {
    return {
      user: null,
      errorCode: 'auth/operation-not-supported-in-this-environment',
      errorMessage: 'Вход в этой вкладке недоступен во встроенном окне. Открой игру в отдельной вкладке браузера.',
    };
  }
  try {
    clearLastRedirectAuthError();
    await signInWithRedirect(auth, googleProvider);
    return { user: null };
  } catch (error: unknown) {
    const code = (error as { code?: string } | null)?.code;
    console.error('Google redirect start error:', error);
    return {
      user: null,
      errorCode: code,
      errorMessage: describeGoogleAuthError(code),
    };
  }
}

export async function signOutGoogle(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Google sign-out error:', error);
  }
}
