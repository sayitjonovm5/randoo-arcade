(() => {
  const $ = (id) => document.getElementById(id);
  const R = Corners,
    UI = UgolkiUI;
  const audio = new ArcadeAudio();
  function theme(value) {
    document.documentElement.dataset.theme = value;
    paintLabel($('theme'), value === 'dark' ? '[moon]' : '[sun]');
  }
  theme(localStorage.getItem('randoo_theme') || 'light');
  $('theme').onclick = () => {
    const value = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('randoo_theme', value);
    theme(value);
  };
  function sound() {
    paintLabel($('sound'), audio.isMuted ? '[mute]' : '[sound]');
  }
  $('sound').onclick = () => {
    audio.toggleMute();
    sound();
  };
  sound();
  $('online').onclick = () => sessionStorage.setItem('ugolki-invite', '1');
  UI.options($('variant'), R.variants);
  UI.options(
    $('level'),
    CornersAI.names.slice(1).reduce((map, name, i) => ({ ...map, [i + 1]: name }), {}),
  );
  $('level').value = '3';
  $('level').onchange = () => ($('budget').value = CornersAI.budgets[$('level').value]);
  $('mode').onchange = () => {
    for (const id of ['side', 'level', 'budget']) $(id).parentElement.hidden = $('mode').value === 'local';
  };
  const key = 'randoo_corners_' + (localStorage.getItem('randoo_profile_owner') || 'guest');
  let saved = {};
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data && typeof data === 'object' && !Array.isArray(data)) saved = data;
  } catch {
    /* Ignore damaged local records. */
  }
  let board;
  function records() {
    const panel = $('records');
    panel.replaceChildren();
    UI.el(panel, 'h2', 'Your Ugolki record');
    UI.stats(panel, 'Offline · this device', saved.stats);
    UI.stats(panel, 'Online · verified matches', saved.online);
    UI.el(
      panel,
      'small',
      'Local games count from White’s perspective. Only online results count in the arcade rankings.',
    );
    for (const [name, replay] of [
      ['Offline', saved.last],
      ['Online', saved.online?.last],
    ]) {
      if (!replay) continue;
      UI.button(panel, name + ' replay', () => {
        if (!confirm('Open the replay in place of this board?')) return;
        board?.dispose();
        const state = R.end(R.replay(replay), replay.winner, replay.reason);
        board = UI.mount($('game'), { state, local: true, me: replay.color || 0 });
        $('game').scrollIntoView();
      });
    }
  }
  function start(side) {
    if (![...document.querySelectorAll('input[type=number]')].every((i) => i.reportValidity())) return;
    const local = $('mode').value === 'local',
      me = local ? 0 : side;
    const level = Number($('level').value);
    const state = R.createInitialState({
      variant: $('variant').value,
      deadline: Number($('deadline').value),
      limit: Number($('limit').value),
      repetition: $('repeat').checked,
    });
    board?.dispose();
    $('side').value = String(me);
    board = UI.mount($('game'), {
      state,
      me,
      local,
      level,
      ms: Number($('budget').value),
      names: local ? undefined : me === 0 ? ['You', CornersAI.names[level]] : [CornersAI.names[level], 'You'],
      rematch: () => start(local ? 0 : 1 - me),
      finished(result) {
        saved.stats = R.record(saved.stats, result, me, local ? null : level);
        saved.last = { ...result, color: me };
        try {
          localStorage.setItem(key, JSON.stringify(saved));
        } catch {
          UI.el($('settings'), 'small', 'Storage is full. Replay available until you leave.');
        }
        records();
      },
    });
  }
  $('start').onclick = () => {
    start(Number($('side').value));
    if (innerWidth < 760) {
      document.querySelector('.ug-setup').open = false;
      $('game').scrollIntoView({ behavior: 'smooth' });
    }
  };
  document.querySelector('.ug-setup').open = innerWidth > 760;
  start(0);
  records();
  window.addEventListener('pagehide', () => board.dispose());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
})();
