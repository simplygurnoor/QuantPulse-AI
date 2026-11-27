/**
 * Persistent multi-user local authentication fallback store using WebCrypto PBKDF2
 * (salted 100k iterations SHA-256). Passwords are never stored in plaintext.
 */

const ACCOUNTS_KEY = "quantpulse_local_accounts_v1";
const SESSION_KEY = "quantpulse_local_session_v1";

export interface LocalAccountRecord {
  id: string;
  displayUid: string;
  email: string;
  name: string;
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

export interface LocalAuthSession {
  id: string;
  displayUid: string;
  email: string;
  name: string;
  provider: "local";
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePasswordHash(password: string, salt: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function loadAccounts(): LocalAccountRecord[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts: LocalAccountRecord[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota errors
  }
}

export function generateDisplayUid(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `QP-${num}`;
}

export async function registerLocalAccount(
  email: string,
  password: string,
  name: string
): Promise<{ ok: true; session: LocalAuthSession } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }
  if (!cleanName) {
    return { ok: false, error: "Please enter your display name." };
  }

  const accounts = loadAccounts();
  if (accounts.some((a) => a.email === cleanEmail)) {
    return { ok: false, error: "An account with this email already exists. Please sign in." };
  }

  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const hashHex = await derivePasswordHash(password, salt);
  const id = `loc_${bytesToHex(window.crypto.getRandomValues(new Uint8Array(10)))}`;
  const displayUid = generateDisplayUid();

  const record: LocalAccountRecord = {
    id,
    displayUid,
    email: cleanEmail,
    name: cleanName.slice(0, 60),
    saltHex: bytesToHex(salt),
    hashHex,
    createdAt: new Date().toISOString(),
  };

  saveAccounts([...accounts, record]);
  const session: LocalAuthSession = {
    id: record.id,
    displayUid: record.displayUid,
    email: record.email,
    name: record.name,
    provider: "local",
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return { ok: true, session };
}

export async function loginLocalAccount(
  email: string,
  password: string
): Promise<{ ok: true; session: LocalAuthSession } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const accounts = loadAccounts();
  const found = accounts.find((a) => a.email === cleanEmail);
  if (!found) {
    return { ok: false, error: "No account found with that email. Create an account first." };
  }

  const computed = await derivePasswordHash(password, hexToBytes(found.saltHex));
  if (computed !== found.hashHex) {
    return { ok: false, error: "Incorrect email or password." };
  }

  const session: LocalAuthSession = {
    id: found.id,
    displayUid: found.displayUid,
    email: found.email,
    name: found.name,
    provider: "local",
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return { ok: true, session };
}

export function getActiveLocalSession(): LocalAuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalAuthSession;
    if (parsed && parsed.id && parsed.email) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearActiveLocalSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function deleteLocalAccount(authId: string): void {
  try {
    const accounts = loadAccounts().filter((a) => a.id !== authId);
    saveAccounts(accounts);
    const current = getActiveLocalSession();
    if (current?.id === authId) {
      clearActiveLocalSession();
    }
  } catch {
    // ignore
  }
}
