// A8 is 0, H1 is 63. Empty = -1, White = 0, Black = 1.
const Corners = (() => {
  const variants = {
    classic4: 'Classic 3×4',
    classic3: 'Classic 3×3',
    diagonal4: 'Diagonal 3×4',
    diagonal3: 'Diagonal 3×3',
  };
  const squares = Array.from({ length: 64 }, (_, i) => i);
  const coord = (i) => 'ABCDEFGH'[i % 8] + (8 - (i >> 3));
  const notation = (path) => path.map(coord).join(' → ');
  const directions = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  const edges = [4, 8].map((n) =>
    squares.map((i) => {
      const at = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1);
      const x = i % 8,
        y = i >> 3;
      return directions
        .slice(0, n)
        .map(([a, b]) => [at(x + a, y + b), at(x + 2 * a, y + 2 * b)])
        .filter(([j]) => j >= 0);
    }),
  );
  const regions = {};
  for (const v of Object.keys(variants)) {
    const top = squares.filter((i) => i < 24 && i % 8 < Number(v.at(-1)));
    regions[v] = [top, top.map((i) => 63 - i)];
  }
  function settings({ variant = 'classic4', deadline = 40, limit = 0, repetition = true } = {}) {
    if (
      typeof variant !== 'string' ||
      !Object.hasOwn(variants, variant) ||
      ![deadline, limit].every((n) => Number.isInteger(n) && n >= 0 && n <= 500) ||
      typeof repetition !== 'boolean'
    )
      throw Error('Invalid rules');
    return { variant, deadline, limit, repetition };
  }
  const getTargetRegion = (s, p) => regions[s.rules.variant][p];
  const neighbors = (s, i) => edges[+s.rules.variant.startsWith('diagonal')][i];
  const count = (s, p, area = p) => getTargetRegion(s, area).reduce((n, i) => n + (s.board[i] === p), 0);
  function calculateProgress(s, p) {
    const total = getTargetRegion(s, p).length,
      inside = count(s, p);
    return { inside, total, outside: total - inside, home: count(s, p, 1 - p) };
  }
  const hashPosition = (s) => s.turn + ':' + s.board.map((v) => '.WB'[v + 1]).join('');
  function createInitialState(options) {
    const s = {
      rules: settings(options),
      board: Array(64).fill(-1),
      turn: 0,
      history: [],
      winner: null,
      reason: '',
      final: false,
    };
    for (const p of [0, 1]) for (const i of getTargetRegion(s, 1 - p)) s.board[i] = p;
    s.positions = [hashPosition(s)];
    return s;
  }
  const valid = (n) => Number.isInteger(n) && n >= 0 && n < 64;
  const isJump = (a, b) => Math.max(Math.abs((a % 8) - (b % 8)), Math.abs((a >> 3) - (b >> 3))) === 2;
  const jumps = (path) => (isJump(path[0], path[1]) ? path.length - 1 : 0);
  function getLegalSteps(s, i) {
    if (s.winner !== null || !valid(i) || s.board[i] !== s.turn) return [];
    return neighbors(s, i)
      .map(([j]) => j)
      .filter((j) => s.board[j] === -1);
  }
  // The original square is vacant after takeoff. All other previous
  // landings were empty on the original board and cannot be revisited.
  function hops(s, i, origin, seen) {
    const out = [];
    for (const [over, to] of neighbors(s, i))
      if (to >= 0 && over !== origin && s.board[over] !== -1 && s.board[to] === -1 && !seen.has(to))
        out.push(to);
    return out;
  }
  function validateMove(s, path) {
    if (
      !Array.isArray(path) ||
      path.length < 2 ||
      path.length > 64 ||
      !path.every(valid) ||
      s.winner !== null ||
      s.board[path[0]] !== s.turn
    )
      return false;
    if (path.length === 2 && getLegalSteps(s, path[0]).includes(path[1])) return true;
    const seen = new Set([path[0]]);
    for (let i = 1; i < path.length; i++) {
      if (!hops(s, path[i - 1], path[0], seen).includes(path[i])) return false;
      seen.add(path[i]);
    }
    return true;
  }
  function getLegalJumps(s, path) {
    if (Number.isInteger(path)) path = [path];
    if (
      !path.length ||
      s.winner !== null ||
      s.board[path[0]] !== s.turn ||
      (path.length > 1 && (!jumps(path) || !validateMove(s, path)))
    )
      return [];
    return hops(s, path.at(-1), path[0], new Set(path));
  }
  // One shortest route per endpoint. A manual prefix fixes earlier choices.
  function getReachableDestinations(s, from, prefix = [from]) {
    const paths = new Map();
    if (s.winner !== null || !valid(from) || s.board[from] !== s.turn || prefix[0] !== from) return paths;
    if (prefix.length > 1 && (!validateMove(s, prefix) || !jumps(prefix))) return paths;
    if (prefix.length === 1) for (const j of getLegalSteps(s, from)) paths.set(j, [from, j]);
    const queue = [prefix],
      seen = new Set(prefix);
    for (let k = 0; k < queue.length; k++) {
      const path = queue[k];
      for (const j of hops(s, path.at(-1), from, seen)) {
        seen.add(j);
        const next = path.concat(j);
        paths.set(j, next);
        queue.push(next);
      }
    }
    return paths;
  }
  function findJumpPath(s, from, to, prefix) {
    const path = getReachableDestinations(s, from, prefix).get(to);
    return path && jumps(path) ? path : null;
  }
  function getLegalMoves(s) {
    const moves = [];
    for (const i of squares)
      if (s.board[i] === s.turn) moves.push(...getReachableDestinations(s, i).values());
    return moves;
  }
  function blocked(s) {
    return !s.board.some(
      (v, i) => v === s.turn && (getLegalSteps(s, i).length || getLegalJumps(s, i).length),
    );
  }
  function end(s, winner, reason) {
    return { ...s, winner, reason };
  }
  function applyMove(s, path) {
    if (!validateMove(s, path)) throw Error('Illegal move');
    const p = s.turn,
      board = s.board.slice();
    board[path[0]] = -1;
    board[path.at(-1)] = p;
    const t = { ...s, board, turn: 1 - p, history: s.history.concat([path.slice()]) };
    const hash = hashPosition(t);
    t.positions = s.positions.concat(hash);
    const turns = Math.ceil(t.history.length / 2);
    if (s.rules.deadline && turns >= s.rules.deadline && count(t, p, 1 - p))
      return end(t, 1 - p, 'Home deadline');
    const full = count(t, p) === getTargetRegion(t, p).length;
    if (s.final) return end(t, full ? -1 : 0, full ? 'Both corners filled' : 'White finished');
    if (full && p === 1) return end(t, 1, 'Black finished');
    if (full) t.final = true;
    if (blocked(t)) return end(t, p, 'No legal move');
    if (!t.final && s.rules.repetition && s.positions.indexOf(hash) !== s.positions.lastIndexOf(hash))
      return end(t, -1, 'Threefold repetition');
    if (p === 1 && s.rules.limit && turns >= s.rules.limit) return end(t, -1, 'Turn limit');
    return t;
  }
  function replay(s, n = s.history.length) {
    return s.history.slice(0, n).reduce(applyMove, createInitialState(s.rules));
  }
  const undoMove = (s) => replay(s, Math.max(0, s.history.length - 1));
  function record(stats = {}, s, p, level) {
    const own = s.history.filter((_, i) => i % 2 === p),
      win = s.winner === p,
      draw = s.winner === -1;
    const update = (old = {}) => {
      const streak = win ? (old.streak || 0) + 1 : 0;
      return {
        played: (old.played || 0) + 1,
        wins: (old.wins || 0) + Number(win),
        draws: (old.draws || 0) + Number(draw),
        losses: (old.losses || 0) + Number(!win && !draw),
        streak,
        best: Math.max(streak, old.best || 0),
        moves: (old.moves || 0) + own.length,
        fastest: win ? Math.min(old.fastest ?? Infinity, own.length) : old.fastest,
        longest: own.reduce((n, m) => Math.max(n, jumps(m)), old.longest || 0),
        jumps: own.reduce((n, m) => n + jumps(m), old.jumps || 0),
      };
    };
    const v = s.rules.variant,
      ai = { ...stats.ai };
    if (win && level) ai[level] = (ai[level] || 0) + 1;
    return { ...update(stats), ai, variants: { ...stats.variants, [v]: update(stats.variants?.[v]) } };
  }
  return {
    variants,
    settings,
    coord,
    notation,
    neighbors,
    jumps,
    createInitialState,
    getLegalMoves,
    getLegalSteps,
    getLegalJumps,
    getReachableDestinations,
    findJumpPath,
    validateMove,
    applyMove,
    undoMove,
    getTargetRegion,
    calculateProgress,
    checkVictory: (s) => (s.winner === 0 || s.winner === 1 ? s.winner : null),
    checkDraw: (s) => s.winner === -1,
    serializeState: JSON.stringify,
    deserializeState: JSON.parse,
    hashPosition,
    replay,
    end,
    record,
  };
})();
if (typeof module !== 'undefined') module.exports = Corners;
