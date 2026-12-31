const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../cat-stamp-hunt/logic.js');

test('all maps pass structure and reachability validation', () => {
  assert.deepEqual(Logic.validateMaps(), []);
});

test('maps use the expected dimensions', () => {
  assert.equal(Logic.MAPS.length, 3);
  Logic.MAPS.forEach((map) => {
    assert.equal(map.length, Logic.MAP_HEIGHT);
    map.forEach((row) => assert.equal(row.length, Logic.MAP_WIDTH));
  });
  assert.equal(Logic.CANVAS_WIDTH, 960);
  assert.equal(Logic.CANVAS_HEIGHT, 560);
});

test('stamp targets advance through the three floors', () => {
  for (let stampCount = 0; stampCount < 6; stampCount += 1) {
    const target = Logic.getStampTarget(stampCount);
    assert.equal(target.stampNumber, stampCount + 1);
    assert.equal(target.floorIndex, Math.floor(stampCount / 2));
    assert.equal(Logic.isStampActive(stampCount, target.stampNumber), true);
  }
  assert.equal(Logic.getStampTarget(6), null);
});

test('new floors unlock after two and four stamps', () => {
  assert.equal(Logic.maxUnlockedFloor(0), 0);
  assert.equal(Logic.maxUnlockedFloor(1), 0);
  assert.equal(Logic.maxUnlockedFloor(2), 1);
  assert.equal(Logic.maxUnlockedFloor(3), 1);
  assert.equal(Logic.maxUnlockedFloor(4), 2);
  assert.equal(Logic.maxUnlockedFloor(6), 2);
});

test('score includes stamps, fish and a decreasing time bonus', () => {
  assert.equal(Logic.calculateScore(6, 9, 60), 6300);
  assert.equal(Logic.calculateScore(6, 9, 400), 3900);
  assert.equal(Logic.calculateScore(0, 0, 0), 3000);
});

test('time formatting handles minutes and invalid values', () => {
  assert.equal(Logic.formatTime(0), '00:00');
  assert.equal(Logic.formatTime(65.9), '01:05');
  assert.equal(Logic.formatTime(-10), '00:00');
});

test('solid tiles block movement while floors and stairs are walkable', () => {
  assert.equal(Logic.isSolidChar('#'), true);
  assert.equal(Logic.isSolidChar('d'), true);
  assert.equal(Logic.isSolidChar('3'), true);
  assert.equal(Logic.isSolidChar('.'), false);
  assert.equal(Logic.isSolidChar('S'), false);
  assert.equal(Logic.isSolidChar('f'), false);
});

test('circle collision detects walls and allows open corridors', () => {
  const map = Logic.MAPS[0];
  const start = Logic.findChar(map, 'P');
  assert.equal(Logic.canOccupy(map, start.x, start.y, 13), true);
  assert.equal(Logic.canOccupy(map, 7 * Logic.TILE_SIZE + 20, 1 * Logic.TILE_SIZE + 20, 13), false);
  assert.equal(Logic.canOccupy(map, 12 * Logic.TILE_SIZE + 20, 6 * Logic.TILE_SIZE + 20, 13), true);
});

test('each floor has a large reachable area from its staircase', () => {
  Logic.MAPS.forEach((map) => {
    const stairs = Logic.findChar(map, 'S');
    const reached = Logic.getReachableTiles(map, stairs);
    assert.ok(reached.size > 200);
  });
});
