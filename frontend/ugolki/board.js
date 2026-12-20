const UgolkiUI = (() => {
  const R = Corners,
    AI = CornersAI,
    colors = ['White', 'Black'];
  const workerURL = new URL('worker.js', document.currentScript.src);
  const audio = new ArcadeAudio();
  const play = () => {
    audio.isMuted = localStorage.getItem('randoo_sound_muted') === 'true';
    audio.playClick();
  };
  const el = (parent, tag, text = '', cls = '') => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  function button(parent, label, fn, cls = '') {
    const b = el(parent, 'button', label, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function options(select, items) {
    for (const [key, text] of Object.entries(items)) select.add(new Option(text, key));
  }
  function stats(parent, title, data) {
    const wrap = el(parent, 'div', '', 'ug-record');
    el(wrap, 'b', title);
    if (!data?.played) {
      el(wrap, 'small', 'No finished games yet');
      return;
    }
    el(
      wrap,
      'div',
      data.played +
        ' games · ' +
        data.wins +
        ' wins · ' +
        data.losses +
        ' losses · ' +
        data.draws +
        ' draws · ' +
        ((100 * data.wins) / data.played).toFixed(1) +
        '% wins',
    );
    el(
      wrap,
      'small',
      'Win streak ' +
        data.streak +
        ' · Best ' +
        data.best +
        ' · Average ' +
        (data.moves / data.played).toFixed(1) +
        ' moves · Fastest win ' +
        (data.fastest ?? '–'),
    );
    el(wrap, 'small', data.jumps + ' jumps · Longest chain ' + data.longest);
    if (data.variants) {
      const detail = el(wrap, 'details');
      el(detail, 'summary', 'By board and difficulty');
      for (const [key, record] of Object.entries(data.variants)) stats(detail, R.variants[key], record);
      if (Object.keys(data.ai).length)
        el(
          detail,
          'p',
          AI.names
            .slice(1)
            .map((label, i) => label + ' ' + (data.ai[i + 1] || 0))
            .join(' · ') + ' wins',
        );
    }
  }

  // Search runs outside the UI thread. A legal fallback covers worker startup
  // failures, file URLs and mobile browsers that suspend a worker.
  function think(state, level, ms, callback) {
    let worker,
      timer,
      closed = false;
    const cancel = () => {
      closed = true;
      clearTimeout(timer);
      worker?.terminate();
    };
    const finish = (result) => {
      if (closed) return;
      cancel();
      callback(result);
    };
    const fallback = () => finish(AI.choose(state, { level: Math.min(2, level), ms: Math.min(ms, 30) }));
    try {
      worker = new Worker(workerURL);
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = (e) => {
        e.preventDefault();
        fallback();
      };
      timer = setTimeout(fallback, ms + 350);
      worker.postMessage({ state, level, ms });
    } catch {
      timer = setTimeout(fallback, 0);
    }
    return cancel;
  }

  function mount(root, config) {
    const { online, local, level, me } = config;
    let state = config.state,
      flipped = me === 1,
      path = [],
      hint = [],
      cursor = state.history.length;
    let task,
      auto,
      frame,
      animating = false,
      disposed = false,
      focusSquare = flipped ? 1 : 62;
    let note = '',
      pending = false;
    const names = config.names || colors;
    const label = (p) => colors[p] + (names[p] === colors[p] ? '' : ' · ' + names[p]);
    const playable = () => state.winner === null && !pending && !animating && (local || state.turn === me);
    function stop() {
      task?.();
      task = null;
      clearTimeout(auto);
      clearTimeout(frame);
      auto = null;
      animating = false;
    }
    function dispose() {
      disposed = true;
      stop();
    }
    function solve(position, strength, ms, fn) {
      task?.();
      task = think(position, strength, ms, (result) => {
        task = null;
        if (!disposed && root.isConnected) fn(result);
      });
    }
    function beginAI() {
      if (online || local || state.winner !== null || state.turn === me || disposed) return;
      solve(state, level, config.ms, ({ move }) => commit(move));
    }
    function finish(next) {
      state = next;
      cursor = next.history.length;
      if (state.winner !== null) {
        summarize();
        config.finished?.(state);
      }
      draw();
      beginAI();
    }
    function commit(route) {
      if (pending || animating || !R.validateMove(state, route)) return;
      stop();
      hint = [];
      path = [];
      note = '';
      if (online) {
        pending = true;
        draw();
        config.send({ action: 'play', path: route });
      } else {
        const next = R.applyMove(state, route);
        animate(state, route, () => finish(next));
      }
    }
    function act(i) {
      if (!playable()) return;
      task?.();
      task = null;
      note = '';
      hint = [];
      if (i === path[0]) path = [];
      else if (state.board[i] === state.turn && path.length < 2) path = [i];
      else if (path.length) {
        const route = R.getReachableDestinations(state, path[0], path).get(i);
        if (!route) return;
        if (!R.jumps(route) || !R.getLegalJumps(state, route).length) return commit(route);
        path = route;
        play();
      }
      focusSquare = i;
      draw();
    }
    function grid(s, route = [], preview = []) {
      const board = root.querySelector('.ug-board');
      board.dataset.playable = String(playable());
      const keepFocus = board.contains(document.activeElement);
      board.replaceChildren();
      const reach = route.length ? R.getReachableDestinations(s, route[0], route) : new Map();
      const last = s.history.at(-1) || [];
      const pieces = s.board.slice();
      const draft = preview.length ? preview : route;
      if (draft.length) {
        pieces[draft[0]] = -1;
        pieces[draft.at(-1)] = s.turn;
      }
      for (let pos = 0; pos < 64; pos++) {
        const i = flipped ? 63 - pos : pos,
          x = i % 8,
          y = i >> 3;
        const b = button(board, '', () => act(i));
        b.dataset.square = i;
        b.tabIndex = i === focusSquare ? 0 : -1;
        if ((x + y) % 2) b.classList.add('shade');
        if (R.getTargetRegion(s, 0).includes(i)) b.classList.add('north');
        if (R.getTargetRegion(s, 1).includes(i)) b.classList.add('south');
        if (last.includes(i)) b.classList.add('last');
        if (hint.includes(i)) b.classList.add('suggest');
        if (draft.includes(i)) b.classList.add('selected');
        const move = reach.get(i);
        let type = '';
        if (move) {
          type = move.length > route.length + 1 ? 'far' : R.jumps(move) ? 'hop' : 'step';
          b.classList.add('reach', type);
          b.title = R.notation(move);
        }
        if (pieces[i] >= 0) el(b, 'span', '', 'ug-piece ' + (pieces[i] ? 'black' : 'white'));
        const coord = R.coord(i);
        if (pos % 8 === 0) el(b, 'small', coord[1]);
        if (pos >= 56) el(b, 'small', coord[0], 'file');
        b.setAttribute('aria-label', coord + ' ' + (colors[pieces[i]] || 'empty') + ' ' + type);
        b.onkeydown = (e) => {
          const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
          if (e.key === 'Escape') {
            path = [];
            hint = [];
            draw();
            return;
          }
          if (!delta) return;
          e.preventDefault();
          const next = pos + delta;
          if (next < 0 || next > 63 || (Math.abs(delta) === 1 && pos >> 3 !== next >> 3)) return;
          focusSquare = flipped ? 63 - next : next;
          b.tabIndex = -1;
          board.children[next].tabIndex = 0;
          board.children[next].focus();
        };
      }
      if (keepFocus) board.children[flipped ? 63 - focusSquare : focusSquare].focus({ preventScroll: true });
    }
    function animate(before, route, done, speed = 1) {
      animating = true;
      root.querySelectorAll('.ug-actions button').forEach((btn) => (btn.disabled = true));
      const paint = (index) => {
        if (disposed) return;
        grid(before, [], route.slice(0, index + 1));
        play();
        frame = setTimeout(
          () => {
            if (index + 1 < route.length) paint(index + 1);
            else {
              animating = false;
              done();
            }
          },
          (route.length > 2 ? 220 : 110) / speed,
        );
      };
      paint(1);
    }
    function navigate(index, playing = false) {
      stop();
      note = '';
      hint = [];
      cursor = Math.min(state.history.length, Math.max(0, index));
      draw();
      if (playing && cursor < state.history.length) {
        auto = setTimeout(
          () =>
            animate(R.replay(state, cursor), state.history[cursor], () => navigate(cursor + 1, true), speed),
          500 / speed,
        );
        autoButton.textContent = 'Pause';
      }
    }
    let speed = 1,
      autoButton,
      bestChain;
    function summarize() {
      let before = R.createInitialState(state.rules);
      for (const route of state.history) {
        const after = R.applyMove(before, route);
        if (R.jumps(route) >= 2) {
          const remaining = (position) =>
            AI.assignment(
              position.board.flatMap((p, i) => (p === before.turn ? [i] : [])),
              R.getTargetRegion(before, before.turn),
              state.rules.variant.startsWith('diagonal'),
            );
          const gain = remaining(before) - remaining(after);
          if (gain > 0 && (!bestChain || gain > bestChain.gain)) bestChain = { path: route, gain };
        }
        before = after;
      }
    }
    if (state.winner !== null) summarize();
    function analyze() {
      const n = Math.max(0, cursor - 1),
        before = R.replay(state, n),
        actual = state.history[n];
      if (!actual) return;
      const panel = root.querySelector('.ug-analysis');
      panel.textContent = 'Checking move ' + (n + 1) + '…';
      solve(before, 4, 550, ({ move }) => {
        const score = (t) => Math.round(AI.evaluate(t, before.turn));
        const after = R.applyMove(before, actual);
        const best = R.applyMove(before, move);
        const gap = score(best) - score(after);
        const longest = R.getLegalMoves(before).sort((a, b) => R.jumps(b) - R.jumps(a))[0];
        panel.textContent = 'Move ' + (n + 1) + ' · ' + R.notation(actual) + '. ';
        el(
          panel,
          'p',
          'Position estimate for ' +
            colors[before.turn] +
            ' ' +
            score(before) +
            ' → ' +
            score(after) +
            ' points. ' +
            (gap >= 30 ? 'Large setback. ' : '') +
            (gap > 0
              ? 'Try ' + R.notation(move) + ' (' + score(best) + ').'
              : 'No stronger alternative found.'),
        );
        if (R.jumps(longest) > R.jumps(actual))
          el(panel, 'p', 'Longer jump available · ' + R.notation(longest));
        el(
          panel,
          'small',
          'Heuristic points, higher is better. A completed win scores 100000 and a pending final reply is weighted at 80000.',
        );
      });
    }
    function replayControls(side) {
      const bar = el(side, 'div', '', 'ug-replay');
      for (const [title, n] of [
        ['First', 0],
        ['Back', cursor - 1],
        ['Next', cursor + 1],
        ['Last', state.history.length],
      ]) {
        const btn = button(bar, title, () => navigate(n));
        btn.disabled = n < 0 || n > state.history.length || n === cursor;
      }
      autoButton = button(bar, 'Replay', () =>
        auto ? navigate(cursor) : navigate(cursor === state.history.length ? 0 : cursor, true),
      );
      const rate = el(bar, 'select');
      rate.setAttribute('aria-label', 'Replay speed');
      options(rate, { 0.5: '0.5×', 1: '1×', 2: '2×', 4: '4×' });
      rate.value = speed;
      rate.onchange = () => (speed = Number(rate.value));
      if (state.history.length) {
        button(side, 'Analyze move ' + Math.max(1, cursor), () => {
          stop();
          draw();
          analyze();
        });
        const longest = state.history.reduce((a, b) => (R.jumps(b) > R.jumps(a) ? b : a));
        if (R.jumps(longest)) el(side, 'small', 'Longest chain · ' + R.notation(longest));
        if (bestChain)
          el(
            side,
            'small',
            'Best distance gain · ' + R.notation(bestChain.path) + ' (' + bestChain.gain + ' squares closer)',
          );
        el(side, 'div', '', 'ug-analysis');
      }
    }

    let announced = config.announce === false || (!online && state.winner !== null);
    function draw() {
      if (disposed) return;
      const focused = root.querySelector('.ug-board')?.contains(document.activeElement);
      root.replaceChildren();
      const done = state.winner !== null;
      const s = cursor === state.history.length ? state : R.replay(state, cursor);
      const wrap = el(root, 'section', '', 'ug');
      const layout = el(wrap, 'div', '', 'ug-layout');
      const left = el(layout, 'div');
      const scores = el(left, 'div', '', 'ug-scores');
      for (const p of [0, 1]) {
        const info = R.calculateProgress(s, p);
        const item = el(scores, 'div', '', 'ug-score' + (!done && p === state.turn ? ' active' : ''));
        el(item, 'b', label(p));
        const progress = el(item, 'progress');
        progress.max = info.total;
        progress.value = info.inside;
        progress.setAttribute('aria-label', colors[p] + ' in target');
        el(item, 'small', info.inside + '/' + info.total + ' in · ' + info.outside + ' left');
        if (s.rules.deadline && info.home)
          el(
            item,
            'small',
            info.home +
              ' home · ' +
              Math.max(0, s.rules.deadline - Math.floor((cursor + 1 - p) / 2)) +
              ' turns left',
          );
      }
      const turn = done
        ? (state.winner === -1 ? 'Draw' : label(state.winner) + ' won') +
          (state.reason.endsWith('finished') ? '' : ' · ' + state.reason)
        : pending
          ? 'Sending…'
          : label(state.turn) +
            (state.final
              ? ' · final reply'
              : !local && !online && me !== state.turn
                ? ' is thinking…'
                : ' to move');
      const status = el(left, 'div', turn, 'ug-status');
      status.setAttribute('role', 'status');
      if (done) {
        const drawGame = state.winner === -1;
        const outcome = drawGame ? 'draw' : local || state.winner === me ? 'win' : 'loss';
        const title = drawGame ? 'Draw' : local ? colors[state.winner] + ' wins!' :
          outcome === 'win' ? 'You won!' : 'You lost';
        status.classList.add('ug-result', outcome);
        status.prepend(el(status, 'strong', title));
        if (!announced) {
          announced = true;
          const dialog = el(left, 'dialog', '', 'ug-final ' + outcome);
          dialog.setAttribute('aria-label', title);
          el(dialog, 'strong', title);
          el(dialog, 'p', turn);
          button(dialog, 'View board', () => dialog.close(), 'ug-primary');
          if (online) button(dialog, 'Rematch', () => {
            dialog.close();
            root.closest('#arena')?.querySelector('.duel-ready')?.click();
          });
          else if (config.rematch) button(dialog, 'Rematch', config.rematch);
          dialog.showModal();
        }
      }
      el(left, 'div', '', 'ug-board').setAttribute('aria-label', 'Ugolki board');
      grid(s, path);
      if (focused) root.querySelector('[tabindex="0"]').focus({ preventScroll: true });
      const actions = el(left, 'div', '', 'ug-actions');
      if (path.length > 1) {
        status.textContent = 'Jump again or end turn';
        const endTurn = button(actions, 'End turn', () => commit(path), 'ug-primary ug-end-turn');
        // Keep the next landing squares visible on short screens.
        const board = left.querySelector('.ug-board');
        if (endTurn.getBoundingClientRect().bottom - board.getBoundingClientRect().top < innerHeight - 80) {
          endTurn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      if (path.length || hint.length)
        button(actions, 'Cancel', () => {
          path = [];
          hint = [];
          note = '';
          draw();
        });
      button(actions, 'Rotate', () => {
        flipped = !flipped;
        grid(s, path);
      });
      if (done && config.rematch) button(actions, 'Rematch', config.rematch, 'ug-primary');
      if (!done && !online) {
        const undo = button(actions, 'Undo', () => {
          stop();
          hint = [];
          path = [];
          note = '';
          let n = state.history.length - 1;
          if (!local && n % 2 !== me) n--;
          state = R.replay(state, n);
          cursor = n;
          draw();
        });
        undo.disabled = !state.history.length || (!local && me === 1 && state.history.length < 2);
        if (!local && playable() && !path.length)
          button(actions, 'Hint', () => {
            note = 'Finding a move…';
            draw();
            solve(state, 3, 450, ({ move }) => {
              if (!playable() || path.length) return;
              hint = move;
              note = 'Try ' + R.notation(move);
              draw();
            });
          });
      }
      if (!done && !pending && !animating) {
        if (online) {
          if (config.offer === null) button(actions, 'Offer draw', () => config.send({ action: 'offer' }));
          else if (config.offer === config.seat) el(actions, 'small', 'Draw offered');
          else {
            button(actions, 'Accept draw', () => config.send({ action: 'accept' }));
            button(actions, 'Decline', () => config.send({ action: 'decline' }));
          }
        }
        button(actions, 'Resign', () => {
          if (!confirm('Resign this game?')) return;
          stop();
          path = [];
          hint = [];
          if (online) config.send({ action: 'resign' });
          else finish(R.end(state, 1 - (local ? state.turn : me), 'Resignation'));
        });
      }
      const side = el(layout, 'div', '', 'ug-side');
      const guide = el(side, 'div', '', 'ug-guide');
      for (const [key, title] of [
        ['step', 'Step'],
        ['hop', 'Jump'],
        ['far', 'Chain'],
      ])
        el(guide, 'span', title, key);
      el(
        side,
        'b',
        R.variants[s.rules.variant] + ' · Move ' + cursor + (done ? ' / ' + state.history.length : ''),
      );
      if (!done) {
        const tip =
          note ||
          (path.length > 1
            ? 'Continue jumping, cancel or choose End turn.'
            : path.length
              ? 'Dot = step. Ring = jump. Diamond = longer route.'
              : playable()
                ? 'Choose one of your pieces.'
                : 'Waiting for the next move.');
        el(side, 'div', tip, 'ug-note');
        if (path.length) el(side, 'b', R.notation(path));
      } else replayControls(side);
      const last = s.history.at(-1);
      if (last && !auto && !path.length && (done || playable()))
        button(side, 'Watch last move', () => {
          if (animating || task) return;
          path = [];
          hint = [];
          animate(R.replay(state, cursor - 1), last, draw, speed);
        });
      const history = el(side, 'ol', '', 'ug-history');
      state.history.forEach((route, i) => {
        const item = el(
          history,
          'li',
          colors[i % 2] + ' · ' + R.notation(route),
          i === cursor - 1 ? 'current' : '',
        );
        if (done) {
          item.tabIndex = 0;
          item.style.cursor = 'pointer';
          item.onclick = () => navigate(i + 1);
          item.onkeydown = (e) => {
            if (e.key === 'Enter') navigate(i + 1);
          };
        }
      });
      if (history.children[cursor - 1])
        history.scrollTop =
          history.children[cursor - 1].offsetTop - history.offsetTop - history.clientHeight / 2;
      const help = el(wrap, 'details', '', 'ug-foot');
      el(help, 'summary', 'How to play');
      el(
        help,
        'p',
        'White moves first toward mint. Black heads for coral. Fill the whole opposite corner. If White finishes first, Black gets one last move to draw.',
      );
      el(
        help,
        'p',
        'Move one square ' +
          (s.rules.variant.startsWith('diagonal') ? 'in any direction' : 'up, down, left or right') +
          ' or hop over either color. No captures. Chain hops without revisiting a square. Choose a diamond for a full route or tap rings one at a time. A chain ends automatically when no jump remains.',
      );
      el(
        help,
        'p',
        'Use arrow keys to move focus, Enter or Space to select and Escape to cancel. Dashed squares show the last move.',
      );
      el(
        help,
        'p',
        (s.rules.deadline
          ? 'End your turn ' +
            s.rules.deadline +
            ' and every later turn outside your starting corner or lose. '
          : 'No home deadline. ') +
          (s.rules.repetition
            ? 'The third identical position with the same side to move draws. '
            : 'Repetition allowed. ') +
          (s.rules.limit ? 'Draw after ' + s.rules.limit + ' turns each. ' : 'No turn cap. ') +
          'A blocked player loses.',
      );
    }
    draw();
    if (config.animate && state.history.length)
      animate(R.replay(state, cursor - 1), state.history.at(-1), draw);
    else beginAI();
    return {
      dispose,
      recover() {
        if (pending) {
          pending = false;
          draw();
        }
      },
    };
  }
  return { mount, options, stats, el, button };
})();
