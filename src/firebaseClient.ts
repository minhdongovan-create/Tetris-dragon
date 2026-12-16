import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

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

let activeUsernameKey: string | null = null;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || activeUsernameKey,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  void testConnection();
}

export function normalizeAccountKey(name: string): string {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function generateSaltHex(byteLen = 16): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

function trimTrailingSlashes(url: string): string {
  return String(url || '').trim().replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_API_URL || '')
      : '';
  return trimTrailingSlashes(envUrl);
}

export function getWsUrl(): string {
  const envWs =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_WS_URL || '')
      : '';
  const cleanedWs = trimTrailingSlashes(envWs);
  if (cleanedWs) return cleanedWs;

  const apiBase = getApiBaseUrl();
  if (apiBase) {
    if (apiBase.startsWith('https://')) return `wss://${apiBase.slice(8)}/ws`;
    if (apiBase.startsWith('http://')) return `ws://${apiBase.slice(7)}/ws`;
  }
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }
  return '';
}

export function createApiUrl(routePath: string): string {
  const base = getApiBaseUrl();
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return base ? `${base}${normalized}` : normalized;
}

export function makeLocalSessionToken(username: string): string {
  return `local:${encodeURIComponent(username)}`;
}

export function parseLocalSessionToken(token: string): { id: string; username: string } | null {
  if (!token || !token.startsWith('local:')) return null;
  try {
    const username = decodeURIComponent(token.slice(6)).trim();
    if (!/^[a-zA-Z0-9_.-]{3,16}$/.test(username)) return null;
    return { id: normalizeAccountKey(username), username };
  } catch {
    return null;
  }
}

async function requestSessionToken(username: string, password: string): Promise<string> {
  try {
    const sessionRes = await fetch(createApiUrl('/api/auth/session'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const contentType = sessionRes.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // Static-only host (e.g., Vercel without separate Node backend): fallback cleanly
      return makeLocalSessionToken(username);
    }
    const sessionData = await sessionRes.json().catch(() => ({}));
    if (sessionRes.ok && sessionData.token) {
      return String(sessionData.token);
    }
    if (sessionRes.status === 404 || sessionRes.status === 405) {
      return makeLocalSessionToken(username);
    }
    throw new Error(sessionData.error || 'Không thể khởi tạo phiên đăng nhập.');
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch') && !err.message.includes('NetworkError') && !err.message.includes('Load failed')) {
      throw err;
    }
    return makeLocalSessionToken(username);
  }
}

