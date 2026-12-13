# Kings & Castles

A simple turn-based strategy and economy game for 4th-grade kids, played in the browser (PWA) on a computer or a phone.

- `engine/` – game rules in pure Java 21 (map, economy, orders, 9-phase turn resolution)
- `server/` – Spring Boot server holding game state (coming next)
- `client/` – TypeScript + Canvas PWA
- `browser/` – the engine compiled to JavaScript (TeaVM), for the offline version with no server

## Engine

```
mvn test
```

`Game.create(setup)` makes a map for 2–7 kingdoms, `game.submit(kingdom, orders)` checks and stores a
kingdom's orders for the turn, `game.endTurn()` carries out everyone's orders together and returns the
turn report (Chronicle events with translation keys, each kingdom's Ledger, prestige).

One turn is one move. At the start of a turn a kingdom first answers treaty offers (accept or decline, free), then
picks one kind of move (army, buildings, economy or diplomacy) and gives one order of that kind
(`Balance.actionsPerTurn`, 1). An Army move also walks or attacks with every army at once; training an army or
founding a village is the counted move. Computer kings play by the same rule. The client shows the offers, and news that
someone broke a treaty with you, as a card before the move.

A turn is resolved in fixed phases, so the result never depends on who clicked first:
0 reserve gold · 1 deals · 2 gifts · 3 market · 4 move (step by step, meetings fight) · 5 attacks (fastest first)
· 6 capture · 7 build and recruit · 8 money and food · 9 next turn and victory check.

All economic numbers are in `Balance.java`.

When an attack cannot happen, the game says why. No attacks in the opening peace (`peaceTurns`), against a pact
or alliance partner, or between overlord and vassal; an empty castle cannot be taken until `castleProtectedUntilTurn`
(a guard in it can still be beaten, but the army stays out). The map does not offer such a town as a target, the
army's card and the town's card give the reason, and the Chronicle says "at peace" or "castles are protected"
instead of "nobody was there".

A game has exactly one winner (`turn/Scoring.java`): whoever first rules four kingdoms, or else the most prestige
after the last turn. Allies do not share the win. A tie in prestige goes to more gold, then more settlements, then
the earlier seat, and the end screen says it was a tie. Rooms replay their orders on load, so older games get one
winner too.

A battle (`turn/Combat.java`): attack + 2 when strong against the defender (+6 for a Ram against walls) + support +
dice 1–6, against defense + 1 on forest or hills + 3 behind walls + dice 1–6; a tie goes to the defender. Support
(rules version 4): every other fighting army of the attacker standing next to the defender adds +1, at most +2.
Favourite terrain (rules version 6): an Archer in a forest and a Spearman on the hills get +1 more in attack (standing
there) and in defense (attacked there); a Knight attacking a forest or hills field gets −1.

Gold each turn (rules version 3): every family pays 1 / 2 / 3 gold at a low / medium / high tax, the castle
gives 5, every forest field 1, a Gold mine 8, a Market 6 and the Treasury up to 10 in interest; soldiers cost upkeep.
A low tax alone keeps a kingdom poor on purpose: gold has to come from markets, mines or a higher tax paid for with
happiness. Games started under an older rules version keep their own numbers (`Balance.forVersion`).
`engine/src/test/java/pl/kingscastles/engine/sim/EconomySim.java` plays 30 games of 60 turns and prints where the
gold came from (run its `main`; `-Dv=2` uses the older numbers, `-Dset=marketIncome=7,...` tries other values).

Surrender (rules version 9, `turn/Surrender.java`): a kingdom with a soldier (not a settler) standing on an enemy's
land may, as its Diplomacy move, demand that the enemy surrender (`proposeTreaty` with type `SURRENDER`). The enemy must
be at war with it, and neither of them may be anybody's vassal (so vassals never go round in a circle). It answers next turn like any offer, for free. Saying yes makes it a vassal
without a fight: no loot and no tribute, only the peace between overlord and vassal; the overlord gets the prestige for
a vassal and a step towards the military win, but no conquest. The vassal may buy freedom like any vassal, and a castle
taken later by force turns it into an ordinary vassal that pays. Computer kings ask every third turn when they have
twice as many soldiers (never instead of an army move), and give up only to a much stronger enemy standing on their land (a beginner to anyone
stronger, an advanced king to twice as many soldiers, a pro king to three times as many and never when that would hand
out the military win). A child's kingdom played by the computer while the child is away never gives up. `engine/src/test/java/pl/kingscastles/engine/sim/SurrenderSim.java` counts how often it happens in computer games.

Living in an empire (rules version 10, `turn/Empire.java`): a kingdom's land is every field of its territory. A castle
and a village at the start hold about 42 fields; with 60 fields (usually a third settlement) it is a big kingdom: its
people get +1 happiness point every turn and it has +25 prestige; with 80 fields (a fourth settlement) it is an empire:
+2 happiness and +50 prestige. Everyone hears when a kingdom becomes one or shrinks back. `sim/EmpireSim.java` checks
that it does not snowball: over 40 computer games a kingdom given two extra villages wins 16 instead of 15 times and
castles are taken as often as before (`-Dexpander=true`, `-Dset=prestigeEmpire=...`).

Faster armies (rules version 11): every unit walks twice its own move (`Balance.movePercent` 200: a Spearman 4 meadows
a turn, a Knight 6), so a march to a neighbour's castle takes about 2 turns instead of 4 and the farther kingdoms come
within reach. Castles are protected until the end of turn 15 instead of 9 (`castleProtectedUntilTurn`), so nobody is
knocked out before the game gets going; the top bar shows "Castles safe until turn 15" and every castle carries a blue
shield until then, then for one turn "Castles can be taken now!". Computer kings are bolder (`Balance.boldKings`): they
look for prey as far as their armies walk, keep marching every turn while on campaign, an advanced king attacks a
neighbour it merely outnumbers, a pro king starts a campaign with two soldiers beside the guard, and a castle is
stormed with half as many soldiers again. `sim/MovementSim.java` measures it: over 80 computer games of 60 turns
castles taken per game went from 1.9 to 3.2, a military win before the last turn from 1 to 13 games (around turn 48),
while early vassals by turn 20 rose only from 0.6 to 0.7 per game. Older games keep their movement, protection and
careful kings (`Balance.forVersion`); the server and the offline engine tell the client each game's own numbers.

People's happiness is counted in points at the end of every turn (`turn/Happiness.java`): low tax +1, medium 0,
high −2; +1 for every Market, Inn and Walls (and the finished Great Palace); −1 for every soldier above one per two
families (settlers do not count); −2 when the food ran out; +1 for a big kingdom and +2 for an empire. 3 points or more is happy (prestige bonus), below 0 is
sad: less tax, no growth and no new soldiers (a settler may still go). The child sees the points next to gold and
food, and a click shows where they come from. Games started before this rule (`Balance.VERSION` 1) keep the older mood.

## Server

`server/` is a small Spring Boot app: rooms with a 6-digit code, the turn clock, and a WebSocket for live play.

```bash
mvn -B package
java -Xmx256m -jar server/target/server-0.1.0-SNAPSHOT.jar
```

Settings (environment variables):

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `8080` | HTTP and WebSocket port |
| `KC_DATA_DIR` | `./data` | Folder where each room is saved as `<code>.json` after every change |
| `KC_ALLOWED_ORIGINS` | `*` | Other addresses allowed to call the API and WebSocket, e.g. `https://kc.pointsapp.pl` |
| `KC_CLIENT_DIR` | (empty) | Folder with the built game page (`client/dist`); the server then serves the game too |
| `KC_MAX_ROOMS` | `500` | At most this many rooms at once |
| `KC_ROOM_IDLE_DAYS` | `14` | A room nobody touched for this many days is removed |
| `KC_PAUSED_ROOM_DAYS` | `30` | A frozen (paused) game is kept this many days instead |
| `KC_AUTO_PAUSE_SECONDS` | `90` | A game with a turn clock freezes itself when no screen has been connected this long |

### Turn clock

The host picks a turn length in the lobby: 30, 45, 60, 90, 120 or 180 seconds, or no limit (the turn ends when
everyone is ready). The default is 30 seconds. The first 10 turns get half as much time again (30 s becomes 45 s),
while the children are still learning what to do (`RoomSettings.secondsForTurn`, `client/src/game/turnClock.ts`).
A turn also ends as soon as every child is ready, and resolving it takes well under a second, so the clock is the
upper bound: a 60-turn game with the default 30 s lasts at most 10 × 45 s + 50 × 30 s = 32.5 minutes, with 45 s at
most 49 minutes. The lobby shows this upper bound under the two choices.

"End the turn when most players are done" is a checkbox under the two choices, on for a new game (rooms created
without it, e.g. through the API or saved earlier, have it off). It keeps the chosen turn length and only counts
children who play (computer kings and children the computer took over do not count). With an odd number of them, more
than half pressing Ready ends the turn at once, clock or no clock. With an even number, half of them pressing Ready
cuts a quarter off the turn's full length (90 s becomes 67.5 s from the start of the turn), but always leaves at least
5 seconds; this happens once per turn and a freeze gives the turn its full time again. Everyone ready ends the turn as
before (`RoomSettings.early`, `client/src/game/turnClock.ts`).

### The clock waits for the turn summary

After a turn every child sees its summary ("End of turn 1!"), and the next turn's clock does not run while they read
it. It starts for everyone at the same moment once most children who play have closed the summary: more than half of
them (1 of 1, 2 of 2, 2 of 3, 3 of 4; computer kings and children the computer took over do not count), also for those
still reading. A child who walked away never holds up the game: the clock starts anyway
`RoomSettings.SUMMARY_WAIT_SECONDS` (30 s) after the turn ended. Meanwhile the top bar shows how many have read it, and
children who closed it may already give orders and press Ready (half of an even number of them Ready cut the turn
short the moment the clock starts). A game without a turn clock, a freeze, or a server restart never waits
(`RoomService.summaryRead`, WebSocket `{"type":"summaryRead"}`; the offline version does the same).

### Freezing a game

Any child in the room or the host can freeze a running game (❄ in the top bar). The turn clock stops, the
game is saved with this turn's orders, and Ready and new orders wait. Pressing Resume gives the turn its full time
again; children who were ready press Ready once more. A game with a turn clock also freezes itself when no screen
has been connected for `KC_AUTO_PAUSE_SECONDS`, so nobody's turns run out while everyone is away (a reload is
shorter than that and changes nothing). A frozen game is kept for `KC_PAUSED_ROOM_DAYS` instead of `KC_ROOM_IDLE_DAYS`.

