/**
 * Security Rules TDD Specification for /leaderboardSlots/{slotId}
 * Verifies all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md
 * are rejected with PERMISSION_DENIED by firestore.rules.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'delete' | 'list';
  slotId: string;
  auth: { uid: string; email_verified: boolean } | null;
  existingData?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

const VALID_EXISTING_SLOT = {
  levelIndex: 0,
  place: 1,
  nickname: 'Speedy',
  timeMs: 28000,
  carName: 'Hono F4',
  updatedByUid: 'user_alice',
  updatedAt: '__SERVER_TIMESTAMP__',
  isPublic: true,
};

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated create',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: null,
    payload: { ...VALID_EXISTING_SLOT },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoofing',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: false },
    payload: { ...VALID_EXISTING_SLOT, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow field injection (isAdmin)',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, updatedByUid: 'user_bob', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing (updatedByUid != auth.uid)',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, updatedByUid: 'user_alice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID poisoning (4th place overflow)',
    operation: 'create',
    slotId: 'level_0_place_4',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, place: 4, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 51,
    name: 'ID poisoning (out-of-range level 5 overflow)',
    operation: 'create',
    slotId: 'level_5_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, levelIndex: 5, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Slot ID and payload levelIndex mismatch',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, levelIndex: 2, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Nickname length overflow (> 10 chars)',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, nickname: 'SuperLongNickname12345', updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Impossible cheated time (< 5000 ms)',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, timeMs: 1, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-forged timestamp != request.time',
    operation: 'create',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    payload: { ...VALID_EXISTING_SLOT, updatedByUid: 'user_bob', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Record degradation / reset via slower timeMs',
    operation: 'update',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    existingData: VALID_EXISTING_SLOT,
    payload: { ...VALID_EXISTING_SLOT, timeMs: 99999, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable field tampering (isPublic: false)',
    operation: 'update',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_bob', email_verified: true },
    existingData: VALID_EXISTING_SLOT,
    payload: { ...VALID_EXISTING_SLOT, timeMs: 25000, isPublic: false, updatedByUid: 'user_bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Record deletion attempt (non-resettable invariant)',
    operation: 'delete',
    slotId: 'level_0_place_1',
    auth: { uid: 'user_alice', email_verified: true },
    existingData: VALID_EXISTING_SLOT,
    expected: 'PERMISSION_DENIED',
  },
];
