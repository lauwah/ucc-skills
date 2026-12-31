(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.UCCGameLogic = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TILE_SIZE = 40;
  const MAP_WIDTH = 24;
  const MAP_HEIGHT = 14;
  const CANVAS_WIDTH = MAP_WIDTH * TILE_SIZE;
  const CANVAS_HEIGHT = MAP_HEIGHT * TILE_SIZE;
  const FLOOR_NAMES = ['地下大堂', '1樓教學大樓', '2樓活動中心'];
  const MAPS = [
    [
      '########################',
      '#......#........#......#',
      '#.P....#....1...#....S.#',
      '#..dd..#.pp.....#.cc...#',
      '#..dd..#........#.cc...#',
      '#......#........#......#',
      '#......................#',
      '#......................#',
      '#..f...#........#..f...#',
      '#......#..tttt..#......#',
      '#......#........#...2..#',
      '#......#........#......#',
      '#......#....f...#......#',
      '########################'
    ],
    [
      '########################',
      '#...........#..........#',
      '#..bb...3..f#........S.#',
      '#..bb.......#..........#',
      '#.#####..........#####.#',
      '#......................#',
      '#........dd..dd....p...#',
      '#..................p...#',
      '#....f.................#',
      '#.#####..........#####.#',
      '#...........#.......4..#',
      '#.......cc..#.cc.......#',
      '#...........#.....f....#',
      '########################'
    ],
    [
      '########################',
      '#......................#',
      '#...........f......5.S.#',
      '#..p................p..#',
      '#......................#',
      '#......................#',
      '#......####..####......#',
      '#........tt..tt........#',
      '#....#............#.f..#',
      '#....#............#....#',
      '#....#..cc....cc..#....#',
      '#.bb.#............#....#',
      '#...6#............#.f..#',
      '########################'
    ]
  ];
  const SOLID_CHARS = new Set(['#', 'd', 'b', 'p', 'c', 't', '1', '2', '3', '4', '5', '6']);

  function isSolidChar(char) {
    return SOLID_CHARS.has(char);
  }

  function findAll(map, char) {
    const matches = [];
    for (let row = 0; row < map.length; row += 1) {
      for (let col = 0; col < map[row].length; col += 1) {
        if (map[row][col] === char) {
          matches.push({
            row,
            col,
            x: col * TILE_SIZE + TILE_SIZE / 2,
            y: row * TILE_SIZE + TILE_SIZE / 2
          });
        }
      }
    }
    return matches;
  }

  function findChar(map, char) {
    return findAll(map, char)[0] || null;
  }

  function maxUnlockedFloor(stampCount) {
    if (stampCount >= 4) return 2;
    if (stampCount >= 2) return 1;
    return 0;
  }

  function isStampActive(stampCount, stampNumber) {
    return stampNumber === stampCount + 1;
  }

  function calculateScore(stampCount, fishCount, elapsedSeconds) {
    const timeBonus = Math.max(0, 3000 - Math.floor(elapsedSeconds) * 10);
    return stampCount * 500 + fishCount * 100 + timeBonus;
  }

  function formatTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  function canOccupy(map, x, y, radius) {
    if (x - radius < 0 || y - radius < 0 || x + radius > CANVAS_WIDTH || y + radius > CANVAS_HEIGHT) {
      return false;
    }
    const minCol = Math.floor((x - radius) / TILE_SIZE);
    const maxCol = Math.floor((x + radius) / TILE_SIZE);
    const minRow = Math.floor((y - radius) / TILE_SIZE);
    const maxRow = Math.floor((y + radius) / TILE_SIZE);
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        if (!isSolidChar(map[row][col])) continue;
        const rectX = col * TILE_SIZE;
        const rectY = row * TILE_SIZE;
        const closestX = Math.max(rectX, Math.min(x, rectX + TILE_SIZE));
        const closestY = Math.max(rectY, Math.min(y, rectY + TILE_SIZE));
        const dx = x - closestX;
        const dy = y - closestY;
        if (dx * dx + dy * dy < radius * radius) return false;
      }
    }
    return true;
  }

  function getReachableTiles(map, start) {
    const queue = [[start.row, start.col]];
    const reached = new Set([`${start.row},${start.col}`]);
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (queue.length > 0) {
      const [row, col] = queue.shift();
      for (const [dr, dc] of directions) {
        const nextRow = row + dr;
        const nextCol = col + dc;
        const key = `${nextRow},${nextCol}`;
        if (nextRow < 0 || nextRow >= MAP_HEIGHT || nextCol < 0 || nextCol >= MAP_WIDTH) continue;
        if (reached.has(key) || isSolidChar(map[nextRow][nextCol])) continue;
        reached.add(key);
        queue.push([nextRow, nextCol]);
      }
    }
    return reached;
  }

  function getStampTarget(stampCount) {
    const stampNumber = stampCount + 1;
    if (stampNumber > 6) return null;
    const floorIndex = Math.floor(stampCount / 2);
    const position = findChar(MAPS[floorIndex], String(stampNumber));
    if (!position) return null;
    return { floorIndex, stampNumber, ...position };
  }

  function validateMaps(maps = MAPS) {
    const errors = [];
    if (maps.length !== 3) errors.push(`Expected 3 floors, received ${maps.length}`);
    maps.forEach((map, floorIndex) => {
      if (map.length !== MAP_HEIGHT) errors.push(`Floor ${floorIndex} has ${map.length} rows`);
      map.forEach((row, rowIndex) => {
        if (row.length !== MAP_WIDTH) errors.push(`Floor ${floorIndex} row ${rowIndex} has width ${row.length}`);
      });
      const stairs = findAll(map, 'S');
      if (stairs.length !== 1) errors.push(`Floor ${floorIndex} must have one staircase`);
      const fish = findAll(map, 'f');
      if (fish.length !== 3) errors.push(`Floor ${floorIndex} must have three fish biscuits`);
      const expectedStamps = [String(floorIndex * 2 + 1), String(floorIndex * 2 + 2)];
      const stamps = [];
      for (let number = 1; number <= 6; number += 1) {
        const found = findAll(map, String(number));
        if (found.length > 0) stamps.push(String(number));
      }
      if (JSON.stringify(stamps) !== JSON.stringify(expectedStamps)) {
        errors.push(`Floor ${floorIndex} stamps should be ${expectedStamps.join(', ')}`);
      }
      if (stairs.length === 1) {
        const reached = getReachableTiles(map, stairs[0]);
        fish.forEach((item) => {
          if (!reached.has(`${item.row},${item.col}`)) errors.push(`Floor ${floorIndex} fish at ${item.row},${item.col} is unreachable`);
        });
        for (const stamp of expectedStamps) {
          const position = findChar(map, stamp);
          if (!position) continue;
          const adjacent = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => reached.has(`${position.row + dr},${position.col + dc}`));
          if (!adjacent) errors.push(`Floor ${floorIndex} stamp ${stamp} has no reachable interaction tile`);
        }
      }
    });
    if (maps[0]) {
      const starts = findAll(maps[0], 'P');
      if (starts.length !== 1) errors.push('The first floor must have one player start');
    }
    return errors;
  }

  return {
    TILE_SIZE,
    MAP_WIDTH,
    MAP_HEIGHT,
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    FLOOR_NAMES,
    MAPS,
    isSolidChar,
    findAll,
    findChar,
    maxUnlockedFloor,
    isStampActive,
    calculateScore,
    formatTime,
    canOccupy,
    getReachableTiles,
    getStampTarget,
    validateMaps
  };
});
