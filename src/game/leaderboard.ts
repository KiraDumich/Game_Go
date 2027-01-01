import { doc, onSnapshot, runTransaction, serverTimestamp, type DocumentData } from 'firebase/firestore';
import {
  db,
  ensureAnonymousAuth,
  getCurrentUser,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { LEVELS } from './levels';

/**
 * Хранение ника игрока (до 10 символов) и общей онлайн-таблицы рекордов
 * (строго топ-3 на каждый уровень, без возможности сброса) в Firebase Firestore
 * с локальным кэшем для мгновенного отображения.
 */

export const MAX_NICKNAME_LENGTH = 10;
export const TOP_RECORDS_LIMIT = 3;
export const DEFAULT_NICKNAME = 'Гонщик';

const LEVEL_COUNT = LEVELS.length;
const SLOT_COLLECTION = 'leaderboardSlots';
const MAX_CAR_NAME_LENGTH = 32;
const MIN_VALID_TIME_MS = 5000;
const MAX_VALID_TIME_MS = 3600000;

const NICKNAME_STORAGE_KEY = 'pixel-racing-nickname';
const LEADERBOARD_CACHE_KEY = 'pixel-racing-online-cache-v1';
const LOCAL_LEADERBOARD_KEY = 'pixel-racing-local-top3-v1';

export type LeaderboardEntry = {
  nickname: string;
  timeMs: number;
  carName: string;
};

type StoredLeaderboard = Record<string, LeaderboardEntry[]>;

export type OnlineSubmitStatus = 'saved' | 'saved-local' | 'not-top3' | 'invalid-time' | 'error';

export type RecordResult = {
  status: OnlineSubmitStatus;
  rank: number | null; // 1, 2 или 3, если результат попадает в топ-3; иначе null
  entries: LeaderboardEntry[];
  bestTimeMs: number | undefined;
};

const onlineSlots: Record<string, LeaderboardEntry | null> = {};
let onlineSnapshotCount = 0;
let syncStarted = false;
const updateListeners = new Set<() => void>();

/** Формирует фиксированный ID слота: level_0_place_1 .. level_2_place_3. */
function slotDocId(levelIndex: number, place: number): string {
  return `level_${levelIndex}_place_${place}`;
}

/** Обрезает пробелы по краям и ограничивает ник ровно до 10 символов. */
export function sanitizeNickname(raw: string): string {
  return raw.trim().slice(0, MAX_NICKNAME_LENGTH);
}

function sanitizeCarName(raw: string): string {
  const clean = raw.trim().slice(0, MAX_CAR_NAME_LENGTH);
  return clean.length > 0 ? clean : 'Машина';
}

export function loadNickname(): string | null {
  try {
    const saved = localStorage.getItem(NICKNAME_STORAGE_KEY);
    if (!saved) return null;
    const clean = sanitizeNickname(saved);
    return clean.length > 0 ? clean : null;
  } catch {
    return null;
  }
}

export function saveNickname(raw: string): string {
  const clean = sanitizeNickname(raw) || DEFAULT_NICKNAME;
  try {
    localStorage.setItem(NICKNAME_STORAGE_KEY, clean);
  } catch {
    // без localStorage ник сохранится только в текущей сессии
  }
  return clean;
}

function parseSlotEntry(data: DocumentData | undefined): LeaderboardEntry | null {
  if (!data || typeof data !== 'object') return null;
  if (typeof data.nickname !== 'string' || typeof data.timeMs !== 'number') return null;
  if (!Number.isFinite(data.timeMs) || data.timeMs < MIN_VALID_TIME_MS || data.timeMs > MAX_VALID_TIME_MS) {
    return null;
  }
  const nickname = sanitizeNickname(data.nickname) || DEFAULT_NICKNAME;
  const carName = typeof data.carName === 'string' ? sanitizeCarName(data.carName) : 'Машина';
  return { nickname, timeMs: Math.round(data.timeMs), carName };
}

function normalizeEntries(raw: unknown): LeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: LeaderboardEntry[] = [];
  for (const item of raw) {
    const parsed = parseSlotEntry(item as DocumentData | undefined);
    if (parsed) valid.push(parsed);
  }
  valid.sort((a, b) => a.timeMs - b.timeMs);
  return valid.slice(0, TOP_RECORDS_LIMIT);
}

