import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMonthGrid, formatIndonesianFullDate, isSameDay, shiftMonth } from './calendar';

test('buildMonthGrid always produces 42 Monday-first cells and marks today', () => {
  const today = new Date(2026, 11, 24); // Thursday, 24 Dec 2026
  const grid = buildMonthGrid(2026, 11, today);
  assert.equal(grid.length, 42);
  // 1 Dec 2026 is Tuesday -> index 0 is Monday 30 Nov 2026
  assert.equal(grid[0].day, 30);
  assert.equal(grid[0].isCurrentMonth, false);
  assert.equal(grid[1].day, 1);
  assert.equal(grid[1].isCurrentMonth, true);

  const todayCells = grid.filter((c) => c.isToday);
  assert.equal(todayCells.length, 1);
  assert.equal(isSameDay(todayCells[0].date, today), true);
});

test('shiftMonth handles year rollover cleanly', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, monthIndex: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, monthIndex: 11 });
});

test('formatIndonesianFullDate returns human readable Indonesian date', () => {
  assert.equal(formatIndonesianFullDate(new Date(2026, 11, 24)), 'Kamis, 24 Desember 2026');
});
