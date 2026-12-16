import { describe, it, expect } from 'vitest';
import {
  BOARD_BUFFER_ROWS,
  BOARD_COLS,
  BOARD_TOTAL_ROWS,
  calcBossDamage,
  calcMpFrequencyMultiplier,
  clampTsunamiBand,
  countBoardHoles,
  countRemainingBlocks,
  getMpCurrentSpeedMultiplier,
  isCeilingExceeded,
  recordMpLineClear,
  type MpClearLogEntry,
} from './gameRules';
import { getVnDateParts, normalizeAccountKey, parseLocalSessionToken } from './firebaseClient';

function createEmptyGrid(rows = BOARD_TOTAL_ROWS, cols = BOARD_COLS): number[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

describe('Multiplayer Top-Out Boundary Rule', () => {
  it('allows touching the top visible line (targetY === BUFFER_ROWS) without losing', () => {
    expect(isCeilingExceeded(BOARD_BUFFER_ROWS, 'multiplayer')).toBe(false);
    expect(isCeilingExceeded(BOARD_BUFFER_ROWS + 1, 'multiplayer')).toBe(false);
  });

  it('triggers top-out only when going past the top visible line (targetY < BUFFER_ROWS)', () => {
    expect(isCeilingExceeded(BOARD_BUFFER_ROWS - 1, 'multiplayer')).toBe(true);
    expect(isCeilingExceeded(0, 'multiplayer')).toBe(true);
  });

  it('uses buffer ceiling (targetY < 0) for classic and boss modes', () => {
    expect(isCeilingExceeded(0, 'classic')).toBe(false);
    expect(isCeilingExceeded(-1, 'classic')).toBe(true);
    expect(isCeilingExceeded(0, 'boss')).toBe(false);
    expect(isCeilingExceeded(-1, 'boss')).toBe(true);
  });
});

describe('Multiplayer Frequency Score Multiplier', () => {
  it('starts at 1x on the first clear and grows with rapid clears inside 10s', () => {
    const log: MpClearLogEntry[] = [];
    expect(recordMpLineClear(log, 1, 1000)).toBe(1);
    const second = recordMpLineClear(log, 2, 2200); // 1.2s gap -> rapid
    expect(second).toBeGreaterThan(1.5);

    const third = recordMpLineClear(log, 4, 3500);
    expect(third).toBeGreaterThan(second);
    expect(third).toBeLessThanOrEqual(3.5);
  });

  it('caps the multiplier at x3.5 and resets when window expires', () => {
    const log: MpClearLogEntry[] = [];
    let t = 1000;
    for (let i = 0; i < 12; i++) {
      t += 600;
      recordMpLineClear(log, 4, t);
    }
    expect(calcMpFrequencyMultiplier(log, t)).toBe(3.5);
    expect(getMpCurrentSpeedMultiplier(log, t + 11000)).toBe(1);
  });
});

describe('Board Analysis & Boss Mechanics', () => {
  it('counts holes and remaining blocks accurately when clearing rows', () => {
    const grid = createEmptyGrid();
    grid[19][0] = 1; // block above hole
    grid[20][0] = 0; // hole at row 20, col 0
    grid[21].fill(1); // full bottom row except we test excluding row 21
    grid[21][0] = 1;

    expect(countBoardHoles(grid)).toBe(1);
    expect(countRemainingBlocks(grid, [21])).toBe(1);
  });

  it('scales boss damage positively with accumulated score and combo', () => {
    const low = calcBossDamage(4, 1, 0);
    const high = calcBossDamage(4, 3, 20000);
    expect(high.totalDmg).toBeGreaterThan(low.totalDmg);
    expect(high.dmgBoostPct).toBe(200);
  });

  it('allows Leviathan tsunami wave across any valid visible row height', () => {
    const topBand = clampTsunamiBand(BOARD_BUFFER_ROWS, 3);
    expect(topBand.startRow).toBe(BOARD_BUFFER_ROWS);
    expect(topBand.endRow).toBe(BOARD_BUFFER_ROWS + 2);

    const bottomBand = clampTsunamiBand(99, 4);
    expect(bottomBand.endRow).toBe(BOARD_TOTAL_ROWS - 1);
    expect(bottomBand.startRow).toBe(BOARD_TOTAL_ROWS - 4);
  });
});

describe('Account & Vietnam Time Keys', () => {
  it('normalizes account keys and parses local static session tokens safely', () => {
    expect(normalizeAccountKey('  Minh_Do.1  ')).toBe('minh_do.1');
    expect(parseLocalSessionToken('local:Minh_Do')).toEqual({
      id: 'minh_do',
      username: 'Minh_Do',
    });
    expect(parseLocalSessionToken('local:bad name!')).toBeNull();
  });

  it('computes consistent Vietnam dayKey and weekKey in Asia/Ho_Chi_Minh timezone', () => {
    // 2026-12-14 17:30 UTC == 2026-12-15 00:30 UTC+7
    const utcMs = Date.UTC(2026, 11, 14, 17, 30, 0);
    const parts = getVnDateParts(utcMs);
    expect(parts.dayKey).toBe('2026-12-15');
    expect(parts.date).toBe('15/12/2026');
    expect(parts.weekKey).toMatch(/^2026-W\d{2}$/);
  });
});
