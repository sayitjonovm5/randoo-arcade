// Keep player names and game feedback as text, including inside icon labels.
const artBase = new URL('art/', document.currentScript.src);
function paintLabel(element, label) {
  const pieces = String(label).split(/\[([a-z]+[1-6]?)\]/g);
  element.replaceChildren(...pieces.map((piece, index) => {
    if (!(index % 2)) return piece;
    const icon = document.createElement('img');
    icon.className = 'art';
    icon.src = new URL(piece + '.svg', artBase);
    icon.alt = pieces.length === 3 && !pieces[0] && !pieces[2] ? piece : '';
    return icon;
  }));
}