async function derivePasswordHash(password: string, saltHex: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const saltBuffer = hexToBytes(saltHex);
    const bits = await window.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBuffer.buffer as ArrayBuffer,
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return bytesToHex(new Uint8Array(bits));
  }

  const res = await fetch(createApiUrl('/api/auth/derive'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, salt: saltHex }),
  });
  const data = await res.json();
  if (!res.ok || !data.hash) {
    throw new Error('Không thể mã hóa mật khẩu.');
  }
  return data.hash;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getVnDateParts(ms: number) {
  const vnMs = ms + 7 * 3600 * 1000;
  const d = new Date(vnMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');

  const utc = new Date(Date.UTC(year, d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  return {
    dayKey: `${year}-${month}-${day}`,
    weekKey: `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    date: `${Number(day)}/${Number(month)}/${year}`,
    timeStr: `${hh}:${mm} · ${Number(day)}/${Number(month)}/${year}`,
  };
}

export interface PlayerSettingsPayload {
  highScore: number;
  blockStyle: 'cyber-gem' | 'neon-matrix' | 'glossy-jelly' | 'arcade-chiseled';
  initialLevel: number;
  sound: boolean;
  ghostPiece: boolean;
  splashEffect: boolean;
  collapseEffect: boolean;
  shakeEffect: boolean;
}

const VALID_STYLES = ['cyber-gem', 'neon-matrix', 'glossy-jelly', 'arcade-chiseled'] as const;

function sanitizeSettings(raw?: Partial<PlayerSettingsPayload>): PlayerSettingsPayload {
  const style = VALID_STYLES.includes(raw?.blockStyle as (typeof VALID_STYLES)[number])
    ? (raw!.blockStyle as PlayerSettingsPayload['blockStyle'])
    : 'cyber-gem';
  const rawLevel = Number(raw?.initialLevel);
  const initialLevel = Number.isFinite(rawLevel) ? Math.min(20, Math.max(1, Math.floor(rawLevel))) : 1;
  const rawHigh = Number(raw?.highScore);
  const highScore = Number.isFinite(rawHigh) ? Math.min(10000000, Math.max(0, Math.floor(rawHigh))) : 0;

  return {
    highScore,
    blockStyle: style,
    initialLevel,
    sound: raw?.sound !== false,
    ghostPiece: raw?.ghostPiece !== false,
    splashEffect: raw?.splashEffect !== false,
    collapseEffect: raw?.collapseEffect !== false,
    shakeEffect: raw?.shakeEffect !== false,
  };
}

export async function registerAccount(
  rawUsername: string,
  password: string,
  confirmPassword: string,
  localSettings?: Partial<PlayerSettingsPayload>
) {
  const username = String(rawUsername || '').trim();
  if (username.length < 3 || username.length > 16) {
    throw new Error('Username phải có từ 3 đến 16 ký tự.');
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
    throw new Error('Username chỉ được dùng chữ cái không dấu, số và các ký tự _ . -');
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 64) {
    throw new Error('Mật khẩu phải có từ 6 đến 64 ký tự.');
  }
  if (password !== confirmPassword) {
    throw new Error('Mật khẩu nhập lại không khớp.');
  }

  const usernameKey = normalizeAccountKey(username);
  const accountPath = `accounts/${usernameKey}`;
  const accountRef = doc(db, 'accounts', usernameKey);

  let existingSnap;
  try {
    existingSnap = await getDoc(accountRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, accountPath);
  }

  if (existingSnap.exists()) {
    throw new Error('Username này đã có người sử dụng. Vui lòng chọn tên khác.');
  }

  const salt = generateSaltHex(16);
  const passwordHash = await derivePasswordHash(password, salt);
  const settings = sanitizeSettings(localSettings);

  const batch = writeBatch(db);
  batch.set(accountRef, {
    username,
    usernameKey,
    salt,
    passwordHash,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'player_profiles', usernameKey), {
    username,
    usernameKey,
    highScore: settings.highScore,
    blockStyle: settings.blockStyle,
    initialLevel: settings.initialLevel,
    sound: settings.sound,
    ghostPiece: settings.ghostPiece,
    splashEffect: settings.splashEffect,
    collapseEffect: settings.collapseEffect,
    shakeEffect: settings.shakeEffect,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, accountPath);
  }

  activeUsernameKey = usernameKey;
  const token = await requestSessionToken(username, password);

  return {
    token,
    user: { id: usernameKey, username },
    profile: settings,
  };
}

export async function loginAccount(rawUsername: string, password: string) {
  const usernameInput = String(rawUsername || '').trim();
  if (!usernameInput || !password) {
    throw new Error('Vui lòng nhập đầy đủ username và mật khẩu.');
  }
  if (!/^[a-zA-Z0-9_.-]{3,16}$/.test(usernameInput)) {
    throw new Error('Sai username hoặc mật khẩu!');
  }

  const usernameKey = normalizeAccountKey(usernameInput);
  const accountPath = `accounts/${usernameKey}`;
  const accountRef = doc(db, 'accounts', usernameKey);

  let snap;
  try {
    snap = await getDoc(accountRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, accountPath);
  }

  if (!snap.exists()) {
    throw new Error('Sai username hoặc mật khẩu!');
  }

  const data = snap.data() as {
    username: string;
    usernameKey: string;
    salt: string;
    passwordHash: string;
  };
  const candidateHash = await derivePasswordHash(password, data.salt);
  if (!constantTimeEqualHex(candidateHash, data.passwordHash)) {
    throw new Error('Sai username hoặc mật khẩu!');
  }

  activeUsernameKey = usernameKey;
  const token = await requestSessionToken(data.username, password);

  const profile = await fetchPlayerProfile(data.username);

  return {
    token,
    user: { id: usernameKey, username: data.username },
    profile,
  };
}

export async function fetchPlayerProfile(username: string): Promise<PlayerSettingsPayload | null> {
  const usernameKey = normalizeAccountKey(username);
  if (!/^[a-z0-9_.-]{3,16}$/.test(usernameKey)) return null;
  const profilePath = `player_profiles/${usernameKey}`;
  try {
    const snap = await getDoc(doc(db, 'player_profiles', usernameKey));
    if (!snap.exists()) return null;
    return sanitizeSettings(snap.data() as Partial<PlayerSettingsPayload>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }
}

export async function syncPlayerProfile(
  username: string,
  payload: Partial<PlayerSettingsPayload>
) {
  const cleanName = String(username || '').trim();
  const usernameKey = normalizeAccountKey(cleanName);
  if (!/^[a-z0-9_.-]{3,16}$/.test(usernameKey)) return;

  activeUsernameKey = usernameKey;
  const profilePath = `player_profiles/${usernameKey}`;
  const profileRef = doc(db, 'player_profiles', usernameKey);

  let existingSnap;
  try {
    existingSnap = await getDoc(profileRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  const existingHigh = existingSnap.exists() ? Number(existingSnap.data().highScore) || 0 : 0;
  const sanitized = sanitizeSettings(payload);
  sanitized.highScore = Math.max(existingHigh, sanitized.highScore);

  const batch = writeBatch(db);
  if (existingSnap.exists()) {
    batch.update(profileRef, {
      highScore: sanitized.highScore,
      blockStyle: sanitized.blockStyle,
      initialLevel: sanitized.initialLevel,
      sound: sanitized.sound,
      ghostPiece: sanitized.ghostPiece,
      splashEffect: sanitized.splashEffect,
      collapseEffect: sanitized.collapseEffect,
      shakeEffect: sanitized.shakeEffect,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(profileRef, {
      username: cleanName,
      usernameKey,
      highScore: sanitized.highScore,
      blockStyle: sanitized.blockStyle,
      initialLevel: sanitized.initialLevel,
      sound: sanitized.sound,
      ghostPiece: sanitized.ghostPiece,
      splashEffect: sanitized.splashEffect,
      collapseEffect: sanitized.collapseEffect,
      shakeEffect: sanitized.shakeEffect,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export interface ClientLeaderboardEntry {
  name: string;
  accountKey: string;
  scope: 'all' | 'weekly' | 'daily';
  score: number;
  level: number;
  lines: number;
  mode: 'classic';
  date: string;
  timeStr: string;
  dayKey: string;
  weekKey: string;
  createdAt: number;
}

function mapLeaderboardDoc(data: Record<string, unknown>): ClientLeaderboardEntry | null {
  const score = Number(data.score) || 0;
  if (score <= 0 || data.mode !== 'classic') return null;
  const ts = data.createdAt;
  const createdAt =
    ts instanceof Timestamp
      ? ts.toMillis()
      : typeof ts === 'number'
      ? ts
      : Date.now();
  return {
    name: String(data.name || ''),
    accountKey: String(data.accountKey || ''),
    scope: (data.scope as 'all' | 'weekly' | 'daily') || 'all',
    score,
    level: Math.max(1, Number(data.level) || 1),
    lines: Math.max(0, Number(data.lines) || 0),
    mode: 'classic',
    date: String(data.date || ''),
    timeStr: String(data.timeStr || ''),
    dayKey: String(data.dayKey || ''),
    weekKey: String(data.weekKey || ''),
    createdAt,
  };
}

export async function fetchLeaderboard(): Promise<ClientLeaderboardEntry[]> {
  const path = 'leaderboard';
  const q = query(
    collection(db, path),
    where('score', '>', 0),
    orderBy('score', 'desc'),
    limit(500)
  );
  try {
    const snapshot = await getDocs(q);
    const byId = new Map<string, ClientLeaderboardEntry>();
    snapshot.forEach((d) => {
      const mapped = mapLeaderboardDoc(d.data() as Record<string, unknown>);
      if (mapped) byId.set(d.id, mapped);
    });

    if (activeUsernameKey && /^[a-z0-9_.-]{3,16}$/.test(activeUsernameKey)) {
      const parts = getVnDateParts(Date.now());
      const ids = [
        `${activeUsernameKey}__all`,
        `${activeUsernameKey}__w_${parts.weekKey}`,
        `${activeUsernameKey}__d_${parts.dayKey}`,
      ];
      const missingIds = ids.filter((id) => !byId.has(id));
      if (missingIds.length > 0) {
        const extraSnaps = await Promise.all(
          missingIds.map((id) => getDoc(doc(db, path, id)).catch(() => null))
        );
        for (const s of extraSnaps) {
          if (s && s.exists()) {
            const mapped = mapLeaderboardDoc(s.data() as Record<string, unknown>);
            if (mapped) byId.set(s.id, mapped);
          }
        }
      }
    }

    return Array.from(byId.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeLeaderboard(
  onUpdate: (entries: ClientLeaderboardEntry[]) => void
): Unsubscribe {
  const path = 'leaderboard';
  const q = query(
    collection(db, path),
    where('score', '>', 0),
    orderBy('score', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ClientLeaderboardEntry[] = [];
      snapshot.forEach((d) => {
        const mapped = mapLeaderboardDoc(d.data() as Record<string, unknown>);
        if (mapped) items.push(mapped);
      });
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function submitLeaderboardScore(
  username: string,
  payload: { score: number; level: number; lines: number }
) {
  const cleanName = String(username || '').trim();
  const accountKey = normalizeAccountKey(cleanName);
  if (!/^[a-z0-9_.-]{3,16}$/.test(accountKey)) {
    throw new Error('Tài khoản không hợp lệ.');
  }

  activeUsernameKey = accountKey;
  const score = Math.min(10000000, Math.floor(Number(payload.score) || 0));
  const level = Math.min(999, Math.max(1, Math.floor(Number(payload.level) || 1)));
  const lines = Math.min(999999, Math.max(0, Math.floor(Number(payload.lines) || 0)));
  if (score <= 0) {
    throw new Error('Điểm số không hợp lệ.');
  }

  const parts = getVnDateParts(Date.now());
  const allId = `${accountKey}__all`;
  const weeklyId = `${accountKey}__w_${parts.weekKey}`;
  const dailyId = `${accountKey}__d_${parts.dayKey}`;

  const allRef = doc(db, 'leaderboard', allId);
  const weeklyRef = doc(db, 'leaderboard', weeklyId);
  const dailyRef = doc(db, 'leaderboard', dailyId);

  let allSnap, weeklySnap, dailySnap;
  try {
    [allSnap, weeklySnap, dailySnap] = await Promise.all([
      getDoc(allRef),
      getDoc(weeklyRef),
      getDoc(dailyRef),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `leaderboard/${allId}`);
  }

  const prevAllBest = allSnap.exists() ? Number(allSnap.data().score) || 0 : 0;
  const prevWeeklyBest = weeklySnap.exists() ? Number(weeklySnap.data().score) || 0 : 0;
  const prevDailyBest = dailySnap.exists() ? Number(dailySnap.data().score) || 0 : 0;

  const beatAll = score > prevAllBest;
  const beatWeekly = score > prevWeeklyBest;
  const beatDaily = score > prevDailyBest;

  if (!beatAll && !beatWeekly && !beatDaily) {
    const entries = await fetchLeaderboard();
    return {
      saved: false,
      beatAll: false,
      beatWeekly: false,
      beatDaily: false,
      prevBest: prevDailyBest,
      prevAllBest,
      prevWeeklyBest,
      prevDailyBest,
      inTop10: false,
      parts,
      entries,
    };
  }

  const batch = writeBatch(db);
  const baseRecord = {
    name: cleanName,
    accountKey,
    score,
    level,
    lines,
    mode: 'classic' as const,
    date: parts.date,
    timeStr: parts.timeStr,
    dayKey: parts.dayKey,
    weekKey: parts.weekKey,
    createdAt: serverTimestamp(),
  };

  if (beatAll) {
    if (allSnap.exists()) {
      batch.update(allRef, {
        score,
        level,
        lines,
        date: parts.date,
        timeStr: parts.timeStr,
        dayKey: parts.dayKey,
        weekKey: parts.weekKey,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(allRef, { ...baseRecord, scope: 'all' });
    }
  }

  if (beatWeekly) {
    if (weeklySnap.exists()) {
      batch.update(weeklyRef, {
        score,
        level,
        lines,
        date: parts.date,
        timeStr: parts.timeStr,
        dayKey: parts.dayKey,
        weekKey: parts.weekKey,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(weeklyRef, { ...baseRecord, scope: 'weekly' });
    }
  }

  if (beatDaily) {
    if (dailySnap.exists()) {
      batch.update(dailyRef, {
        score,
        level,
        lines,
        date: parts.date,
        timeStr: parts.timeStr,
        dayKey: parts.dayKey,
        weekKey: parts.weekKey,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(dailyRef, { ...baseRecord, scope: 'daily' });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leaderboard/${allId}`);
  }

  const nowMs = Date.now();
  const entries = await fetchLeaderboard();

  const ensureScopePresent = (scope: 'all' | 'weekly' | 'daily', didBeat: boolean, prevSnap: typeof allSnap) => {
    const alreadyHas = entries.some(
      (it) =>
        it.accountKey === accountKey &&
        (scope === 'all'
          ? it.scope === 'all' || it.score >= score
          : scope === 'weekly'
          ? it.weekKey === parts.weekKey && it.score >= (didBeat ? score : prevWeeklyBest)
          : it.dayKey === parts.dayKey && it.score >= (didBeat ? score : prevDailyBest))
    );
    if (alreadyHas) return;
    if (didBeat) {
      entries.push({
        name: cleanName,
        accountKey,
        scope,
        score,
        level,
        lines,
        mode: 'classic',
        date: parts.date,
        timeStr: parts.timeStr,
        dayKey: parts.dayKey,
        weekKey: parts.weekKey,
        createdAt: nowMs,
      });
    } else if (prevSnap.exists()) {
      const mapped = mapLeaderboardDoc(prevSnap.data() as Record<string, unknown>);
      if (mapped) entries.push(mapped);
    }
  };

  ensureScopePresent('all', beatAll, allSnap);
  ensureScopePresent('weekly', beatWeekly, weeklySnap);
  ensureScopePresent('daily', beatDaily, dailySnap);

  const dedupeTop10 = (list: ClientLeaderboardEntry[]) => {
    const map = new Map<string, ClientLeaderboardEntry>();
    for (const item of list) {
      const ex = map.get(item.accountKey);
      if (!ex || item.score > ex.score || (item.score === ex.score && item.createdAt < ex.createdAt)) {
        map.set(item.accountKey, item);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.score - a.score || a.createdAt - b.createdAt)
      .slice(0, 10)
      .some((it) => it.accountKey === accountKey);
  };

  const inTop10 =
    dedupeTop10(entries.filter((it) => it.dayKey === parts.dayKey)) ||
    dedupeTop10(entries.filter((it) => it.weekKey === parts.weekKey)) ||
    dedupeTop10(entries);

  return {
    saved: true,
    beatAll,
    beatWeekly,
    beatDaily,
    prevAllBest,
    prevWeeklyBest,
    prevDailyBest,
    inTop10,
    parts,
    entries,
  };
}

export function setActiveSessionUser(username: string | null) {
  activeUsernameKey = username ? normalizeAccountKey(username) : null;
}

const firebaseStore = {
  db,
  auth,
  OperationType,
  handleFirestoreError,
  testConnection,
  registerAccount,
  loginAccount,
  fetchPlayerProfile,
  syncPlayerProfile,
  fetchLeaderboard,
  subscribeLeaderboard,
  submitLeaderboardScore,
  setActiveSessionUser,
  getVnDateParts,
  getApiBaseUrl,
  getWsUrl,
  createApiUrl,
  parseLocalSessionToken,
};

declare global {
  interface Window {
    firebaseStore?: typeof firebaseStore;
  }
}

if (typeof window !== 'undefined') {
  window.firebaseStore = firebaseStore;
  window.dispatchEvent(new CustomEvent('firebase-store-ready'));
}
