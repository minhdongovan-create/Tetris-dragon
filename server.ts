import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd =
  process.env.NODE_ENV === 'production' ||
  path.basename(__filename) === 'server.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

type RoomStatus = 'waiting' | 'countdown' | 'playing' | 'finished';

interface PlayerState {
  id: string;
  name: string;
  ws: WebSocket;
  isAlive: boolean;
  ready: boolean;
  rematchRequested: boolean;
  score: number;
  lines: number;
  level: number;
  combo: number;
  aliveInMatch: boolean;
  roomCode: string | null;
}

interface Room {
  code: string;
  hostId: string;
  isPublic: boolean;
  status: RoomStatus;
  players: Map<string, PlayerState>;
  seed: number;
  winnerId: string | null;
  winReason: string | null;
  createdAt: number;
  countdownTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();
const clients = new Map<WebSocket, PlayerState>();

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateId(prefix = 'p'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  return {
    projectId: String(raw.projectId || ''),
    apiKey: String(raw.apiKey || ''),
    firestoreDatabaseId: String(raw.firestoreDatabaseId || '(default)'),
  };
}

const FIREBASE_CONFIG = loadFirebaseConfig();
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/${encodeURIComponent(
  FIREBASE_CONFIG.firestoreDatabaseId || '(default)'
)}/documents`;

const DATA_DIR = path.join(process.cwd(), '.data');
const SECRET_FILE = path.join(DATA_DIR, 'auth_secret.txt');

interface AccountRecord {
  id: string;
  username: string;
  usernameKey: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
}

interface LeaderboardEntry {
  name: string;
  accountKey: string;
  scope?: 'all' | 'weekly' | 'daily';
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

function getAuthSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const fresh = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, fresh, 'utf8');
  return fresh;
}

const AUTH_SECRET = getAuthSecret();

function normalizeAccountKey(name: string): string {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function getVnDateParts(ms: number) {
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

function hashPasswordPbkdf2(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const passwordHash = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex');
  return { salt, passwordHash };
}

function verifyPasswordPbkdf2(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

function decodeFsValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return Date.parse(String(val.timestampValue)) || Date.now();
  return undefined;
}

async function firestoreGetAccount(usernameKey: string): Promise<AccountRecord | null> {
  if (!/^[a-z0-9_.-]{3,16}$/.test(usernameKey)) return null;
  const url = `${FIRESTORE_BASE_URL}/accounts/${encodeURIComponent(usernameKey)}?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore account fetch failed (${res.status})`);
  }
  const docJson = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  const f = docJson.fields || {};
  const username = String(decodeFsValue(f.username) || '');
  const key = String(decodeFsValue(f.usernameKey) || usernameKey);
  const salt = String(decodeFsValue(f.salt) || '');
  const passwordHash = String(decodeFsValue(f.passwordHash) || '');
  const createdAt = Number(decodeFsValue(f.createdAt) || Date.now());
  if (!username || !salt || !passwordHash) return null;
  return { id: key, username, usernameKey: key, salt, passwordHash, createdAt };
}

async function firestoreQueryLeaderboard(): Promise<LeaderboardEntry[]> {
  const url = `${FIRESTORE_BASE_URL}:runQuery?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'leaderboard' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'score' },
            op: 'GREATER_THAN',
            value: { integerValue: '0' },
          },
        },
        orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }],
        limit: 200,
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Firestore leaderboard query failed (${res.status})`);
  }
  const rows = (await res.json()) as Array<{ document?: { fields?: Record<string, Record<string, unknown>> } }>;
  const entries: LeaderboardEntry[] = [];
  for (const row of rows) {
    const f = row.document?.fields;
    if (!f) continue;
    const score = Number(decodeFsValue(f.score) || 0);
    const mode = String(decodeFsValue(f.mode) || '');
    if (score <= 0 || mode !== 'classic') continue;
    entries.push({
      name: String(decodeFsValue(f.name) || ''),
      accountKey: String(decodeFsValue(f.accountKey) || ''),
      scope: (decodeFsValue(f.scope) as 'all' | 'weekly' | 'daily') || 'all',
      score,
      level: Math.max(1, Number(decodeFsValue(f.level) || 1)),
      lines: Math.max(0, Number(decodeFsValue(f.lines) || 0)),
      mode: 'classic',
      date: String(decodeFsValue(f.date) || ''),
      timeStr: String(decodeFsValue(f.timeStr) || ''),
      dayKey: String(decodeFsValue(f.dayKey) || ''),
      weekKey: String(decodeFsValue(f.weekKey) || ''),
      createdAt: Number(decodeFsValue(f.createdAt) || Date.now()),
    });
  }
  return entries;
}

function issueAuthToken(account: { id: string; username: string }): string {
  const payload = {
    sub: account.id,
    username: account.username,
    exp: Date.now() + 30 * 24 * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAuthToken(token: unknown): { id: string; username: string; usernameKey: string } | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload.sub !== 'string' || typeof payload.username !== 'string' || typeof payload.exp !== 'number') {
      return null;
    }
    if (payload.exp <= Date.now()) return null;
    return {
      id: payload.sub,
      username: payload.username,
      usernameKey: normalizeAccountKey(payload.username),
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function validateUsernameInput(raw: unknown): { ok: true; username: string; usernameKey: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Vui lòng nhập username.' };
  const username = raw.trim();
  if (username.length < 3 || username.length > 16) {
    return { ok: false, error: 'Username phải có từ 3 đến 16 ký tự.' };
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
    return { ok: false, error: 'Username chỉ được dùng chữ cái không dấu, số và các ký tự _ . -' };
  }
  return { ok: true, username, usernameKey: normalizeAccountKey(username) };
}

function sanitizeName(raw: unknown, fallback = 'Khách'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 16);
  return cleaned || fallback;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    hostId: room.hostId,
    isPublic: room.isPublic,
    status: room.status,
    seed: room.seed,
    winnerId: room.winnerId,
    winReason: room.winReason,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      ready: p.ready,
      rematchRequested: p.rematchRequested,
      score: p.score,
      lines: p.lines,
      level: p.level,
      combo: p.combo,
      aliveInMatch: p.aliveInMatch,
    })),
  };
}

function getPublicRooms() {
  const list: Array<{
    code: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: RoomStatus;
    createdAt: number;
  }> = [];

  for (const room of rooms.values()) {
    if (room.isPublic && room.status === 'waiting' && room.players.size > 0 && room.players.size < 2) {
      const host = room.players.get(room.hostId) || Array.from(room.players.values())[0];
      list.push({
        code: room.code,
        hostName: host ? host.name : 'Người chơi',
        playerCount: room.players.size,
        maxPlayers: 2,
        status: room.status,
        createdAt: room.createdAt,
      });
    }
  }
  list.sort((a, b) => b.createdAt - a.createdAt);
  return list.slice(0, 20);
}

function broadcastLobbyRooms() {
  const publicRooms = getPublicRooms();
  for (const player of clients.values()) {
    if (!player.roomCode) {
      sendJson(player.ws, { type: 'lobby:rooms', rooms: publicRooms });
    }
  }
}

function broadcastRoomState(room: Room) {
  const serialized = serializeRoom(room);
  for (const player of room.players.values()) {
    sendJson(player.ws, { type: 'room:state', room: serialized });
  }
}

function getOpponent(room: Room, playerId: string): PlayerState | null {
  for (const p of room.players.values()) {
    if (p.id !== playerId) return p;
  }
  return null;
}

function resetPlayersForMatch(room: Room) {
  for (const p of room.players.values()) {
    p.score = 0;
    p.lines = 0;
    p.level = 1;
    p.combo = 0;
    p.aliveInMatch = true;
    p.rematchRequested = false;
  }
}

function startMatchCountdown(room: Room) {
  if (room.players.size < 2) return;
  if (room.countdownTimer) {
    clearTimeout(room.countdownTimer);
    room.countdownTimer = null;
  }

  room.status = 'countdown';
  room.seed = Math.floor(Math.random() * 2147483646) + 1;
  room.winnerId = null;
  room.winReason = null;
  resetPlayersForMatch(room);
  broadcastRoomState(room);
  broadcastLobbyRooms();

  const countdownSeconds = 3;
  for (const p of room.players.values()) {
    sendJson(p.ws, {
      type: 'match:countdown',
      seconds: countdownSeconds,
      seed: room.seed,
    });
  }

  room.countdownTimer = setTimeout(() => {
    room.countdownTimer = null;
    if (!rooms.has(room.code) || room.players.size < 2) {
      if (rooms.has(room.code)) {
        room.status = 'waiting';
        broadcastRoomState(room);
        broadcastLobbyRooms();
      }
      return;
    }

    room.status = 'playing';
    const startTime = Date.now();
    broadcastRoomState(room);
    for (const p of room.players.values()) {
      sendJson(p.ws, {
        type: 'match:start',
        seed: room.seed,
        startTime,
      });
    }
  }, countdownSeconds * 1000);
}

function finishMatch(room: Room, winnerId: string | null, loserId: string | null, reason: 'topout' | 'score' | 'disconnect') {
  if (room.countdownTimer) {
    clearTimeout(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.status === 'finished' || room.status === 'waiting') return;

  room.status = 'finished';
  room.winnerId = winnerId;
  room.winReason = reason;
  for (const p of room.players.values()) {
    p.ready = false;
    p.rematchRequested = false;
  }

  broadcastRoomState(room);
  for (const p of room.players.values()) {
    sendJson(p.ws, {
      type: 'match:over',
      winnerId,
      loserId,
      isDraw: winnerId === null && reason === 'score',
      reason,
      room: serializeRoom(room),
    });
  }
}

function finishMatchByScore(room: Room) {
  const players = Array.from(room.players.values());
  if (players.length === 0) return;
  if (players.length === 1) {
    finishMatch(room, players[0].id, null, 'score');
    return;
  }
  const [p1, p2] = players;
  let winnerId: string | null = null;
  let loserId: string | null = null;
  if (p1.score > p2.score) {
    winnerId = p1.id;
    loserId = p2.id;
  } else if (p2.score > p1.score) {
    winnerId = p2.id;
    loserId = p1.id;
  }
  finishMatch(room, winnerId, loserId, 'score');
}

function removePlayerFromRoom(player: PlayerState, isDisconnect = false) {
  const code = player.roomCode;
  if (!code) return;
  player.roomCode = null;
  player.ready = false;
  player.rematchRequested = false;

  const room = rooms.get(code);
  if (!room) return;

  const wasPlayingOrCountdown = room.status === 'playing' || room.status === 'countdown';
  room.players.delete(player.id);

  if (room.players.size === 0) {
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    rooms.delete(code);
    broadcastLobbyRooms();
    return;
  }

  const remaining = Array.from(room.players.values())[0];
  if (room.hostId === player.id && remaining) {
    room.hostId = remaining.id;
  }

  if (wasPlayingOrCountdown && remaining) {
    finishMatch(room, remaining.id, player.id, 'disconnect');
  } else {
    room.status = 'waiting';
    room.winnerId = null;
    room.winReason = null;
    if (remaining) {
      remaining.ready = false;
      remaining.rematchRequested = false;
      if (isDisconnect && room.status === 'waiting') {
        sendJson(remaining.ws, {
          type: 'room:notice',
          message: `${player.name} đã rời phòng.`,
        });
      }
    }
    broadcastRoomState(room);
  }

  if (!isDisconnect) {
    sendJson(player.ws, { type: 'room:left', rooms: getPublicRooms() });
  }
  broadcastLobbyRooms();
}

async function bootstrap() {
  const app = express();
  const server = http.createServer(app);

  const extraAllowedOrigins = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin) {
      let allowed = false;
      try {
        const parsed = new URL(origin);
        const host = parsed.hostname.toLowerCase();
        if (
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host.endsWith('.vercel.app') ||
          host.endsWith('.run.app') ||
          extraAllowedOrigins.includes(origin) ||
          (process.env.APP_URL && origin === process.env.APP_URL.replace(/\/+$/, ''))
        ) {
          allowed = true;
        }
      } catch {
        allowed = false;
      }
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json());

  // Healthcheck endpoint for Railway / Cloud monitors
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      rooms: rooms.size,
      players: clients.size,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicRooms() });
  });

  // Fallback PBKDF2 derivation endpoint for non-HTTPS local origins
  app.post('/api/auth/derive', (req, res) => {
    const { password, salt } = req.body || {};
    if (typeof password !== 'string' || typeof salt !== 'string' || !/^[a-f0-9]{32}$/.test(salt)) {
      res.status(400).json({ error: 'Invalid hash parameters.' });
      return;
    }
    const { passwordHash } = hashPasswordPbkdf2(password, salt);
    res.json({ hash: passwordHash });
  });

  // Verify credentials against Firestore and issue signed session token (used for WS & session restore)
  app.post('/api/auth/session', async (req, res) => {
    try {
      const { username: rawUsername, password } = req.body || {};
      const checkUser = validateUsernameInput(rawUsername);
      if (!checkUser.ok || typeof password !== 'string' || !password) {
        res.status(400).json({ error: 'Vui lòng nhập đầy đủ username và mật khẩu.' });
        return;
      }
      const account = await firestoreGetAccount(checkUser.usernameKey);
      if (!account || !verifyPasswordPbkdf2(password, account.salt, account.passwordHash)) {
        res.status(401).json({ error: 'Sai username hoặc mật khẩu!' });
        return;
      }
      const token = issueAuthToken({ id: account.id, username: account.username });
      res.json({
        token,
        user: { id: account.id, username: account.username },
      });
    } catch (err) {
      console.error('Session verification error:', err);
      res.status(502).json({ error: 'Không thể kết nối cơ sở dữ liệu trực tuyến.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { username: rawUsername, password } = req.body || {};
      if (typeof rawUsername !== 'string' || typeof password !== 'string' || !rawUsername.trim() || !password) {
        res.status(400).json({ error: 'Vui lòng nhập đầy đủ username và mật khẩu.' });
        return;
      }
      const key = normalizeAccountKey(rawUsername);
      const account = await firestoreGetAccount(key);
      if (!account || !verifyPasswordPbkdf2(password, account.salt, account.passwordHash)) {
        res.status(401).json({ error: 'Sai username hoặc mật khẩu!' });
        return;
      }
      const token = issueAuthToken({ id: account.id, username: account.username });
      res.json({
        token,
        user: { id: account.id, username: account.username },
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(502).json({ error: 'Không thể kết nối cơ sở dữ liệu trực tuyến.' });
    }
  });

  app.get('/api/auth/me', async (req, res) => {
    const token = extractBearerToken(req);
    const session = verifyAuthToken(token);
    if (!session) {
      res.status(401).json({ error: 'Chưa đăng nhập hoặc phiên đã hết hạn.' });
      return;
    }
    try {
      const account = await firestoreGetAccount(session.usernameKey);
      if (!account) {
        res.status(401).json({ error: 'Tài khoản không tồn tại.' });
        return;
      }
      res.json({
        user: { id: account.id, username: account.username },
      });
    } catch {
      res.json({
        user: { id: session.id, username: session.username },
      });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // Leaderboard API (reads live from Firebase Firestore)
  app.get('/api/leaderboard', async (_req, res) => {
    try {
      const entries = await firestoreQueryLeaderboard();
      res.json({ entries });
    } catch (err) {
      console.error('Leaderboard fetch error:', err);
      res.status(502).json({ error: 'Không thể tải bảng xếp hạng từ cơ sở dữ liệu.' });
    }
  });

  // WebSocket Server on /ws (noServer mode prevents conflict with Vite HMR)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    const pathname = reqUrl.split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (isProd) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const player: PlayerState = {
      id: generateId('p'),
      name: 'Khách',
      ws,
      isAlive: true,
      ready: false,
      rematchRequested: false,
      score: 0,
      lines: 0,
      level: 1,
      combo: 0,
      aliveInMatch: true,
      roomCode: null,
    };

    clients.set(ws, player);

    sendJson(ws, {
      type: 'connected',
      playerId: player.id,
      rooms: getPublicRooms(),
    });

    ws.on('pong', () => {
      player.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;

      switch (type) {
        case 'ping': {
          sendJson(ws, { type: 'pong', ts: Date.now() });
          break;
        }

        case 'lobby:list': {
          sendJson(ws, { type: 'lobby:rooms', rooms: getPublicRooms() });
          break;
        }

        case 'auth:sync': {
          const acc = verifyAuthToken(msg.authToken);
          player.name = acc ? acc.username : 'Khách';
          if (player.roomCode) {
            const room = rooms.get(player.roomCode);
            if (room) {
              broadcastRoomState(room);
              broadcastLobbyRooms();
            }
          }
          break;
        }

        case 'room:create': {
          if (player.roomCode) {
            removePlayerFromRoom(player);
          }
          const acc = verifyAuthToken(msg.authToken);
          player.name = acc ? acc.username : 'Khách';
          player.ready = true; // Host defaults to ready or can toggle
          player.rematchRequested = false;

          const isPublic = msg.isPublic !== false;
          const code = generateRoomCode();
          const room: Room = {
            code,
            hostId: player.id,
            isPublic,
            status: 'waiting',
            players: new Map([[player.id, player]]),
            seed: Math.floor(Math.random() * 2147483646) + 1,
            winnerId: null,
            winReason: null,
            createdAt: Date.now(),
            countdownTimer: null,
          };
          rooms.set(code, room);
          player.roomCode = code;

          broadcastRoomState(room);
          broadcastLobbyRooms();
          break;
        }

        case 'room:join': {
          const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
          if (!code) {
            sendJson(ws, { type: 'room:error', message: 'Vui lòng nhập mã phòng hợp lệ.' });
            return;
          }

          const targetRoom = rooms.get(code);
          if (!targetRoom) {
            sendJson(ws, { type: 'room:error', message: `Không tìm thấy phòng "${code}".` });
            return;
          }
          if (targetRoom.players.size >= 2) {
            sendJson(ws, { type: 'room:error', message: `Phòng "${code}" đã đủ 2 người chơi.` });
            return;
          }
          if (targetRoom.status !== 'waiting') {
            sendJson(ws, { type: 'room:error', message: `Phòng "${code}" đang trong trận đấu.` });
            return;
          }

          if (player.roomCode) {
            removePlayerFromRoom(player);
          }

          const acc = verifyAuthToken(msg.authToken);
          player.name = acc ? acc.username : 'Khách';
          player.ready = false;
          player.rematchRequested = false;
          player.score = 0;
          player.lines = 0;
          player.level = 1;
          player.combo = 0;
          player.aliveInMatch = true;
          player.roomCode = code;

          targetRoom.players.set(player.id, player);
          broadcastRoomState(targetRoom);
          broadcastLobbyRooms();
          break;
        }

        case 'room:leave': {
          removePlayerFromRoom(player);
          break;
        }

        case 'player:ready': {
          if (!player.roomCode) return;
          const room = rooms.get(player.roomCode);
          if (!room || room.status !== 'waiting') return;

          player.ready = Boolean(msg.ready);
          broadcastRoomState(room);

          // Nếu cả 2 người chơi đều đã sẵn sàng, tự động đếm ngược bắt đầu trận!
          if (room.players.size === 2 && Array.from(room.players.values()).every((p) => p.ready)) {
            startMatchCountdown(room);
          }
          break;
        }

        case 'match:start': {
          if (!player.roomCode) return;
          const room = rooms.get(player.roomCode);
          if (!room || room.hostId !== player.id || room.status !== 'waiting') return;
          if (room.players.size < 2) {
            sendJson(ws, { type: 'room:error', message: 'Cần đủ 2 người chơi để bắt đầu trận đấu.' });
            return;
          }
          const opponent = getOpponent(room, player.id);
          if (opponent && !opponent.ready) {
            sendJson(ws, { type: 'room:error', message: 'Đối thủ chưa nhấn Sẵn sàng!' });
            return;
          }
          startMatchCountdown(room);
          break;
        }

        case 'game:state': {
          if (!player.roomCode) return;
          const room = rooms.get(player.roomCode);
          if (!room || room.status !== 'playing' || !player.aliveInMatch) return;

          player.score = typeof msg.score === 'number' ? Math.max(0, Math.floor(msg.score)) : player.score;
          player.lines = typeof msg.lines === 'number' ? Math.max(0, Math.floor(msg.lines)) : player.lines;
          player.level = typeof msg.level === 'number' ? Math.max(1, Math.floor(msg.level)) : player.level;
          player.combo = typeof msg.combo === 'number' ? Math.max(0, Math.floor(msg.combo)) : player.combo;

          const opponent = getOpponent(room, player.id);
          if (opponent) {
            sendJson(opponent.ws, {
              type: 'opponent:state',
              playerId: player.id,
              name: player.name,
              grid: msg.grid || null,
              currentPiece: msg.currentPiece || null,
              score: player.score,
              lines: player.lines,
              level: player.level,
              combo: player.combo,
            });
          }
          break;
        }

        case 'game:topout': {
          if (!player.roomCode) return;
          const room = rooms.get(player.roomCode);
          if (!room || room.status !== 'playing' || !player.aliveInMatch) return;

          if (typeof msg.score === 'number') player.score = Math.max(0, Math.floor(msg.score));
          if (typeof msg.lines === 'number') player.lines = Math.max(0, Math.floor(msg.lines));
          if (typeof msg.level === 'number') player.level = Math.max(1, Math.floor(msg.level));
          player.aliveInMatch = false;

          const opponent = getOpponent(room, player.id);
          if (opponent && opponent.aliveInMatch) {
            broadcastRoomState(room);
            sendJson(player.ws, {
              type: 'match:waiting_opponent',
              yourScore: player.score,
              opponentName: opponent.name,
              opponentScore: opponent.score,
              opponentLines: opponent.lines,
            });
            sendJson(opponent.ws, {
              type: 'opponent:topped_out',
              opponentId: player.id,
              opponentName: player.name,
              opponentScore: player.score,
              opponentLines: player.lines,
            });
          } else {
            finishMatchByScore(room);
          }
          break;
        }

        case 'game:finish_early': {
          if (!player.roomCode) return;
          const room = rooms.get(player.roomCode);
          if (!room || room.status !== 'playing') return;

          const opponent = getOpponent(room, player.id);
          if (opponent && opponent.aliveInMatch) return;

          if (typeof msg.score === 'number') player.score = Math.max(0, Math.floor(msg.score));
          if (typeof msg.lines === 'number') player.lines = Math.max(0, Math.floor(msg.lines));
          if (typeof msg.level === 'number') player.level = Math.max(1, Math.floor(msg.level));
          player.aliveInMatch = false;

          finishMatchByScore(room);
          break;
        }

        case 'match:rematch': {
          if (!player.roomCode) return;
          const room = rooms.get(player.roomCode);
          if (!room || room.status !== 'finished') return;

          player.rematchRequested = true;
          broadcastRoomState(room);

          if (room.players.size === 2 && Array.from(room.players.values()).every((p) => p.rematchRequested)) {
            startMatchCountdown(room);
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      removePlayerFromRoom(player, true);
    });

    ws.on('error', () => {
      clients.delete(ws);
      removePlayerFromRoom(player, true);
    });
  });

  // Heartbeat để dọn dẹp kết nối chết
  const heartbeatInterval = setInterval(() => {
    for (const [ws, player] of clients.entries()) {
      if (!player.isAlive) {
        clients.delete(ws);
        removePlayerFromRoom(player, true);
        ws.terminate();
        continue;
      }
      player.isAlive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 20000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server, path: '/vite-hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1d',
        etag: true,
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`🚀 BlockDrop Tetris server running (${isProd ? 'production' : 'development'}) on http://${HOST}:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
