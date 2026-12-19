// node scripts/ugolki-bench.js --a=5 --b=4 --games=10 --ms=50 --variant=classic4
const R = require('../frontend/ugolki/rules'),
  AI = require('../frontend/ugolki/ai');
const opts = Object.fromEntries(process.argv.slice(2).map((s) => s.replace(/^--/, '').split('=')));
const games = +(opts.games || 2),
  seed = +(opts.seed || 42);
const config = R.settings({
  variant: opts.variant,
  deadline: +(opts.deadline ?? 40),
  limit: +(opts.limit ?? 120),
  repetition: opts.repetition !== 'false',
});
const players = ['a', 'b'].map((k, i) => ({
  level: +(opts[k] || 3 - i),
  method: opts[k + 'Method'],
  ms: +(opts[k + 'Ms'] || opts.ms || 50),
  wins: 0,
  losses: 0,
  draws: 0,
  calculations: 0,
  elapsed: 0,
  maxMs: 0,
  nodes: 0,
  maxDepth: 0,
}));
let turns = 0,
  whiteWins = 0,
  draws = 0,
  repeats = 0;
for (let i = 0; i < games; i++) {
  let s = R.createInitialState(config);
  const random = AI.rng(seed + (i >> 1));
  while (s.winner === null) {
    const p = players[s.turn ^ i % 2];
    const choice = AI.choose(s, { ...p, random, nodes: opts.nodes ? +opts.nodes : undefined });
    s = R.applyMove(s, choice.move);
    p.nodes += choice.nodes;
    p.calculations++;
    p.elapsed += choice.ms;
    p.maxMs = Math.max(p.maxMs, choice.ms);
    p.maxDepth = Math.max(p.maxDepth, choice.depth);
  }
  turns += s.history.length;
  if (s.reason === 'Threefold repetition') repeats++;
  if (s.winner === 0) whiteWins++;
  if (s.winner === -1) {
    draws++;
    for (const p of players) p.draws++;
  } else {
    players[s.winner ^ i % 2].wins++;
    players[1 - (s.winner ^ i % 2)].losses++;
  }
}
for (const p of players) {
  p.winPct = (100 * p.wins) / games;
  p.avgMs = p.elapsed / p.calculations;
  delete p.elapsed;
}
console.log(
  JSON.stringify(
    {
      seed,
      games,
      config,
      players,
      avgPlies: turns / games,
      repeats,
      repeatPct: (100 * repeats) / games,
      whiteWins,
      blackWins: games - draws - whiteWins,
      whiteAdvantagePct: (100 * (2 * whiteWins + draws - games)) / games,
    },
    null,
    2,
  ),
);
