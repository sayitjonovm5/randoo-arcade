// Only server-resolved games enter this record. Never merge client stats here.
const games = ['ttt', 'hangman', 'ugolki'];

function record(user) {
  if (user.competition) return user.competition;
  // Older verified Ugolki totals have no opponent history for retroactive Elo.
  const {played = 0, wins = 0, draws = 0} = user.corners || {};
  return {rating:1000, played, wins, draws, losses:played-wins-draws,
    games:{ugolki:{played,wins,draws,losses:played-wins-draws}}};
}

function settle(users, room, winner) {
  const ids = [room.host,room.guest];
  const records = ids.map(id=>record(users.find(u=>u.id===id)));
  const expected = 1 / (1 + 10 ** ((records[1].rating - records[0].rating) / 400));
  const score = winner === -1 ? 0.5 : Number(winner === 0);
  const delta = Math.round(32 * (score - expected));
  return users.map(user => {
    const seat = ids.indexOf(user.id);
    if (seat < 0) return user;
    const old = records[seat];
    const result = winner === -1 ? 'draws' : winner === seat ? 'wins' : 'losses';
    function update(stats = {played:0,wins:0,losses:0,draws:0}) {
      return {...stats,played:stats.played+1,[result]:stats[result]+1};
    }
    const rating = old.rating + (seat ? -delta : delta);
    const perGame = {...old.games,[room.game]:update(old.games[room.game])};
    return {...user,competition:{...update(old),rating,games:perGame}};
  });
}

module.exports = {games,record,settle};
