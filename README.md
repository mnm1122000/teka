# TEKA! (BETA)

A drawing and guessing party game for people in the same room. Everyone uses their own phone. One phone hosts. Made by mnm.

Planned address: https://mnm1122000.github.io/teka/ (not published yet)

## Modes

| Mode | Players | How it plays |
|---|---|---|
| **Bebas** | 3 to 12 | One draws, everyone else types (or shouts) the answer. |
| **Duo Lawan Duo** | 4 or more, 2 to 4 teams | Every team races through the same words at once. One partner draws, the other types. |
| **Sehati** | Pairs | You draw, your partner draws, then you both answer the same question by drawing. Ends with a chemistry percentage. |
| **Penyamar** | 4 to 12 | One shared picture, one line each. One player doesn't know the word. Find them. |

Always: no letters or numbers on the board, and the artist doesn't talk or act it out.

## Rules decided

| Question | Decision |
|---|---|
| Language | Words in Malay or English. A guess counts in either. |
| Bebas: word | Artist picks 1 of 3 in 15 s: easy x1, medium x1.5, hard x2. |
| Bebas: points | Guesser 50 to 200 by speed, times the word. The artist gets the average over all guessers. |
| Bebas: hints | Late in the turn. Up to 3 letters: none; up to 5: one; up to 9: two; longer: three. |
| Bebas: near miss | "So close" is shown only to the player who typed it. |
| Bebas: Shouting | The artist taps whoever said it first. Both score the same. |
| Bebas: Twists | Random handicap each turn: blind chalk, one line only, or mirror hand. |
| Duo | Same words in the same order for all teams. 3 passes a round. Partners swap each round. Most words wins; a tie gets a 30 s decider. |
| Sehati | Guess: 45 to 100% by speed, minus 4 per wrong guess, never under 30; a miss is 0. Both answer: both say Same 100%, one says Same 35%, none 0. Chemistry is the average. |
| Penyamar | Two laps, one line each, 20 s a line. 75 s to talk and vote. A tie lets the Penyamar escape. If caught, one guess at the word steals the win. |
| Penyamar: points | Penyamar wins 200, artists win 100 each, a right vote +50. |

## Run it

```
node tools/serve.cjs 5193
node tools/test-engine.js
```

- Game: http://localhost:5193/ (`?dev=1` adds bots)
- Test bench, host plus players on one page: http://localhost:5193/tools/bench.html

## How it works

- `js/engine.js` pure rules, runs on the host phone. `js/words.js` word bank.
- `js/board.js` chalk board. `js/app.js` screens and host loop. `js/net.js` encrypted messages over public MQTT relays, prefix `teka-lukis-v1`.
- Drawings go straight from the artist to everyone on the public `ink` topic. A phone that misses a piece asks for the whole picture. So a drawing is not secret, but the word is only ever sent encrypted.
- Views carry the time *left*, because phone clocks disagree.
- Host and players stay connected to every relay at once, so one broken relay does not stop a game. The same `js/net.js` is used in all four games.

## Limits

- The host phone holds the whole game in memory, so a host using developer tools could read the word.
- Not yet tried on real phones: iPhone sound unlock, vibration, wake lock, camera.
