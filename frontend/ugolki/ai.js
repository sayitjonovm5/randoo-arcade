const CornersAI = (() => {
  const R = typeof require === 'function' ? require('./rules') : Corners;
  const budgets = [0, 100, 250, 750, 2000, 5000];
  const names = ['', 'Beginner', 'Easy', 'Medium', 'Hard', 'Expert'];
  function rng(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  const distance = (a, b, diag) => {
    const x = Math.abs((a % 8) - (b % 8)),
      y = Math.abs((a >> 3) - (b >> 3));
    return diag ? Math.max(x, y) : x + y;
  };
  // Hungarian shortest augmenting path, with row and column potentials.
  function assignment(pieces, targets, diag) {
    const n = pieces.length;
    const zeros = () => Array(n + 1).fill(0);
    const u = zeros(),
      v = zeros(),
      owner = zeros(),
      prev = zeros();
    for (let i = 1; i <= n; i++) {
      owner[0] = i;
      let col = 0;
      const slack = zeros().fill(Infinity),
        used = zeros();
      do {
        used[col] = 1;
        const row = owner[col];
        let delta = Infinity,
          next = 0;
        for (let j = 1; j <= n; j++)
          if (!used[j]) {
            const cost = distance(pieces[row - 1], targets[j - 1], diag) - u[row] - v[j];
            if (cost < slack[j]) {
              slack[j] = cost;
              prev[j] = col;
            }
            if (slack[j] < delta) {
              delta = slack[j];
              next = j;
            }
          }
        for (let j = 0; j <= n; j++) {
          if (used[j]) {
            u[owner[j]] += delta;
            v[j] -= delta;
          } else slack[j] -= delta;
        }
        col = next;
      } while (owner[col]);
      do {
        const j = prev[col];
        owner[col] = owner[j];
        col = j;
      } while (col);
    }
    return -v[0];
  }
  function side(s, p, deep = true) {
    const target = R.getTargetRegion(s, p),
      progress = R.calculateProgress(s, p);
    const late = progress.outside <= 4,
      diag = s.rules.variant.startsWith('diagonal');
    const pieces = [],
      moves = { ...s, turn: p };
    let value = 0,
      mobility = 0,
      best = 0;
    for (let i = 0; i < 64; i++)
      if (s.board[i] === p) {
        pieces.push(i);
        const d = distance(i, target[0], false);
        const inside = target.includes(i);
        let links = 0,
          bridges = 0;
        for (const [j, k] of R.neighbors(s, i)) {
          if (s.board[j] !== -1) {
            links++;
            if (k >= 0 && s.board[k] === -1 && distance(k, target[0], false) < d) bridges++;
          }
        }
        value -= d * 1.5;
        if (inside) value += (late ? 15 : 6) + (6 - d) * 2;
        else {
          value += Math.min(links, 3) * 0.7 + bridges * 1.7;
          if (!links) value -= d * 0.6;
        }
        if (deep) {
          const paths = R.getReachableDestinations(moves, i);
          mobility += paths.size;
          if (!paths.size && !inside) value -= 5;
          for (const [j, path] of paths) {
            const gain = d - distance(j, target[0], false);
            if (gain > 0 && R.jumps(path)) best = Math.max(best, gain + path.length * 0.2);
          }
        }
      }
    value -= assignment(pieces, target, diag) * (late ? 10 : 6);
    const left = s.rules.deadline - Math.floor((s.history.length + 1 - p) / 2);
    if (s.rules.deadline) value -= progress.home * Math.max(1, 25 - 2 * left);
    return value + mobility * (late ? 0.05 : 0.19) + best * 1.7;
  }
  function evaluate(s, p = s.turn, deep = true) {
    if (s.winner !== null) return s.winner === -1 ? 0 : s.winner === p ? 100000 : -100000;
    if (s.final) return p === 0 ? 80000 : -80000;
    return side(s, p, deep) - side(s, 1 - p, deep);
  }
  function order(s) {
    const home = R.getTargetRegion(s, 1 - s.turn),
      target = R.getTargetRegion(s, s.turn);
    const urgent = s.rules.deadline && s.rules.deadline - Math.floor(s.history.length / 2) <= 6;
    return R.getLegalMoves(s)
      .map((path) => {
        const a = path[0],
          b = path.at(-1),
          d = (i) => distance(i, target[0], false);
        const score =
          (d(a) - d(b)) * 4 +
          d(a) * 0.45 +
          R.jumps(path) +
          (target.includes(b) - target.includes(a)) * 8 +
          (home.includes(a) - home.includes(b)) * (urgent ? 80 : 4);
        return { path, score };
      })
      .sort((a, b) => b.score - a.score);
  }
  function choose(s, options = {}) {
    const level = options.level || 3,
      random = options.random || Math.random;
    const start = performance.now(),
      deadline = start + (options.ms ?? budgets[level]);
    const method = options.method || (level === 5 ? 'mcts' : 'alpha');
    let nodes = 0,
      depth = 0;
    const stop = {},
      cache = new Map(),
      table = new Map();
    function tick() {
      if (options.cancelled?.()) throw Error('Cancelled');
      if (nodes >= (options.nodes ?? Infinity) || performance.now() >= deadline) throw stop;
      nodes++;
    }
    const root = order(s);
    if (!root.length) throw Error('No legal move');
    let move = root[0].path;
    const result = () => ({ move, nodes, depth, ms: performance.now() - start });
    if (options.cancelled?.()) throw Error('Cancelled');
    if (level === 1 || (level === 2 && random() < 0.08)) {
      if (level === 2 || random() < 0.8) move = root[Math.floor(random() * root.length)].path;
      return result();
    }
    function score(t) {
      const key = t.positions.at(-1);
      if (t.winner !== null || t.final) return evaluate(t);
      if (!cache.has(key)) {
        if (cache.size >= 18000) cache.clear();
        cache.set(key, evaluate(t, t.turn, level >= 3));
      }
      return cache.get(key);
    }
    function search(t, d, alpha, beta) {
      tick();
      if (t.winner !== null || !d) return score(t);
      const key = t.positions.at(-1) + '/' + t.history.length + '/' + d;
      if (table.has(key)) return table.get(key);
      const initial = alpha;
      let best = -Infinity;
      const choices = order(t);
      // Keep full-width search near the horizon for Expert tactical replies.
      const width = level === 5 && d === 1 ? choices.length : level === 5 ? 16 : 10;
      for (const { path } of choices.slice(0, width)) {
        const child = R.applyMove(t, path);
        const v = -search(child, d - 1, -beta, -alpha);
        best = Math.max(v, best);
        alpha = Math.max(alpha, v);
        if (alpha >= beta) break;
      }
      if (best > initial && best < beta && table.size < 10000) table.set(key, best);
      return best;
    }
    function child(node, item) {
      const state = R.applyMove(node.state, item.path);
      return { state, visits: 0, total: 0, children: [], path: item.path };
    }
    // UCT with a positional rollout and progressive expansion.
    function monteCarlo(msEnd) {
      const tree = { state: s, children: [], visits: 0, total: 0, choices: root.slice(0, 16) };
      while (tree.visits < 12000 && performance.now() < msEnd) {
        tick();
        let n = tree;
        const trail = [tree];
        while (n.state.winner === null && trail.length < 9) {
          n.choices ||= order(n.state).slice(0, 10);
          if (n.children.length < n.choices.length) {
            const c = child(n, n.choices[n.children.length]);
            n.children.push(c);
            trail.push(c);
            n = c;
            break;
          }
          const sign = n.state.turn === s.turn ? 1 : -1;
          const uct = (c) => (sign * c.total) / c.visits + 1.1 * Math.sqrt(Math.log(n.visits) / c.visits);
          n = n.children.reduce((a, b) => (uct(a) > uct(b) ? a : b));
          trail.push(n);
        }
        let t = n.state;
        for (let k = 0; k < 3 && t.winner === null; k++) {
          const list = order(t);
          t = R.applyMove(t, list[Math.floor(random() * Math.min(3, list.length))].path);
        }
        const v = Math.tanh(evaluate(t, s.turn) / 85);
        for (const c of trail) {
          c.visits++;
          c.total += v;
        }
        depth = Math.max(depth, trail.length - 1);
        const best = tree.children.reduce((a, b) => (a.visits > b.visits ? a : b));
        move = best.path;
        for (const c of tree.children) root.find((x) => x.path === c.path).prior = c.total / c.visits;
      }
    }
    try {
      for (const item of root) {
        tick();
        item.child = R.applyMove(s, item.path);
        if (item.child.final && level >= 3) {
          const canTie = R.getLegalMoves(item.child).some(
            (path) => R.applyMove(item.child, path).winner === -1,
          );
          if (!canTie) {
            move = item.path;
            return result();
          }
        }
        item.value = -score(item.child);
        if (item.child.winner === s.turn) {
          move = item.path;
          return result();
        }
        if (s.positions.includes(item.child.positions.at(-1))) item.penalty = 18;
        item.value -= item.penalty || 0;
        if (item.value > root.find((x) => x.path === move).value) move = item.path;
      }
      depth = 1;
      root.sort((a, b) => b.value - a.value);
      move = root[0].path;
      if (level === 2) return result();
      if (method === 'mcts' || method === 'hybrid') {
        monteCarlo(method === 'mcts' ? deadline : start + (deadline - start) * 0.25);
        if (method === 'mcts') return result();
        root.sort((a, b) => (b.prior || 0) - (a.prior || 0));
      }
      for (let d = 2; d <= (level === 3 ? 2 : 12); d++) {
        let best = -Infinity,
          choice = move;
        for (const item of root) {
          const bonus = (item.prior || 0) * 8 - (item.penalty || 0);
          item.value = -search(item.child, d - 1, -Infinity, bonus - best) + bonus;
          if (item.value > best) {
            best = item.value;
            choice = item.path;
          }
        }
        move = choice;
        depth = d;
        if (best > 90000) break;
        root.sort((a, b) => b.value - a.value);
      }
    } catch (e) {
      if (e !== stop) throw e;
    }
    return result();
  }
  return { choose, evaluate, assignment, rng, budgets, names };
})();
if (typeof module !== 'undefined') module.exports = CornersAI;
