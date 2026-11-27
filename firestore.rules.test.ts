/**
 * QuantPulse AI — Phase 0 Firestore Rules Security Test Suite (Dirty Dozen)
 * Run against Firebase Emulator Suite to verify all 12 adversarial payloads return PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: "get" | "list" | "create" | "update" | "delete";
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: "PERMISSION_DENIED";
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: "Cross-user PII profile read",
    collectionPath: "/users/userA",
    operation: "get",
    auth: { uid: "userB", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 2,
    name: "User collection scrape",
    collectionPath: "/users",
    operation: "list",
    auth: { uid: "userA", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 3,
    name: "Shadow ghost field injection on user profile",
    collectionPath: "/users/userA",
    operation: "update",
    auth: { uid: "userA", email_verified: true },
    payload: { isAdmin: true, name: "Hacked" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 4,
    name: "Unverified email write to saved layouts",
    collectionPath: "/users/userA/layouts/lay_1",
    operation: "create",
    auth: { uid: "userA", email_verified: false },
    payload: { ownerId: "userA", name: "Breakout", symbol: "NVDA" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 5,
    name: "Orphaned prediction audit without parent user document",
    collectionPath: "/users/ghostUser/audits/aud_1",
    operation: "create",
    auth: { uid: "ghostUser", email_verified: true },
    payload: { ownerId: "ghostUser", symbol: "NVDA", horizon: "30D" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 6,
    name: "Immutable trade record modification",
    collectionPath: "/users/userA/trades/trd_1",
    operation: "update",
    auth: { uid: "userA", email_verified: true },
    payload: { priceNative: 1.0 },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 7,
    name: "Document ID poisoning with oversized/invalid characters",
    collectionPath: "/users/userA/layouts/" + "x".repeat(160) + "$$$",
    operation: "create",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", name: "Bad ID", symbol: "AAPL" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 8,
    name: "Community idea authorAuthId spoofing",
    collectionPath: "/community_ideas/idea_spoof",
    operation: "create",
    auth: { uid: "userB", email_verified: true },
    payload: { authorAuthId: "userA", symbol: "NVDA", title: "Fake post", visibility: "public" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 9,
    name: "Non-owner hijacking community idea thesis",
    collectionPath: "/community_ideas/idea_1",
    operation: "update",
    auth: { uid: "userB", email_verified: true },
    payload: { title: "Hijacked Title", thesis: "Spam link" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 10,
    name: "Upvote ballot stuffing (+9999 jump)",
    collectionPath: "/community_ideas/idea_1",
    operation: "update",
    auth: { uid: "userB", email_verified: true },
    payload: { upvotes: 9999, upvoterIds: ["userB"] },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 11,
    name: "Orphaned community comment on nonexistent idea",
    collectionPath: "/community_ideas/missing_idea/comments/c_1",
    operation: "create",
    auth: { uid: "userA", email_verified: true },
    payload: { authorAuthId: "userA", author: "User A", text: "Hello", visibility: "public" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 12,
    name: "Client-forged createdAt timestamp on prediction audit",
    collectionPath: "/users/userA/audits/aud_forged",
    operation: "create",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", symbol: "NVDA", createdAt: "2020-01-01T00:00:00Z" },
    expected: "PERMISSION_DENIED",
  },
];