A saved room keeps only the seed and the children's orders, so after a restart every game is rebuilt
exactly by replaying them (computer kings decide the same way again).

### REST

| Call | Who | What |
|---|---|---|
| `POST /api/rooms` (body: settings, optional) | host | Creates a room, returns `code` and `hostToken` |
| `GET /api/rooms/{code}` | anyone | Lobby: the seven seats and who sits where |
| `POST /api/rooms/{code}/join` `{"name":"Ania"}` | child | Takes the first free child seat, returns the player `token` |
| `POST /api/rooms/{code}/start` | host (`X-Host-Token`) | Starts the game; empty child seats go to the computer |
| `POST /api/rooms/{code}/end-turn` | host | Ends the turn now |
| `GET /api/rooms/{code}/state` | child (`X-Player-Token`) | The game as this child sees it |
| `POST /api/rooms/{code}/orders` | child | Replaces this turn's orders, returns problems (empty = OK) |
| `POST /api/rooms/{code}/ready` `{"ready":true}` | child | "I'm done"; the turn ends when every child is ready |
| `POST /api/rooms/{code}/pause` `{"paused":true}` | child or host | Freezes the game (`false` carries on) |

Errors come back as `400 {"error":"error.key"}`; the client translates the key.

### WebSocket `/ws`

