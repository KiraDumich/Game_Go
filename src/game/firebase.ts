import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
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
  switch (code) {
    case 'auth/popup-blocked':
      return 'Браузер заблокировал всплывающее окно Google. Нажми кнопку ниже или разреши всплывающие окна для сайта.';
    case 'auth/unauthorized-domain':
      return 'Этот адрес сайта ещё не добавлен в разрешённые домены Firebase Authentication.';
    case 'auth/operation-not-allowed':
      return 'Вход через Google отключён в настройках Firebase проекта.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Этот режим браузера не поддерживает всплывающий вход. Открой игру в отдельной вкладке браузера.';
    case 'auth/network-request-failed':
      return 'Нет соединения с серверами Google. Проверь интернет и попробуй снова.';
    default:
      return code
        ? `Не удалось открыть окно входа Google (${code}). Попробуй нажать кнопку ниже или открыть игру в новой вкладке.`
        : 'Не удалось открыть окно входа Google. Попробуй нажать кнопку ниже или открыть игру в новой вкладке.';
  }
}

/** Вход через Google (popup) для записи рекордов в общую онлайн-таблицу. */
export function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (signInInFlight) return signInInFlight;

  const request = signInWithPopup(auth, googleProvider)
    .then((credential): GoogleSignInResult => ({ user: credential.user }))
    .catch((error: unknown): GoogleSignInResult => {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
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

export async function signOutGoogle(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Google sign-out error:', error);
  }
}
