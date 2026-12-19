# Ugolki / Corners

Run `npm start` and open Ugolki in the arcade. Serve the site over HTTP so the AI worker can load. Use **Set up a game** for a local friend, AI difficulty, color and casual rules. **Play online** opens the existing two-player lobby. The host chooses the variant and both players ready up. Rematches swap colors.

## Playing

White starts at E1–H3 and Black at A6–D8. The smaller variants use F1–H3 and A6–C8. White goes first. Fill the opposite starting corner with your own pieces.

- Classic allows four directions. Diagonal adds the four diagonals for both steps and jumps.
- Step into an adjacent empty square or jump across one adjacent piece of either color to an empty square. There are no captures. Chain jumps in any allowed directions without revisiting a square, including the origin.
- Choose a piece, then a dot for a step, a ring for one jump or a diamond for a longer route. To choose another path, follow the rings individually. **End turn** stops a chain early. A step or a jump with no continuation commits automatically. Escape cancels a pending selection. Arrow keys move focus and Space or Enter selects.
- Black gets one reply if White finishes first. If Black finishes on that reply the game is drawn. Otherwise White wins. Black finishing first wins immediately.
- At the end of your 40th turn and each later turn, any piece in your own starting corner loses the game. This check takes priority over a draw. A blocked player loses. A third occurrence of a board with the same player to move draws. An optional round cap draws after Black's move if neither side won. Local settings allow changing or disabling these checks for the home deadline, repetition and round cap. Online games use the 40-turn deadline, repetition and no round cap.
- Online players can offer a draw or resign. Explicitly leaving an active game forfeits it. Refreshing restores the server position while the lobby remains available. The existing lobby has no spectator mode or chess clocks.

## Records and review

Only the server records online results for the leaderboard. Local records stay in the browser and use the human's perspective against AI or White's perspective for two local players. The last finished offline game and last online game have separate replay slots. Review moves from the history or play the full sequence at adjustable speed. Analysis compares positions using heuristic scores, not win probabilities.

## Search and benchmarks

Run `npm test` for rules, AI and server tests. Example paired self-play runs follow.

```sh
node scripts/ugolki-bench.js --games=8 --a=5 --b=5 --ms=65 --aMethod=alpha --bMethod=mcts --seed=74
node scripts/ugolki-bench.js --games=6 --a=5 --b=4 --ms=100 --variant=diagonal3 --seed=19
```

The harness alternates colors, reuses the seed for each pair and defaults to a 120-round safety cap. Variants are classic4, classic3, diagonal4 and diagonal3. Output includes elapsed time, nodes, depth, color advantage and repetitions. Timing varies with machine load even with a fixed seed. Use --nodes with a generous time allowance to limit search work.

| Classic 3×4, 65 ms per side | First method wins | Second wins | Draws | Average plies |
| --- | ---: | ---: | ---: | ---: |
| Alpha-beta vs MCTS | 1 | 6 | 1 | 97.75 |
| Alpha-beta vs hybrid | 2 | 3 | 3 | 101.13 |
| Hybrid vs MCTS | 3 | 4 | 1 | 97 |

MCTS scored 10 wins, 4 losses and 2 draws, so Expert uses MCTS. At 100 ms per side on Diagonal 3×3, Medium beat Easy 6–0. Hard and Medium split 3–3 with White winning every game. Expert beat Hard 4–1 with one draw. These small, short-budget samples guide defaults and do not establish a strength rating.

Browser defaults from Beginner through Expert are 100, 250, 750, 2000 and 5000 ms. Budgets are soft because an evaluation may finish after the deadline. A worker failure or timeout triggers a quick legal fallback. Restarting or leaving terminates the worker.

## Direct multiplayer

With Fast direct moves enabled, the browsers negotiate a WebRTC data channel after the match starts. This uses Google STUN and can reveal your network address to the other player. Clear the checkbox before readying up for server-only play. Signaling details are stored in the lobby during play and removed on completion or departure. There is no TURN relay. During setup, after a disconnect, or on restrictive networks, ordinary server polling continues.

Direct moves are provisional. Each browser validates the path, turn, match and revision, and waits for server confirmation before submitting a queued reply. Only the server decides results and updates records. The connection label above the board shows which path is available.
