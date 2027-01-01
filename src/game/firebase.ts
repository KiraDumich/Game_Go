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

export type OnlineAuthStatus = 'connected' | 'local';

let anonymousAuthDisabled = false;
let anonymousAuthPromise: Promise<User | null> | null = null;

/**
 * Ленивый анонимный вход в Firebase Auth для записи онлайн-рекордов без окна Google.
 * Вызывается только при сохранении рекорда; если провайдер Anonymous выключен в Firebase Console,
 * запоминает это на текущую сессию и мягко возвращает null для локального сохранения.
 */
export async function ensureAnonymousAuth(): Promise<User | null> {
  if (auth.currentUser) return auth.currentUser;
  if (anonymousAuthDisabled) return null;
  if (anonymousAuthPromise) return anonymousAuthPromise;

  anonymousAuthPromise = signInAnonymously(auth)
    .then((credential) => credential.user)
    .catch((error: unknown) => {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/admin-restricted-operation' || code === 'auth/operation-not-allowed') {
        anonymousAuthDisabled = true;
      }
      return null;
    })
    .finally(() => {
      anonymousAuthPromise = null;
    });

  return anonymousAuthPromise;
}

export function getOnlineAuthStatus(): OnlineAuthStatus {
  return auth.currentUser ? 'connected' : 'local';
}

export function isOnlineSignedIn(): boolean {
  return Boolean(auth.currentUser);
}

export function getCurrentUser(): User | null {
  return auth.currentUser;
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    callback(user);
  });
}
