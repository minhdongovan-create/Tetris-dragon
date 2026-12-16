export const BOARD_COLS = 10;
export const BOARD_VISIBLE_ROWS = 20;
export const BOARD_BUFFER_ROWS = 2;
export const BOARD_TOTAL_ROWS = BOARD_VISIBLE_ROWS + BOARD_BUFFER_ROWS;
export const MP_CLEAR_FREQ_WINDOW_MS = 10000;

export interface MpClearLogEntry {
  time: number;
  lines: number;
  gapMs: number | null;
}

export function calcMpFrequencyMultiplier(
  clearLog: MpClearLogEntry[],
  nowMs: number
): number {
  if (!Array.isArray(clearLog) || clearLog.length === 0) return 1;
  const cutoff = nowMs - MP_CLEAR_FREQ_WINDOW_MS;
  const active = clearLog.filter((entry) => entry && entry.time >= cutoff);
  if (active.length <= 1) return 1;

  const recentClears = active.length;
  const recentLines = active.reduce((sum, entry) => sum + (entry.lines || 0), 0);
  const latest = active[active.length - 1];
  const gapMs = typeof latest.gapMs === 'number' ? latest.gapMs : null;

  let gapBonus = 0;
  if (gapMs !== null) {
    if (gapMs <= 1800) gapBonus = 0.35;
    else if (gapMs <= 3000) gapBonus = 0.2;
    else if (gapMs <= 4500) gapBonus = 0.1;
  }

  const freqBonus = (recentClears - 1) * 0.25 + Math.max(0, recentLines - 2) * 0.08;
  const raw = 1 + freqBonus + gapBonus;
  return Math.min(3.5, Math.round(raw * 20) / 20);
}

export function recordMpLineClear(
  clearLog: MpClearLogEntry[],
  clearedCount: number,
  nowMs: number
): number {
  if (!Array.isArray(clearLog) || clearedCount <= 0) return 1;
  const cutoff = nowMs - MP_CLEAR_FREQ_WINDOW_MS;
  while (clearLog.length > 0 && clearLog[0].time < cutoff) {
    clearLog.shift();
  }
  const prev = clearLog.length > 0 ? clearLog[clearLog.length - 1] : null;
  const gapMs = prev ? Math.max(0, nowMs - prev.time) : null;
  clearLog.push({ time: nowMs, lines: clearedCount, gapMs });
  return calcMpFrequencyMultiplier(clearLog, nowMs);
}

export function getMpCurrentSpeedMultiplier(
  clearLog: MpClearLogEntry[],
  nowMs: number
): number {
  if (!Array.isArray(clearLog)) return 1;
  const cutoff = nowMs - MP_CLEAR_FREQ_WINDOW_MS;
  while (clearLog.length > 0 && clearLog[0].time < cutoff) {
    clearLog.shift();
  }
  return calcMpFrequencyMultiplier(clearLog, nowMs);
}

/**
 * Top-out rule:
 * - Multiplayer: block must cross past the top visible border (targetY < BUFFER_ROWS) to lose;
 *   touching the border row (targetY === BUFFER_ROWS) does NOT lose.
 * - Classic / Boss: exceeding the 2-row buffer (targetY < 0) triggers top-out.
 */
export function isCeilingExceeded(
  targetY: number,
  gameMode: 'classic' | 'boss' | 'multiplayer',
  bufferRows = BOARD_BUFFER_ROWS
): boolean {
  return gameMode === 'multiplayer' ? targetY < bufferRows : targetY < 0;
}

export function countBoardHoles(
  grid: number[][],
  excludedRows: number[] | null = null,
  cols = BOARD_COLS,
  totalRows = BOARD_TOTAL_ROWS
): number {
  if (!Array.isArray(grid)) return 0;
  const excludedSet = excludedRows ? new Set(excludedRows) : null;
  let holes = 0;
  for (let x = 0; x < cols; x++) {
    let seenBlock = false;
    for (let y = 0; y < totalRows; y++) {
      if (excludedSet && excludedSet.has(y)) continue;
      const row = grid[y];
      const filled = Boolean(row && row[x] !== 0);
      if (filled) {
        seenBlock = true;
      } else if (seenBlock) {
        holes++;
      }
    }
  }
  return holes;
}

export function countRemainingBlocks(
  grid: number[][],
  excludedRows: number[] | null = null,
  cols = BOARD_COLS,
  totalRows = BOARD_TOTAL_ROWS
): number {
  if (!Array.isArray(grid)) return 0;
  const excludedSet = excludedRows ? new Set(excludedRows) : null;
  let blocks = 0;
  for (let y = 0; y < totalRows; y++) {
    if (excludedSet && excludedSet.has(y)) continue;
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < cols; x++) {
      if (row[x] !== 0) blocks++;
    }
  }
  return blocks;
}

export function calcBossDamage(
  clearedCount: number,
  combo: number,
  currentScore: number
): { totalDmg: number; dmgBoostPct: number } {
  const dmgTable = [0, 1500, 3800, 8000, 16000];
  const baseDmg = dmgTable[clearedCount] || 16000;
  const comboDmg = combo > 1 ? (combo - 1) * 1200 : 0;
  const scoreMultiplier = 1 + currentScore / 10000;
  const scoreFlatBonus = Math.floor(currentScore * 0.2);
  const totalDmg = Math.round((baseDmg + comboDmg + scoreFlatBonus) * scoreMultiplier);
  const dmgBoostPct = Math.round((scoreMultiplier - 1) * 100);
  return { totalDmg, dmgBoostPct };
}

export function clampTsunamiBand(
  startRow: number,
  bandHeight: number,
  bufferRows = BOARD_BUFFER_ROWS,
  totalRows = BOARD_TOTAL_ROWS
): { startRow: number; endRow: number } {
  const safeHeight = Math.max(1, Math.min(totalRows - bufferRows, Math.floor(bandHeight)));
  const maxStart = totalRows - safeHeight;
  const clampedStart = Math.max(bufferRows, Math.min(maxStart, Math.floor(startRow)));
  return {
    startRow: clampedStart,
    endRow: Math.min(totalRows - 1, clampedStart + safeHeight - 1),
  };
}

export const gameRules = {
  BOARD_COLS,
  BOARD_VISIBLE_ROWS,
  BOARD_BUFFER_ROWS,
  BOARD_TOTAL_ROWS,
  MP_CLEAR_FREQ_WINDOW_MS,
  calcMpFrequencyMultiplier,
  recordMpLineClear,
  getMpCurrentSpeedMultiplier,
  isCeilingExceeded,
  countBoardHoles,
  countRemainingBlocks,
  calcBossDamage,
  clampTsunamiBand,
};

if (typeof window !== 'undefined') {
  (window as unknown as { gameRules?: typeof gameRules }).gameRules = gameRules;
}
