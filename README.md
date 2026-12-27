# Rhombus war

A turn-based strategy game for one player against a computer opponent. There is no build step, no dependencies to install and no server.

You play **Blue** against **Red** on a square island crossed by three lanes, a river and patches of jungle. Each side trains soldiers and builders, gathers food and stone, builds farms, mines, fortresses and barracks, and tries to destroy the other side's castle. Both sides give their orders in secret, and the orders play out at the same moment.

[Play Rhombus war online](https://frantracer.github.io/strategy-game-frantracer/)

![Turn 21 of Rhombus war showing Blue’s planned moves, both armies and buildings along the river](assets/turn-21.png)

## Running it

Open `index.html` in a modern browser. Keep the `assets/` directory next to the HTML file so the artwork loads.

- The only network request is for two Google Fonts (Lilita One and Nunito Sans). Without a connection the page falls back to system fonts.
- The game is saved to `localStorage` under the key `rhombus-war-1` and resumes when you reopen the page.
- Phones and desktops are both supported, along with light and dark mode, keyboard play and reduced motion.

## How to play

| Concept | Rule |
|---|---|
| **Goal** | Bring the enemy castle from 5 life to 0. At the end of a turn, each of your soldiers on an undefended enemy castle deals 1 damage. |
| **Turn** | Give your castle one order (harvest 3 food, harvest 3 stone, train a soldier, or train a builder) and move any of your units one node. Then press *End turn*. The AI plans from the visible board only and never sees your orders. |
| **Soldiers** | 1 life each. They trade one for one, whether they meet on a node or cross each other on a path. Soldiers kill builders that have no soldiers defending them. |
| **Builders** | Pumpkin orange builder shields only protect against other builders. Blue shields mark soldiers. A builder builds on the node it stands on. |
| **Fortress** (6 stone) | The owner's soldiers have 3 life inside. |
| **Barracks** (4 stone) | All of the owner's units get +1 life inside. Each active barracks trains one soldier per turn until canceled. If you cannot afford all castle and barracks recruits together, all barracks stop training. |
| **Farm** (3 stone) / **Mine** (3 food) | Farms require wheat fields and produce 2 food per turn. Mines require rock and produce 2 stone per turn. |
| **Capture** | When enemy soldiers take a node, any building there is destroyed. |

Unit costs: a soldier costs 3 food and 1 stone, and a builder costs 4 food. Each side starts with 6 food, 4 stone, one soldier and one builder.

The full rules are also inside the game, under the **Rules** button.

## Code layout

The game code lives in `index.html`, in this order:

1. **Styles** (`<style>` blocks). CSS custom properties hold the palette, using `light-dark()` for theming. Media queries switch to a phone layout below 1000 px and 600 px, where the order panel becomes a fixed dock at the bottom.
2. **Markup.** It contains the score cards (`#s0`, `#s1`), the turn and clock, the SVG board (`#board`), the order panel (`#panel` / `#dock`) and three `<dialog>`s: Rules, History and New game.
3. **`<script id="engine">`** holds the rules and the AI. It contains no DOM or drawing code.
4. **The second `<script>`** holds the UI: rendering, input, turn animation, the clock and saving.

### The map

The board is a 5×5 grid of nodes, `id(i,j) = i*5 + j`, with Blue at the bottom left and Red at the top right.

- `HOME = [0, 24]`: the Blue castle is at `(0,0)` and the Red castle at `(4,4)`.
- Nodes connect to their orthogonal neighbours. The main diagonal (`i == j`) is also linked, which makes the **mid lane**.
- **Roads** run along the outer edges (top and bottom lanes) and the mid lane. The other nodes are **woods**, named *Oak* (`i > j`) or *Willow* (`i < j`).
- The **river** is the anti-diagonal `i + j == 4`.
- `ADJ`, `EDGES` and `DIST` are computed once. `DIST` holds all-pairs shortest path lengths, found with a BFS from every node.

**Resource sites.** Each new game, `randomSites()` places two wheat fields and two rocks on each side, mirrored across the river through `MIRROR[(i,j)] = (4-j, 4-i)` so the map is fair. It places four more sites on the river itself. Layouts are retried until each castle has a field and a rock within two steps. `OLD` keeps a fixed layout so that saves from before random sites still load.

### Game state

```js
S = {
  turn, over,          // over: null | 0 | 1 | 'draw'
  hp: [5, 5],          // castle life
  f:  [food0, food1],
  s:  [stone0, stone1],
  b:  Array(25),       // building per node: {t:'farm'|'mine'|'fort'|'bar', p}
  u:  [{id, p, t:'soldier'|'builder', n}],
  next,                // next unit id
  sites                // 'farm' | 'mine' | null per node
}
```

A **plan** (one per side, per turn) has this shape:

```js
{ nx: {k:'food'|'stone'|'soldier'|'builder', c}, // castle order
  ord: { [unitId]: {to: node} | {build: type} }, // unit orders
  tr: [barracksNode, ...] }                      // barracks training a soldier
```

`copy(S)` makes a deep enough copy for simulation. The state is plain JSON, which keeps saving trivial.

### Turn resolution: `resolve(S, [plan0, plan1]) → {S, ev}`

`resolve` is a pure function. Both the real game and the AI's simulations call it, and it works in this order:

1. **Pay and produce.** Costs are deducted. The castle harvests or trains, and barracks train soldiers.
2. **Move.** Every unit moves to its ordered neighbour, or stays put.
3. **Path clashes.** Opposing units that swap places along the same edge fight on the path. Soldiers trade one for one, and any surplus soldiers kill the other side's builders.
4. **Construction.** Buildings are finished *before* the node fights, so a new fortress protects at once. A build is refunded if the node is occupied, is a castle, is contested by another build, or had enemy soldiers on it.
5. **Node fights.** Damage is `min(count₀·life₀, count₁·life₁)`, where life comes from `lifeAt` (fortress 3, barracks 2, otherwise 1). Each side loses `⌊damage / life⌋` units. Surviving soldiers kill undefended enemy builders and then destroy the enemy building. Each friendly builder takes three attackers in a fortress or two in barracks, when fighting other builders. A single surviving soldier kills all enemy builders in any building. Builders of both sides left on the same node then trade.
6. **Income and castle damage.** Farms and mines pay out. A castle with no defending soldier loses 1 life per attacking soldier on it.
7. **Victory check.** The game is over when either castle reaches 0, and it is a draw if both do.

The `ev` object records moves, clashes, fights, buildings built and lost, hits, training and harvests. The UI uses it for the animation and the History log (`tell(ev)`).

### The AI

The AI's code is in `policy`, `score`, `rollout` and `think`.

- **`policy(S, p, style)`** is a fast rule-based player. Each `style` in `STYLES` is a pair `{eco, atk}`: `eco` is how much the style wants its economy first, and `atk` is how many more soldiers it needs than the enemy before it attacks. The policy:
  - **Builders:** flee threats, then build barracks once the economy allows, then fortresses or barracks on the mid lane river side (nodes 6, 12, 18). Otherwise they head for the best free resource site on their own half and build a farm or mine there.
  - **Castle:** trains soldiers when the base is in danger or the economy supports it, a builder when it has too few, and otherwise harvests whichever resource is scarcer.
  - **Soldiers:** grouped by node. Each group defends against nearby enemies, attacks the enemy castle when it has enough soldiers, or raids weakly held enemy buildings and builders. With nothing else to do, it holds the river crossing. Groups avoid stepping into fights they would lose.
- **`score(S, p)`** is a heuristic evaluation. It weighs castle life, income, stored resources (with caps), units (soldiers count for more when closer to the enemy castle) and defensive buildings. A finished game scores ±1000.
- **`rollout`** plays a candidate first move, then simulates both sides with `policy` for several turns and scores the result.
- **`think(S, p, level)`** chooses the move for each difficulty:
  - **Easy:** one policy move, with about 35% of unit orders dropped at random and sometimes a random harvest.
  - **Normal:** builds a candidate plan from each style. It rates every candidate with 10-turn rollouts against every opponent style, scored as `0.7·mean + 0.3·worst`, and plays the best.
  - **Hard:** the same with more samples, followed by a local search. It tries one change at a time (castle order, barracks training, each unit group's move or build) and keeps a change when it improves the rating by more than 0.6. The search has a ~900 ms budget.

### UI script

- **Sprites.** The `assets/` folder holds standalone SVG images. Team pieces have `-blue` and `-red` variants. `frames` matches each image’s viewBox and `ART` loads it with an SVG `<image>` element. `icon()` wraps a sprite for HTML buttons and score cards.
- **Board rendering.** `draw()` rebuilds the whole SVG on each change: the terrain (`land()`), the nodes sorted by depth, the order arrows (`arrows()`, with blue for soldiers and pumpkin orange for builders), the unit tokens with count badges, and the controls (move arrows from `steers()`, cancel crosses, barracks training bubbles and the castle order bubble).
- **Square map.** The SVG scales uniformly to fit the available space on desktop and mobile.
- **HUD.** `hud()` renders both score cards. `forecast()` shows your resources after this turn's orders and next turn's expected total. For Red, which keeps its orders secret, the card shows only income.
- **Input.** Click or tap a unit to select every unit of that kind on its node, free ones first. Use −/+ to send fewer or more. Then tap an arrow or a glowing node to move them, or a build button to build. Nodes are focusable `role="button"` elements, so Enter or Space selects, and Escape cancels the selection.
- **Playing a turn.** The *End turn* handler asks the AI for its plan and calls `resolve`. It then animates the turn in stages: units move halfway, path-clash bursts appear, the moves finish, then node fights and castle hits show. Finally it commits the new state, adds an entry to the log and saves.
- **Clock.** Game time starts at your first input. It pauses while the tab is hidden, while a dialog is open and after the game ends.
- **Persistence.** `save()` writes `{S, log, level, clock}` to `localStorage`, and `boot()` restores it. The page also connects to an optional `window.claude.hot` runtime (`snapshot` / `ready`). That runtime keeps the game state, including the current plan, when the page is hot-reloaded inside Claude's artifact viewer. In a normal browser it does nothing.

## Tweaking the game

The constants at the top of the engine script are the obvious knobs:

```js
const N = 5, HOME = [0, 24], MAXHP = 5, HARVEST = 3, MAXTRAIN = 1;
const COST  = { soldier:{f:3,s:1}, builder:{f:4,s:0}, farm:{f:0,s:3},
                mine:{f:3,s:0}, fort:{f:0,s:6}, bar:{f:0,s:4} };
const GUARD = { fort:3, bar:2 };   // life of the owner's soldiers inside
```

Starting resources and units are set in `newGame()`, and the AI personalities are in `STYLES`. If you change the rules in a way that makes old saves incompatible, change `KEY`.
