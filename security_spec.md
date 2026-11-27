# QuantPulse AI — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unmatched Firestore paths deny all reads and writes.
2. **Owner-Only PII & Private Financial Data**: `/users/{userId}` and all user subcollections (`holdings`, `trades`, `alerts`, `notifications`, `audits`, `layouts`) are strictly accessible only to the owning authenticated user (`request.auth.uid == userId`). Blanket listing of `/users` is forbidden.
3. **Verified Identity Writes**: Every write operation requires `request.auth != null && request.auth.token.email_verified == true`.
4. **Master Gate Relational Sync**: Every subcollection operation under `/users/{userId}/...` requires `exists(/databases/$(database)/documents/users/$(userId))`, and every comment write/get/delete under `/community_ideas/{ideaId}/comments/{commentId}` requires `exists(/databases/$(database)/documents/community_ideas/$(ideaId))`.
5. **Immutable Audit & Trade Ledgers**: `/users/{userId}/trades/{tradeId}`, `/users/{userId}/audits/{auditId}`, and `/community_ideas/{ideaId}/comments/{commentId}` forbid updates (`allow update: if false`).
6. **Public Community Ideas with Tiered Identity**: `/community_ideas/{ideaId}` documents with `visibility == 'public'` are readable by signed-in users. Only the owning author (`authorAuthId == request.auth.uid`) can create, edit thesis fields, or delete. Any verified signed-in user may perform a strictly bounded upvote toggle (`affectedKeys().hasOnly(['upvotes', 'upvoterIds', 'updatedAt'])` with ±1 step).
7. **Temporal & Schema Integrity**: Every create checks `incoming().createdAt == request.time`, every update checks `incoming().updatedAt == request.time`, and every write passes `isValid[Entity](incoming())` with strict `hasAll` / `hasOnly` key allowlists and string/array size caps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read**: User B attempts `get` on `/users/userA`. (Expected: `PERMISSION_DENIED`)
2. **User Directory Scrape**: Signed-in user attempts `list` on `/users`. (Expected: `PERMISSION_DENIED`)
3. **Ghost Shadow Field on User Account**: User A adds `{ isAdmin: true }` to `/users/userA`. (Expected: `PERMISSION_DENIED`)
4. **Unverified Email Write**: Authenticated user with `email_verified: false` writes to `/users/userA/layouts/lay_1`. (Expected: `PERMISSION_DENIED`)
5. **Orphaned Audit Write**: User A writes to `/users/userA/audits/aud_1` when `/users/userA` does not exist. (Expected: `PERMISSION_DENIED`)
6. **Immutable Trade Tampering**: User A attempts `update` on `/users/userA/trades/trd_1` to alter `priceNative`. (Expected: `PERMISSION_DENIED`)
7. **ID Poisoning Attack**: User A attempts to create `/users/userA/layouts/` with a 200-char ID containing invalid symbols. (Expected: `PERMISSION_DENIED`)
8. **Community Author Spoofing**: User B creates `/community_ideas/idea_1` with `authorAuthId: "userA"`. (Expected: `PERMISSION_DENIED`)
9. **Community Thesis Hijack**: User B updates `title` and `thesis` on User A's `/community_ideas/idea_1`. (Expected: `PERMISSION_DENIED`)
10. **Upvote Manipulation / Ballot Stuffing**: User B updates `upvotes` from `10` to `9999` on `/community_ideas/idea_1`. (Expected: `PERMISSION_DENIED`)
11. **Orphaned Comment Creation**: User A writes a comment to `/community_ideas/nonexistent_idea/comments/c_1`. (Expected: `PERMISSION_DENIED`)
12. **Client Timestamp Forgery**: User A creates `/users/userA/audits/aud_1` with a client-forged `createdAt` instead of `request.time`. (Expected: `PERMISSION_DENIED`)
