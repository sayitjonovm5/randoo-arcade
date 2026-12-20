function showMatchResult(parent, outcome, detail, replay, title) {
  const dialog = document.createElement('dialog');
  dialog.className = 'match-result ' + outcome;
  const heading = document.createElement('strong');
  heading.textContent = title || {win:'You won!',loss:'You lost',draw:'Draw'}[outcome];
  dialog.setAttribute('aria-label', heading.textContent);
  const info = document.createElement('p');
  info.textContent = detail;
  const view = document.createElement('button');
  view.textContent = 'View game';
  view.onclick = () => dialog.close();
  dialog.append(heading, info, view);
  if (replay) {
    const again = document.createElement('button');
    again.textContent = 'Rematch';
    again.onclick = () => { dialog.close(); replay(); };
    dialog.append(again);
  }
  dialog.onclose = () => dialog.remove();
  parent.append(dialog);
  dialog.showModal();
}
