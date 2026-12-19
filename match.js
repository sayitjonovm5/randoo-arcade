const Corners = require('./frontend/ugolki/rules');
const { randomInt, randomUUID } = require('node:crypto');

const words = ['DOLPHIN', 'PENGUIN', 'ELEPHANT', 'KANGAROO', 'OCTOPUS', 'CHAMELEON',
  'GIRAFFE', 'PANTHER', 'CHEETAH', 'TORTOISE', 'GORILLA', 'LEOPARD', 'JAGUAR',
  'FLAMINGO', 'WALRUS', 'HAMSTER', 'RABBIT', 'FALCON', 'PARROT', 'CROCODILE'];
const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const invalid = { error: 'That move is no longer available.' };

function advance({ game, match, variant }, player, input, now) {
  if (game === 'ugolki' && input.variant !== variant) return invalid;
  const other = 1 - player;
  if ((match?.id ?? null) !== input.id) return invalid;
  if (input.action === 'ready') {
    if (match?.phase === 'playing') return invalid;
    const ready = [...(match?.ready || [false, false])];
    ready[player] = true;
    if (!ready[other]) return { ...match, id: match?.id ?? null, phase: match?.phase || 'waiting', ready };

    const m = { id: randomUUID(), phase: 'playing', moves: 0, turn: randomInt(2) };
    switch (game) {
      case 'ugolki': {
        const white = match?.white === undefined ? 0 : 1 - match.white;
        return { ...m, white, turn: white, state: Corners.createInitialState({variant}), offer: null };
      }
      case 'ttt': return { ...m, board: Array(9).fill(null) };
      case 'guess': return { ...m, secret: randomInt(1,101), low: 1, high: 100 };
      case 'hangman': return { ...m, secret: words[randomInt(words.length)], letters: '', points: [0,0], lives: 6 };
      case 'rtt': return { ...m, cue: now + randomInt(3500,7001), picks: [null,null] };
      case 'dice':
      case 'rps': return { ...m, picks: [null,null] };
      default: return invalid;
    }
  }

  if (match?.phase !== 'playing') return invalid;
  const m = structuredClone(match);
  const v = input.value;
  function finish(winner) {
    m.phase = 'done';
    m.winner = winner;
    return m;
  }
  function compare(a,b) {
    return finish(a === b ? -1 : a > b ? 0 : 1);
  }

  if (game === 'ugolki') {
    if (m.moves !== input.moves || !v || m.state.winner !== null) return invalid;
    if (v.action === 'resign') {
      m.state = Corners.end(m.state, other ^ m.white, 'Resignation');
    } else if (v.action === 'offer' && m.offer === null) {
      m.offer = player;
    } else if (v.action === 'accept' && m.offer === other) {
      m.state = Corners.end(m.state, -1, 'Agreed draw');
    } else if (v.action === 'decline' && m.offer === other) {
      m.offer = null;
    } else {
      if (v.action !== 'play' || m.turn !== player || !Corners.validateMove(m.state, v.path)) return invalid;
      m.state = Corners.applyMove(m.state, v.path);
      m.turn = m.white ^ m.state.turn;
      if (m.offer === other) m.offer = null;
    }
    m.moves++;
    if (m.state.winner === null) return m;
    m.offer = null;
    return finish(m.state.winner === -1 ? -1 : m.white ^ m.state.winner);
  }

  if (m.picks) {
    if (m.picks[player] !== null) return invalid;
    if (game === 'rps') {
      if (!Number.isInteger(v) || v < 0 || v > 2) return invalid;
      m.picks[player] = v;
    } else if (game === 'dice') {
      m.picks[player] = randomInt(1,7);
    } else {
      if (now < m.cue || v === 'early') {
        m.falseStart = player;
        return finish(other);
      }
      m.picks[player] = now - m.cue;
      return finish(player);
    }
    const [a,b] = m.picks;
    if (a === null || b === null) return m;
    if (game === 'rps') return finish(a === b ? -1 : (a + 3 - b) % 3 === 1 ? 0 : 1);
    return compare(a,b);
  }

  if (m.turn !== player || m.moves !== input.moves) return invalid;
  m.turn = other;
  m.moves++;
  m.last = v;
  if (game === 'ttt') {
    if (!Number.isInteger(v) || m.board[v] !== null) return invalid;
    m.board[v] = player;
    m.line = lines.find(line => line.every(i => m.board[i] === player));
    if (m.line) return finish(player);
    if (m.moves === 9) return finish(-1);
  } else if (game === 'guess') {
    if (!Number.isInteger(v) || v < m.low || v > m.high) return invalid;
    if (v === m.secret) return finish(player);
    if (v < m.secret) m.low = v + 1;
    else m.high = v - 1;
  } else if (game === 'hangman') {
    if (typeof v !== 'string' || !/^[A-Z]$/.test(v) || m.letters.includes(v)) return invalid;
    m.letters += v;
    const hits = m.secret.split(v).length - 1;
    m.points[player] += hits;
    if (!hits) m.lives--;
    if (!m.lives || [...m.secret].every(c => m.letters.includes(c))) return compare(...m.points);
  }
  return m;
}

function view({ game, match }, player) {
  if (!match) return null;
  const { secret, picks, ...state } = match;
  if (game === 'hangman' && secret) {
    state.word = [...secret].map(c => state.phase === 'done' || state.letters.includes(c) ? c : '_').join('');
  }
  if (picks) {
    state.locked = picks.map(p => p !== null);
    if (state.phase === 'done') state.picks = picks;
    else if (game !== 'rtt') state.mine = picks[player];
  }
  return state;
}

module.exports = { advance, view };
