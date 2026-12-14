import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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

export type OnlineAuthStatus = 'connecting' | 'connected' | 'disabled' | 'error';

let authStatus: OnlineAuthStatus = 'connecting';
let anonymousSignInInFlight: Promise<User | null> | null = null;
const statusListeners = new Set<() => void>();

function setAuthStatus(next: OnlineAuthStatus): void {
  if (authStatus === next) return;
  authStatus = next;
  for (const listener of statusListeners) {
    listener();
  }
}

export function getOnlineAuthStatus(): OnlineAuthStatus {
  if (auth.currentUser) return 'connected';
  return authStatus;
}

export function isOnlineSignedIn(): boolean {
  return Boolean(auth.currentUser);
}

export function getCurrentUser(): User | null {
  return auth.currentUser;
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  const unsubAuth = onAuthStateChanged(auth, (user) => {
    if (user) {
      setAuthStatus('connected');
    }
    callback(user);
  });
  const statusCb = () => callback(auth.currentUser);
  statusListeners.add(statusCb);
  return () => {
    unsubAuth();
    statusListeners.delete(statusCb);
  };
}

/**
 * Автоматический анонимный вход Firebase без всплывающих окон и аккаунта Google.
 * Повторно использует сохранённую сессию браузера, если она уже активна.
 */
export function ensureAnonymousSignIn(): Promise<User | null> {
  if (auth.currentUser) {
    setAuthStatus('connected');
    return Promise.resolve(auth.currentUser);
  }
  if (anonymousSignInInFlight) return anonymousSignInInFlight;

  setAuthStatus('connecting');
  const request = (async (): Promise<User | null> => {
    try {
      await auth.authStateReady();
      if (auth.currentUser) {
        setAuthStatus('connected');
        return auth.currentUser;
      }
      const credential = await signInAnonymously(auth);
      setAuthStatus('connected');
      return credential.user;
    } catch (error: unknown) {
      const code = (error as { code?: string } | null)?.code;
      console.error('Firebase anonymous sign-in error:', error);
      if (code === 'auth/admin-restricted-operation' || code === 'auth/operation-not-allowed') {
        setAuthStatus('disabled');
      } else {
        setAuthStatus('error');
      }
      return null;
    } finally {
      anonymousSignInInFlight = null;
    }
  })();

  anonymousSignInInFlight = request;
  return request;
}
