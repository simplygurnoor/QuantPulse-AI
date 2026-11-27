# QuantPulse AI Firestore Security Specification

## 1. Data Invariants
1. **Strict Account Isolation (PII Protection):** `/users/{userId}` contains private PII (`email`, `bio`, `watchlist`, preferences). Only the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may read, create, update, or delete their document. Listing `/users` is strictly denied.
2. **Master Gate Relational Sync:** Every subcollection document under `/users/{userId}/{holdings|trades|alerts|notifications}/{docId}` requires the parent `/users/{userId}` document to exist on single-document operations (`get`, `create`, `update`, `delete`) and enforces `ownerId == request.auth.uid`.
3. **Immutable Fields & Temporal Integrity:** `ownerId`, `displayUid`, and `createdAt` are immutable once created. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Immutable Trade Ledger:** Trade records under `/users/{userId}/trades/{tradeId}` cannot be modified (`allow update: if false`).
5. **Volumetric & Key Guarding:** All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), all strings enforce explicit `.size()` limits, `watchlist` is bounded to `<= 40` items with element type validation, and all writes enforce strict `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User PII Read:** User B attempts `get(/users/userA)` -> DENIED.
2. **User Collection Enumeration:** User A attempts `list(/users)` -> DENIED.
3. **Unverified Email Write:** Authenticated user with `email_verified: false` creates `/users/{uid}` -> DENIED.
4. **Shadow Field Injection on Create:** User A creates `/users/{uid}` with extra field `{ isAdmin: true }` -> DENIED.
5. **Immutable UID Tampering:** User A updates `/users/{uid}` attempting to change `displayUid` or `ownerId` -> DENIED.
6. **Client Timestamp Forgery:** User A creates `/users/{uid}/trades/t1` with backdated `createdAt` (`!= request.time`) -> DENIED.
7. **Orphaned Subcollection Write:** User A creates `/users/{uid}/holdings/h1` before parent `/users/{uid}` exists -> DENIED.
8. **Trade Ledger Tampering:** User A attempts to `update` an existing trade in `/users/{uid}/trades/t1` -> DENIED.
9. **Path ID Poisoning:** User A writes `/users/{uid}/alerts/invalid$id!with*spaces` or a 200-char doc ID -> DENIED.
10. **Watchlist Array Exhaustion / Type Poisoning:** User A updates `watchlist` with 45 items or `[12345]` -> DENIED.
11. **Value Poisoning on Whitelisted Update Field:** User A updates `/users/{uid}/notifications/n1` with `{ read: "yes", updatedAt: serverTimestamp() }` (string instead of bool) -> DENIED.
12. **Negative/Zero Trade Quantity Spoofing:** User A creates a holding with `shares: -50` or `avgBuyPriceNative: 0` -> DENIED.
