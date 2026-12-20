function createArena(root, send) {
  const rules = {
    rps: 'Lock in one choice. Both hands stay hidden until you both choose.',
    ttt: 'Host plays X, guest plays O. Three in a row wins.',
    guess: 'Take turns guessing 1–100. The range narrows for both players. Find the number to win.',
    hangman: 'Take turns guessing an animal. Each revealed letter earns a point. Most points wins after six shared misses or a solved word.',
    dice: 'Roll once each. Highest die wins.',
    rtt: 'Tap on green. The first tap received by the server wins. An early tap loses. Network delay counts.'
  };
  const hands = ['[rock] Rock', '[paper] Paper', '[scissors] Scissors'];
  const dice = ['[die1]','[die2]','[die3]','[die4]','[die5]','[die6]'];
  let previous, cueTimer, offset = 0, corners, resultId;

  function add(parent, tag, text, cls = '') {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(parent, label, value, disabled = false) {
    const el = add(parent, 'button', label);
    el.disabled = disabled;
    el.onclick = () => send('move', value);
    return el;
  }

  function render(room) {
    const key = JSON.stringify(room);
    if (previous === key) { corners?.recover(); return; }
    const showingResult = !!root.querySelector('dialog[open]');
    corners?.dispose();
    corners = null;
    previous = key;
    clearTimeout(cueTimer);
    root.replaceChildren();
    root.hidden = !room?.game || (!room.guest && room.game !== 'ugolki');
    if (root.hidden) return;

    const { game, match: m } = room;
    const me = room.isHost ? 0 : 1;
    const names = [room.host, room.guest];
    const done = m?.phase === 'done';
    const playing = m?.phase === 'playing';
    const myTurn = playing && m.turn === me;
    const status = add(root, 'h3', '');
    status.setAttribute('role', 'status');
    if (game === 'ugolki') {
      const variant = add(root,'select','');
      variant.setAttribute('aria-label','Ugolki variant');
      UgolkiUI.options(variant,Corners.variants);
      variant.value = room.variant;
      variant.disabled = !room.isHost || playing;
      variant.onchange = () => send('select',{variant:variant.value});
      if (!room.guest) {
        status.textContent = 'Waiting for your opponent';
        return;
      }
      if (!playing && !done) add(root,'p','Host starts as White. Colors swap on rematch. Leave your corner by turn 40.');
    } else add(root, 'p', rules[game]);
    if (!playing) {
      const ranked = ['ttt','hangman','ugolki'].includes(game);
      add(root, 'p', ranked ? 'Ranked match. Leaving during play counts as a loss.' : 'Casual match. Your rating stays the same.');
      const label = add(root, 'label', '');
      const direct = add(label, 'input', '');
      direct.type = 'checkbox';
      direct.checked = sessionStorage.getItem('ug-direct') !== 'off';
      direct.disabled = !!m?.ready?.[me];
      direct.onchange = () => sessionStorage.setItem('ug-direct', direct.checked ? 'on' : 'off');
      label.append(' Fast direct moves (shares your IP with your opponent via WebRTC, uses Google STUN).');
    }
    if (playing) {
      add(root, 'small', '', 'ug-link');
      const activity = add(root, 'div', '', 'duel-activity');
      activity.setAttribute('role', 'status');
    }
    const board = add(root, 'div', '', 'duel-board duel-' + game);

    if (done) {
      status.textContent = m.winner === -1 ? 'Draw' : m.winner === me ? 'You won!' : names[m.winner] + ' won';
    } else if (playing) {
      status.textContent = m.checking ? 'Checking result…' : m.locked ? (m.locked[me] ? 'Waiting for ' + names[1-me] :
        m.locked[1-me] ? 'Opponent locked in' : 'Make your move') :
        myTurn ? 'Your turn' : names[m.turn] + '’s turn';
    } else {
      status.textContent = 'Ready to play?';
    }

    if (!playing) {
      const ready = m?.ready || [false,false];
      const label = ready[me] ? 'Waiting for ' + names[1-me] : done ? 'Rematch' : 'Ready';
      const btn = add(root, 'button', label, 'duel-ready');
      btn.disabled = ready[me];
      btn.onclick = () => send('ready');
      if (ready[1-me]) add(root, 'p', names[1-me] + ' is ready.');
      if (!done) return;
    }

    if (done && game !== 'ugolki') {
      const outcome = m.winner === -1 ? 'draw' : m.winner === me ? 'win' : 'loss';
      status.className = 'duel-outcome ' + outcome;
      status.textContent = outcome === 'draw' ? 'Draw' : outcome === 'win' ? 'You won!' : 'You lost';
      const detail = {
        ttt: m.line ? 'Three in a row for ' + 'XO'[m.winner] : 'All nine squares filled',
        guess: 'The number was ' + m.last,
        hangman: m.word + ' / ' + m.points?.[me] + ' to ' + m.points?.[1-me] + ' points',
        rps: ['Rock','Paper','Scissors'][m.picks?.[me]] + ' vs ' + ['Rock','Paper','Scissors'][m.picks?.[1-me]],
        dice: 'You rolled ' + m.picks?.[me] + '. Your opponent rolled ' + m.picks?.[1-me] + '.',
        rtt: m.falseStart !== undefined ? names[m.falseStart] + ' tapped early' : 'Winning tap reached the server in ' + m.picks?.[m.winner] + ' ms'
      };
      if (resultId !== m.id || showingResult) {
        resultId = m.id;
        showMatchResult(root, outcome, detail[game], () => send('ready'));
      }
    }

    if (game === 'ugolki') {
      const announce = done && (resultId !== m.id || showingResult);
      if (done) resultId = m.id;
      corners = UgolkiUI.mount(board, {
        online:true, seat:me, me:me ^ m.white, offer:m.offer, state:m.state,
        names:[names[m.white], names[1-m.white]], announce,
        send:value=>send('move',value)
      });
      const records=add(root,'details','','ug-foot');
      add(records,'summary','My online Ugolki record');
      UgolkiUI.stats(records,'Online',room.corners);
    } else if (game === 'ttt') {
      m.board.forEach((cell, i) => {
        const el = button(board, cell === null ? '' : 'XO'[cell], i, !myTurn || cell !== null);
        el.setAttribute('aria-label', 'Square ' + (i+1) + ' ' + (el.textContent || 'empty'));
        if (m.line?.includes(i)) el.className = 'duel-hit';
      });
    } else if (game === 'guess') {
      if (done) return add(board, 'strong', 'The number was ' + m.last);
      add(board, 'strong', m.low + ' – ' + m.high);
      if (m.moves) add(board, 'span', m.last + (m.last < m.low ? ' was too low' : ' was too high'));
      if (!myTurn) return;
      const form = add(board, 'form', '');
      const field = add(form, 'input', '');
      Object.assign(field, { type: 'number', min: m.low, max: m.high, required: true, inputMode: 'numeric' });
      field.setAttribute('aria-label', 'Your guess');
      add(form, 'button', 'Guess');
      form.onsubmit = e => { e.preventDefault(); send('move', field.valueAsNumber); };
    } else if (game === 'hangman') {
      add(board, 'strong', m.word.split('').join(' '));
      add(board, 'span', names[0] + ' ' + m.points[0] + ' · ' + names[1] + ' ' + m.points[1] + ' · ' + m.lives + ' lives');
      if (done) return;
      const keys = add(board, 'div', '', 'duel-keys');
      for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
        const el = button(keys, c, c, !myTurn || m.letters.includes(c));
        if (m.letters.includes(c)) el.className = m.word.includes(c) ? 'duel-hit' : 'duel-miss';
      }
    } else if (game === 'rtt') {
      if (done) return add(board, 'strong', m.falseStart !== undefined ?
        names[m.falseStart] + ' tapped early' : m.picks[m.winner] + ' ms to server');
      status.textContent = 'Reaction duel';
      const pad = button(board, 'Wait for green…');
      let green = false;
      const tap = () => send('move', green ? 'tap' : 'early');
      pad.onclick = e => { if (!e.detail) tap(); };
      pad.onpointerdown = e => { if (e.isPrimary && e.button === 0) tap(); };
      cueTimer = setTimeout(() => {
        green = true;
        pad.className = 'duel-hit';
        pad.textContent = 'TAP NOW';
      }, Math.max(0, m.cue - performance.now() - offset));
    } else {
      function showPick(name, v) {
        const row = add(board, 'strong', name + ' · ');
        const pick = add(row, 'span', '');
        paintLabel(pick, game === 'dice' ? dice[v-1] + ' ' + v : hands[v]);
      }
      if (done) m.picks.forEach((v,i) => showPick(names[i], v));
      else if (m.locked[me]) showPick('You', m.mine);
      else if (game === 'dice') paintLabel(button(board, ''), '[die] Roll die');
      else hands.forEach((name,i) => paintLabel(button(board, '', i), name));
    }
  }
  return { render, busy(value) { root.inert = value; }, sync(time, sent) {
    offset = time - (sent + performance.now()) / 2;
  } };
}
