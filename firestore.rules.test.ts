/**
 * Security Rule Test Specification for QuantPulse AI (Phase 0 TDD)
 * Validates the "Dirty Dozen" adversarial payloads against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: "get" | "list" | "create" | "update" | "delete";
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: "PERMISSION_DENIED";
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: "Cross-User PII Read",
    operation: "get",
    path: "/users/userA",
    auth: { uid: "userB", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 2,
    name: "User Collection Enumeration",
    operation: "list",
    path: "/users",
    auth: { uid: "userA", email_verified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 3,
    name: "Unverified Email Write",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", email_verified: false },
    payload: { ownerId: "userA", displayUid: "QP-123456" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 4,
    name: "Shadow Field Injection on Create",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", isAdmin: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 5,
    name: "Immutable Display UID Tampering",
    operation: "update",
    path: "/users/userA",
    auth: { uid: "userA", email_verified: true },
    payload: { displayUid: "QP-999999" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 6,
    name: "Client Timestamp Forgery",
    operation: "create",
    path: "/users/userA/trades/t1",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", symbol: "NVDA", side: "BUY", shares: 5, priceNative: 140, totalNative: 700, createdAt: "2020-01-01T00:00:00Z" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 7,
    name: "Orphaned Holding Write Without Parent User Doc",
    operation: "create",
    path: "/users/ghostUser/holdings/h1",
    auth: { uid: "ghostUser", email_verified: true },
    payload: { ownerId: "ghostUser", symbol: "AAPL", shares: 2, avgBuyPriceNative: 220 },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 8,
    name: "Immutable Trade Ledger Mutation",
    operation: "update",
    path: "/users/userA/trades/t1",
    auth: { uid: "userA", email_verified: true },
    payload: { shares: 9999 },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 9,
    name: "Path Variable ID Poisoning",
    operation: "create",
    path: "/users/userA/alerts/bad$id!space",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", symbol: "NVDA", condition: "above", targetPriceNative: 180, active: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 10,
    name: "Watchlist Array Poisoning",
    operation: "update",
    path: "/users/userA",
    auth: { uid: "userA", email_verified: true },
    payload: { watchlist: [12345] },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 11,
    name: "Value Poisoning on Notification Read Flag",
    operation: "update",
    path: "/users/userA/notifications/n1",
    auth: { uid: "userA", email_verified: true },
    payload: { read: "true" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 12,
    name: "Negative Holding Quantity Spoofing",
    operation: "create",
    path: "/users/userA/holdings/h2",
    auth: { uid: "userA", email_verified: true },
    payload: { ownerId: "userA", symbol: "NVDA", shares: -10, avgBuyPriceNative: 100 },
    expected: "PERMISSION_DENIED",
  },
];
