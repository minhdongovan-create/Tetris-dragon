# Security Specification: BlockDrop Tetris Firestore Rules

## 1. Data Invariants
1. **Default Deny**: Any collection not explicitly matched is denied all reads and writes.
2. **Account Identity & Immutability**:
   - Document ID `/accounts/{accountId}` must strictly match `^[a-z0-9_.-]{3,16}$` and equal `usernameKey`.
   - Accounts contain zero PII (no email, phone, address).
   - Listing all `/accounts` is forbidden (`allow list: if false`) to prevent account enumeration.
   - Accounts are immutable once created (`allow update, delete: if false`) so credentials cannot be overwritten.
   - `createdAt` must equal `request.time`.
3. **Leaderboard Integrity**:
   - Every `/leaderboard/{entryId}` must reference an existing `/accounts/{accountKey}` whose `username` matches `name` (`get()` Master Gate).
   - Only `'classic'` mode scores (`0 < score <= 10000000`) are accepted.
   - Deterministic `entryId` (`{accountKey}__all`, `{accountKey}__w_{weekKey}`, `{accountKey}__d_{dayKey}`) prevents duplicate Top-10 entries for the same account in any period.
   - Updates to an existing `/leaderboard/{entryId}` may only strictly increase `score` (`incoming().score > existing().score`) and preserve `name`, `accountKey`, `scope`, and `mode`.
   - Deleting leaderboard entries is forbidden (`allow delete: if false`).
4. **Player Profile Sync**:
   - `/player_profiles/{profileId}` must match an existing `/accounts/{profileId}` and preserve `username` and `usernameKey`.
   - `highScore` is monotonic (`incoming().highScore >= existing().highScore`).
   - Listing all `/player_profiles` is forbidden (`allow list: if false`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Shadow field on account create**: `{ ..., isAdmin: true }` -> Rejected by `hasOnly(...)`.
2. **Mismatched accountId / usernameKey**: Doc `/accounts/alice` with `usernameKey: "bob"` -> Rejected by `data.usernameKey == accountId`.
3. **Oversized or invalid username**: `username: "a".repeat(200)` or `"bad name!"` -> Rejected by regex & size check.
4. **Client-forged timestamp**: `createdAt: Timestamp(2020-01-01)` -> Rejected by `createdAt == request.time`.
5. **Overwrite existing account credentials**: `update` on `/accounts/alice` -> Rejected by `allow update: if false`.
6. **Enumerate accounts**: `list` on `/accounts` -> Rejected by `allow list: if false`.
7. **Orphaned leaderboard score**: `create` `/leaderboard/ghost__all` where `/accounts/ghost` does not exist -> Rejected by `exists(/accounts/ghost)`.
8. **Name spoofing on leaderboard**: `/accounts/alice` (`username: "Alice"`) but leaderboard `name: "Admin"` -> Rejected by `get(/accounts/alice).data.username == incoming().name`.
9. **Non-classic mode score**: `mode: "boss"` on `/leaderboard/...` -> Rejected by `data.mode == 'classic'`.
10. **Score sabotage (lowering score)**: `update` `/leaderboard/alice__all` with `score: 10` when existing is `5000` -> Rejected by `incoming().score > existing().score`.
11. **Duplicate Top 10 entry ID**: `create` `/leaderboard/alice__custom123` with `scope: 'all'` -> Rejected by deterministic `entryId == accountKey + '__all'`.
12. **Delete leaderboard entry**: `delete` `/leaderboard/alice__all` -> Rejected by `allow delete: if false`.