The client sends `{"type":"hello","code":"123456","token":"…"}` (or `hostToken` for the host's screen), then
`orders`, `ready` and `endTurn`. The server pushes `lobby`, `state` (after every turn, with the Chronicle
and the child's own Ledger), `ready`, `problems`, `ordersOk` and `error`. Details are in `GameSocket.java`.

## Client

`client/` is the game in the browser: TypeScript and a Canvas map, no framework. It installs as an app (PWA)
on phones and computers. All pixel art is drawn in code (`client/src/game/sprites.ts`), so there are no image files
except the app icon, which `scripts/make-icons.mjs` draws during the build.

The map is 3D by default (`client/src/game/map3d/`, WebGL with [three.js](https://threejs.org), MIT licence): land
with hills, mountains and water, sunlight and shadows, castles, villages and armies as small models built in code
from simple shapes (no model or image files). It can be dragged, zoomed (wheel, pinch or the buttons) and turned a
quarter round; clicks become fields, so the game logic is the same as on the flat map. Borders, the grid, the
fields an army can reach and the planned moves are painted onto the ground. The 3D code is loaded only when it is
used. Where the computer has no graphics card (software WebGL, as in test browsers) the flat pixel map is shown;
`localStorage['kc.map3d'] = 'force'` turns 3D on there anyway, and the **2D** / **3D** button switches by hand.

The first screen asks what to do: **New game** or **Join a game** (a link with `?room=123456` opens Join with the
code filled in; a saved seat still offers to go back to that game). On New game the host picks how many children
play (1 to 7); the computer plays the other kingdoms, by default one Advanced, one Pro and the rest Beginners, and the
host can change each one (`client/src/game/newGame.ts`). The offline version has no Join: one child against six
computer kingdoms, each with its own level.

```bash
cd client
npm install
npm run dev          # http://localhost:5173, talks to the server on http://localhost:8080
npm test             # rules and texts
npm run build        # dist/ is served by the Java server (KC_CLIENT_DIR)
```

The server address comes from `?server=https://…` in the page address (remembered on the device), or from
`VITE_SERVER_URL` at build time.

The child is never left wondering what to do: Grosik, the treasurer, shows one next step at a time above the map
(build a market, a farm, a gold mine, walk to the ruins, end the turn), with a blinking yellow frame on the map and
"Show me", which selects the right castle, village, field or army. The suggestions come from `src/game/advisor.ts`
and are only hints: the child can give any order. The first game starts with three short cards (story, goal,
Grosik); the full tour of the screen is behind the "?" button. After every turn a short card shows gold and food
before and after, and what happened to the child's kingdom.

Languages: English with Polish tooltips (hover with the mouse, or hold a finger on a dotted word), or the full
Polish version whose tooltips show the English word. Every text the server can send has a translation; a test
reads the engine sources to make sure.

Orders are JSON with an `order` field, for example `{"order":"build","settlementId":3,"building":"MARKET"}`.

## Offline version (no server)

The whole game can also run inside one web page: the Java engine is compiled to JavaScript with
[TeaVM](https://teavm.org) (`browser/`), and `client/src/local/` plays the server's part (rooms, Ready, the turn
clock), so the rules and the computer kings are exactly the same as on the server. One child plays against six
computer kings; the game is kept on the device and comes back after a reload.

```bash
mvn -B -pl browser -am package     # browser/target/js/kc-engine.js
cd client
npm run build:offline              # dist-offline/kings-and-castles-offline.html
```

The result is a single HTML file that opens straight from the disk (double click), with no internet needed except
for the web fonts. Any build of the client that includes the engine also plays offline with `?server=local` in the
page address.

## Deployment

The Java server also serves the built game page (`KC_CLIENT_DIR=client/dist`), so the whole game lives at one
address, https://kc.pointsapp.pl. Every change on `main` is tested and deployed to a small VPS (mikr.us), as a Docker container behind the Caddy that already serves pointsapp
and Cloudflare by `.github/workflows/deploy.yml`. Setup and the secrets it needs (in Polish) are in
[`deploy/README.md`](deploy/README.md).

To run the server version on your own computer:

```bash
mvn -B package
cd client && npm ci && npm run build && cd ..
KC_CLIENT_DIR=client/dist java -jar server/target/server-0.1.0-SNAPSHOT.jar   # http://localhost:8080
cd client && npm run e2e      # plays a two-child game in a real browser against that server
```
