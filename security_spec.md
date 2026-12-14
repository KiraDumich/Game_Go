# Security Specification — Global Online Top-3 Leaderboard (Anonymous Auth)

## 1. Data Invariants
1. **Fixed Top-3 Capacity**: Only 15 document IDs may exist in `/leaderboardSlots/{slotId}`: `level_{0|1|2|3|4}_place_{1|2|3}`. No 4th place, 6th level (`level_5_*`), or arbitrary document ID is permitted.
2. **Slot-Payload Consistency**: `slotId` must strictly equal `'level_' + string(levelIndex) + '_place_' + string(place)`.
3. **Non-Resettable / Monotonic Records**: Deleting any slot is strictly forbidden (`allow delete: if false`). Updating an existing slot is only allowed when `incoming().timeMs < existing().timeMs` (strictly faster time).
4. **Authenticated Writer Identity (Anonymous Auth Enabled)**: Every create/update requires an authenticated Firebase session (`request.auth != null`, including Firebase Anonymous Auth explicitly requested by the app) and `incoming().updatedByUid == request.auth.uid`.
5. **Zero PII & No List Scraping**: Documents contain only public non-PII race stats (`nickname`, `timeMs`, `carName`) with `isPublic == true`. Collection-wide `list` queries are denied (`allow list: if false`).
6. **Strict Schema & Bounds**: Exact required/allowed keys (`hasAll` + `hasOnly`), `nickname` 1..10 chars, `carName` 1..32 chars, `timeMs` integer 5,000..3,600,000 ms, `updatedAt == request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Write**: Create `level_0_place_1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unauthenticated Update**: Update `level_0_place_1` with `auth = null` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create `level_0_place_1` with extra ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Identity Spoofing**: Create `level_0_place_1` with `updatedByUid: "victim_uid"` != `auth.uid` -> `PERMISSION_DENIED`.
5. **ID Poisoning / 4th Place & 6th Level Overflow**: Create `level_0_place_4`, `level_5_place_1`, or 1.5KB junk ID -> `PERMISSION_DENIED`.
6. **Slot/Data Mismatch**: Create `level_0_place_1` with `levelIndex: 2, place: 1` -> `PERMISSION_DENIED`.
7. **Nickname Overflow (DoW)**: Create `level_0_place_1` with 50-character `nickname` (> 10 max) -> `PERMISSION_DENIED`.
8. **Impossible Cheated Time**: Create `level_0_place_1` with `timeMs: 1` (< 5000 ms) -> `PERMISSION_DENIED`.
9. **Client-Forged Timestamp**: Create `level_0_place_1` with client timestamp != `request.time` -> `PERMISSION_DENIED`.
10. **Record Degradation / Reset via Slower Time**: Update `level_0_place_1` (existing `timeMs: 28000`) with slower `timeMs: 99999` -> `PERMISSION_DENIED`.
11. **Immutable Field Tampering**: Update `level_0_place_1` attempting to mutate `isPublic: false` or `place: 2` -> `PERMISSION_DENIED`.
12. **Record Deletion & Collection List Scraping**: `delete` `level_0_place_1` or `list` `/leaderboardSlots` -> `PERMISSION_DENIED`.
