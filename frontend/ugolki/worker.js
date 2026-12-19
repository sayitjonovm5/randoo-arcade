importScripts('rules.js', 'ai.js');
onmessage = ({ data: { state, level, ms } }) => {
  const result = CornersAI.choose(state, { level, ms });
  postMessage(result);
};