function loadStoredBoard(storageKey: string): StoredLeaderboard {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: StoredLeaderboard = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      result[key] = normalizeEntries(value);
    }
    return result;
  } catch {
    return {};
  }
}

function saveStoredBoard(storageKey: string, data: StoredLeaderboard): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    // игнорируем недоступный localStorage
  }
}

function loadCachedBoard(): StoredLeaderboard {
  return loadStoredBoard(LEADERBOARD_CACHE_KEY);
}

function saveCachedBoard(data: StoredLeaderboard): void {
  saveStoredBoard(LEADERBOARD_CACHE_KEY, data);
}

let memoryLocalBoard: StoredLeaderboard = loadStoredBoard(LOCAL_LEADERBOARD_KEY);

function mergeTopEntries(first: LeaderboardEntry[], second: LeaderboardEntry[]): LeaderboardEntry[] {
  const seen = new Set<string>();
  const combined: LeaderboardEntry[] = [];
  for (const entry of [...first, ...second]) {
    const key = `${entry.nickname}|${entry.timeMs}|${entry.carName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(entry);
  }
  combined.sort((a, b) => a.timeMs - b.timeMs);
  return combined.slice(0, TOP_RECORDS_LIMIT);
}

function saveLocalLevelResult(levelIndex: number, newEntry: LeaderboardEntry): RecordResult {
  const currentMerged = getLevelLeaderboard(levelIndex);
  const { targetSlots, insertedRank } = computeImprovedSlots(
    [currentMerged[0] ?? null, currentMerged[1] ?? null, currentMerged[2] ?? null],
    newEntry,
  );

  if (insertedRank === null) {
    return {
      status: 'not-top3',
      rank: null,
      entries: currentMerged,
      bestTimeMs: currentMerged[0]?.timeMs,
    };
  }

  const key = String(levelIndex);
  const storedLocal = loadStoredBoard(LOCAL_LEADERBOARD_KEY);
  const baseLocal = mergeTopEntries(storedLocal[key] ?? [], memoryLocalBoard[key] ?? []);
  const nextLocal = mergeTopEntries(baseLocal, [newEntry]);
  memoryLocalBoard = { ...storedLocal, ...memoryLocalBoard, [key]: nextLocal };
  saveStoredBoard(LOCAL_LEADERBOARD_KEY, memoryLocalBoard);
  notifyListeners();

  const finalEntries = targetSlots.filter((entry): entry is LeaderboardEntry => entry !== null);
  return {
    status: 'saved-local',
    rank: insertedRank,
    entries: finalEntries,
    bestTimeMs: finalEntries[0]?.timeMs,
  };
}

function buildBoardFromOnlineSlots(): StoredLeaderboard {
  const board: StoredLeaderboard = {};
  for (let level = 0; level < LEVEL_COUNT; level++) {
    const entries: LeaderboardEntry[] = [];
    for (let place = 1; place <= TOP_RECORDS_LIMIT; place++) {
      const entry = onlineSlots[slotDocId(level, place)];
      if (entry) entries.push(entry);
    }
    entries.sort((a, b) => a.timeMs - b.timeMs);
    board[String(level)] = entries.slice(0, TOP_RECORDS_LIMIT);
  }
  return board;
}

function notifyListeners(): void {
  for (const listener of updateListeners) {
    listener();
  }
}

/**
 * Запускает подписку в реальном времени на все 9 слотов общей онлайн-таблицы (топ-3 × 3 уровня).
 */
export function startOnlineLeaderboardSync(): void {
  if (syncStarted) return;
  syncStarted = true;

  for (let level = 0; level < LEVEL_COUNT; level++) {
    for (let place = 1; place <= TOP_RECORDS_LIMIT; place++) {
      const id = slotDocId(level, place);
      const path = `${SLOT_COLLECTION}/${id}`;
      onSnapshot(
        doc(db, SLOT_COLLECTION, id),
        (snapshot) => {
          onlineSlots[id] = snapshot.exists() ? parseSlotEntry(snapshot.data()) : null;
          onlineSnapshotCount += 1;
          saveCachedBoard(buildBoardFromOnlineSlots());
          notifyListeners();
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, path);
          } catch {
            // ошибка уже залогирована в handleFirestoreError; игра продолжает работу с кэшем
          }
        },
      );
    }
  }

  // Подписка на публичные слоты Firestore работает без авторизации; запись идёт в облако при активной сессии и локально в браузер.
}

/** Подписка UI на обновления таблицы рекордов в реальном времени. */
export function subscribeLeaderboardUpdates(callback: () => void): () => void {
  updateListeners.add(callback);
  return () => {
    updateListeners.delete(callback);
  };
}

/** Возвращает не более 3 лучших результатов уровня (онлайн-слоты Firestore + локальные рекорды браузера). */
export function getLevelLeaderboard(levelIndex: number): LeaderboardEntry[] {
  let onlineEntries: LeaderboardEntry[];
  if (onlineSnapshotCount > 0) {
    onlineEntries = [];
    for (let place = 1; place <= TOP_RECORDS_LIMIT; place++) {
      const entry = onlineSlots[slotDocId(levelIndex, place)];
      if (entry) onlineEntries.push(entry);
    }
    onlineEntries.sort((a, b) => a.timeMs - b.timeMs);
    onlineEntries = onlineEntries.slice(0, TOP_RECORDS_LIMIT);
  } else {
    const cached = loadCachedBoard();
    onlineEntries = normalizeEntries(cached[String(levelIndex)]);
  }

  const key = String(levelIndex);
  const localEntries = mergeTopEntries(loadStoredBoard(LOCAL_LEADERBOARD_KEY)[key] ?? [], memoryLocalBoard[key] ?? []);
  return mergeTopEntries(onlineEntries, localEntries);
}

/** Лучшее онлайн-время (#1) для указанного уровня или undefined, если рекордов ещё нет. */
export function getLevelBestTime(levelIndex: number): number | undefined {
  return getLevelLeaderboard(levelIndex)[0]?.timeMs;
}

/**
 * Вычисляет целевые 3 слота так, чтобы каждый обновляемый слот был строго быстрее прежнего
 * (защита от ничьих до миллисекунды, совместимая с правилом incoming().timeMs < existing().timeMs).
 */
function computeImprovedSlots(
  existingSlots: Array<LeaderboardEntry | null>,
  newEntry: LeaderboardEntry,
): { targetSlots: Array<LeaderboardEntry | null>; insertedRank: number | null } {
  const existingList = existingSlots.filter((entry): entry is LeaderboardEntry => entry !== null);
  const combined = [...existingList, newEntry].sort((a, b) => a.timeMs - b.timeMs);
  const top3 = combined.slice(0, TOP_RECORDS_LIMIT);
  const insertedIndex = top3.indexOf(newEntry);

  if (insertedIndex < 0) {
    return { targetSlots: existingSlots, insertedRank: null };
  }

  // Строим целевые слоты: если время в слоте равно существующему, оставляем старую запись в этом слоте,
  // а сдвигаемую запись с тем же временем переносим ниже (где существующее время строго больше или пусто).
  const pool = [...top3];
  const targetSlots: Array<LeaderboardEntry | null> = [null, null, null];

  for (let i = 0; i < TOP_RECORDS_LIMIT; i++) {
    const prev = existingSlots[i];
    const bestAvailable = pool[0];
    if (!bestAvailable) break;

    if (prev && bestAvailable.timeMs === prev.timeMs) {
      const prevIdx = pool.indexOf(prev);
      if (prevIdx >= 0) {
        targetSlots[i] = prev;
        pool.splice(prevIdx, 1);
        continue;
      }
    }
    targetSlots[i] = bestAvailable;
    pool.shift();
  }

  const finalRankIndex = targetSlots.indexOf(newEntry);
  return {
    targetSlots,
    insertedRank: finalRankIndex >= 0 ? finalRankIndex + 1 : null,
  };
}

/**
 * Отправляет результат заезда в общую онлайн-таблицу Firestore (атомарная транзакция по 3 слотам).
 * Хранятся строго первые 3 места; удаление или ухудшение рекордов запрещено правилами безопасности.
 */
export async function submitOnlineLevelResult(
  levelIndex: number,
  rawNickname: string,
  timeMs: number,
  rawCarName: string,
): Promise<RecordResult> {
  const nickname = sanitizeNickname(rawNickname) || DEFAULT_NICKNAME;
  const carName = sanitizeCarName(rawCarName);
  const roundedTime = Math.round(timeMs);

  if (levelIndex < 0 || levelIndex >= LEVEL_COUNT || roundedTime < MIN_VALID_TIME_MS || roundedTime > MAX_VALID_TIME_MS) {
    const current = getLevelLeaderboard(levelIndex);
    return {
      status: 'invalid-time',
      rank: null,
      entries: current,
      bestTimeMs: current[0]?.timeMs,
    };
  }

  const newEntry: LeaderboardEntry = { nickname, timeMs: roundedTime, carName };

  // Если онлайн-снимок уже загружен и время заведомо слабее 3-го места, не запускаем лишнюю авторизацию и запись
  if (onlineSnapshotCount > 0) {
    const knownOnline: LeaderboardEntry[] = [];
    for (let place = 1; place <= TOP_RECORDS_LIMIT; place++) {
      const entry = onlineSlots[slotDocId(levelIndex, place)];
      if (entry) knownOnline.push(entry);
    }
    knownOnline.sort((a, b) => a.timeMs - b.timeMs);
    if (knownOnline.length >= TOP_RECORDS_LIMIT && roundedTime >= knownOnline[TOP_RECORDS_LIMIT - 1]!.timeMs) {
      return saveLocalLevelResult(levelIndex, newEntry);
    }
  }

  // Пробуем получить активную сессию (включая ленивый Anonymous Auth); если выключен — сохраняем локально в Топ-3
  const user = getCurrentUser() ?? (await ensureAnonymousAuth());
  if (!user) {
    return saveLocalLevelResult(levelIndex, newEntry);
  }

  const uid = user.uid;
  const slotRefs = [1, 2, 3].map((place) => doc(db, SLOT_COLLECTION, slotDocId(levelIndex, place)));
  const txPath = `${SLOT_COLLECTION}/level_${levelIndex}_place_1..3`;

  try {
    const txResult = await runTransaction(db, async (transaction) => {
      const snaps = await Promise.all(slotRefs.map((ref) => transaction.get(ref)));
      const existingSlots = snaps.map((snap) => (snap.exists() ? parseSlotEntry(snap.data()) : null));

      const { targetSlots, insertedRank } = computeImprovedSlots(existingSlots, newEntry);
      if (insertedRank === null) {
        const currentEntries = existingSlots.filter((entry): entry is LeaderboardEntry => entry !== null);
        return {
          status: 'not-top3' as const,
          rank: null,
          entries: currentEntries,
          bestTimeMs: currentEntries[0]?.timeMs,
        };
      }

      for (let i = 0; i < TOP_RECORDS_LIMIT; i++) {
        const target = targetSlots[i];
        const prev = existingSlots[i];
        if (!target) continue;

        const isCreate = prev === null;
        const isStrictImprovement = prev !== null && target.timeMs < prev.timeMs;
        if (!isCreate && !isStrictImprovement) continue;

        transaction.set(slotRefs[i]!, {
          levelIndex,
          place: i + 1,
          nickname: target.nickname,
          timeMs: target.timeMs,
          carName: target.carName,
          updatedByUid: uid,
          updatedAt: serverTimestamp(),
          isPublic: true,
        });
      }

      const finalEntries = targetSlots.filter((entry): entry is LeaderboardEntry => entry !== null);
      return {
        status: 'saved' as const,
        rank: insertedRank,
        entries: finalEntries,
        bestTimeMs: finalEntries[0]?.timeMs,
      };
    });

    // Сразу обновляем локальный кэш, не дожидаясь следующего snapshot
    for (let i = 0; i < TOP_RECORDS_LIMIT; i++) {
      onlineSlots[slotDocId(levelIndex, i + 1)] = txResult.entries[i] ?? null;
    }
    onlineSnapshotCount += 1;
    saveCachedBoard(buildBoardFromOnlineSlots());
    notifyListeners();

    return txResult;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, txPath);
    } catch {
      // ошибка залогирована в формате FirestoreErrorInfo; сохраняем рекорд локально, чтобы результат не потерялся
    }
    return saveLocalLevelResult(levelIndex, newEntry);
  }
}

/** Форматирует миллисекунды в вид М:СС.д (например, 0:28.4). */
export function formatTime(ms: number | undefined): string {
  if (ms === undefined) return '--';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toFixed(1).padStart(4, '0');
  return `${minutes}:${seconds}`;
}
