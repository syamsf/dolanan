# A new title screen and a game selector for many games

Date: 2026-12-29. Status: approved by the user on 2026-12-29. Branch `feat/title-selector`, from `master` 752785c.
Mockups: https://claude.ai/artifact/C7x7LMkNtzfa5Fn75RryP8 (private). Their source and the pictures: `.superpowers/sdd/2026-12-29-title-selector/` in the main folder (not in git).

## Intent

The user asked for a new title screen and game selector, with mockups to choose from, and then: "there'll be a lot of games, more than 30 perhaps".
Today the title is a white card over the game, and the games are six grey text buttons in a form. That form has no room for 30.

Whoever opens Dolanan should see at once that it is a game, find the one they want among many, and be in a match with few clicks.

## Decided by the user

- Title screen **A**: the game fills the screen, with a band along the bottom.
- Selector **D**, the wall: picture tiles with filters, the chosen game at the right, joining in a bar along the bottom.
- The kinds of game are **Sports, Traditional and Table**.

Everything else is the builder's proposal. *(my call)* marks what could well have gone another way.

## Goals

1. Any game is at most one filter, some scrolling and one click away, with 6 games as with 50.
2. The QR code, the room code, who is here and the link for friends elsewhere stay in sight while a game is chosen.
3. Going through the games is smooth: a click on a tile shows its picture, words and settings within one picture of the screen, whatever has to be loaded. The picture may be the tile's, enlarged, until the large one is there.
4. Everything the lobby can do today can still be done.
5. English and Indonesian, as everywhere.

## Non-goals

- New games. The other names in the mockups are examples.
- Search by typing, favourites, choosing with the phone as a remote control. Each can be added to this later.
- The look of the results, calibration, the scoreboards, the phone app, or the lobby on a friend's screen, which stays as it is.
- Loading each game's own code only when it is picked. All games are in one file today, about 1.5 MB for six (with three.js), and that has to change
  before there are many more. It is work of its own; this design only makes sure that a game's tile and settings need nothing of its scene.

## It would be a failure if

- somebody who knows the game today could not find Calibrate, the screen delay or the obstacles any more;
- the wall looked empty or unfinished with today's six games;
- it were harder to start a match than now.

## Approaches

| Approach | For | Against |
|---|---|---|
| A, B, C: a strip, six doors, a list with the pinwheel | Lively | Made for about six games |
| E: shelves, as on a streaming service | The chosen game is large | About 13 games in sight; finding one takes scrolling |
| **D: a wall with filters (chosen by the user)** | About 20 games in sight; quick | The game itself is seen only as a picture |

## The title screen

- The game plays over the whole screen, uncovered but for a white band along the bottom: the wordmark, the line "Your phone is the gear. Up to four players on one big
  screen.", "Download the app", on the public site "What is kept", and at the right a large orange Start that fills the band's height. ID/EN stands at the top right.
- Behind it plays the game last played in this browser, otherwise tennis as today. Never a game with a `warning`: then tennis *(my call)*.
- The camera is as it is; the band may cover what is lowest in the picture.
- Opened on a phone, on the public site, it says where to play, as today, without Start. In a narrow window the band's parts stand below each other.
- Start does what it does today, and leads to the selector, where the game that played behind the title is the chosen one. So a game with a `warning` is never chosen by itself.
- A friend's screen uses the same title; behind it plays Tennis, as today.

## The selector

It covers the whole screen in blue. **Nothing is drawn or played behind it**, so the graphics card rests *(my call)*.

### The wall

- Filters above: All, Played lately, Sports, Traditional, Table. One without any game is not shown: today Traditional is not, and Played lately only once something was played.
- Tiles: picture and name. The chosen one is yellow. The order is that of `GAMES`; in Played lately the last one is first.
- The tiles are larger while there are few *(my call)*: 3 in a row up to 6 games, 4 up to 12, otherwise 5. It goes by all games, not by the filter, so tiles do not change size.
- It scrolls up and down, and the part of a row that shows at the bottom says that there is more. The filters stay.
- Coming back from a match, the same filter and game are chosen, and its tile is in sight.
- Played lately is kept in this browser: the last 10 different games, noted when a match begins (not for calibration). Where the browser forbids it, for this visit only.

### The chosen game, at the right

- Its picture, name, one line of what one does in it, how many can play ("1 to 4 players"), its settings and Start match.
- The settings are today's: Mode, AI, length, and the game's own choice, such as bowling's Lane (Normal, Obstacles). All stand there at once, up to four rows; the picture
  gives way to them. Each shows under the same conditions as today. Mode has no Calibrate any more: see More.
- Under Start stands why it cannot start, as today, and then Start is grey. That the files are still being fetched stands there too, but does not make it grey.
- **How to hold your phone** *(my call)*. Today it always stands beside the settings; now it comes when it is needed:
  - while somebody at this screen is still setting up their phone, the moving picture of that takes the game's picture's place, in every game (setting up is the same in all of them; today only
    Tennis and Badminton show it);
  - the first time a game is started in this browser, Start first shows how to hold the phone in this game, with a button "Go". The game is made ready meanwhile;
  - at any time by a button in the corner of the game's picture, and under More.
- On the public site a game with a `warning` first shows it, as today, when its tile is clicked; "Another game" leaves the one before chosen.

### Joining, in the yellow bar

- The QR code, "Scan with your phone" and the room code. At home, also the address to type, which on the public site is too long.
- The seats of the chosen game and mode, in today's order: name, colour, the dot for the connection, "Setting up…", "At another screen", "Screen gone"; "AI" or "Free" where nobody is.
  Seats that this mode does not use are not shown. Who has no seat stands behind them: "Bench: …".
- "Copy link for friends" on the public site. When the browser does not let it copy, the link is shown to be copied by hand.
- ID/EN, More, and the wordmark.

### More

A card over the wall with what is needed rarely. Esc, a click beside it or Close closes it. It holds:

- **Calibrate**, for a game that has it. It begins at once, with the first player who has a phone at this screen. Nobody changes seats, and the mode stays as it was *(my call)*. When it cannot begin, the reason is
  written beside it.
- **Screen delay**, with less, more and Measure, for a game in which it matters.
- **How to hold your phone.**
- **Playing without a phone:** press K, and the keys of this game.
- **Another screen:** the address to open on it, and how many there are.
- **Play online**, at home only, with all it says today. It goes when the tunnel goes (task 11 of the public site).
- Download the app, and What is kept.

### When a game is picked

Today a picked game counts only once it has loaded, and then its scene is built at once, which holds the page up for a moment. From now on:

- **It counts at once:** settings, seats and phones follow it, and friends' screens name it.
- **Its files are fetched** when nothing else was clicked for 0.6 s *(my call)*, so clicking through ten games fetches one. Friends' screens fetch after the same pause.
- **Its scene is built only when Start (or Calibrate) is pressed**, or right away if it is the one already built. Until it is there, the game's picture fills the screen with "Getting Bowling ready…". Start can be pressed while
  the files are still on their way. How long building takes for each game is measured first; where it is over 3 s on the user's laptop, that is looked into *(my call)*.
- When the files cannot be fetched, the game stays chosen, the reason stands under Start, and it is tried again every 3 seconds for as long as it is chosen.

**Going past a game changes nothing for good** *(my call)*. The lobby remembers the mode and the seats that people chose themselves. A game without that mode takes the nearest one by today's rule, and going
back to a game that has it brings mode and seats back. Today Tennis Versus, then Archery, then Tennis ends in Doubles. Each game's length and own choice begin at their usual values, as today.

### Without a mouse

Tab reaches everything. In the wall the arrows go from tile to tile and Enter picks. The chosen tile has the focus when the selector opens; when More closes, the focus is back on it. K adds a player at the
keyboard, as today, also while a tile or a button has the focus (today it does nothing then). The mark of the focus can be seen on every colour.

### Sizes

Drawn for 1600 by 900, and larger or smaller with the screen, so that it reads the same on a TV as on a laptop. At 1280 by 720 no text is under 14 px. In a window under 1000 px wide the parts
stand below each other and the page scrolls.

## What a game brings

Every game says, besides what it says today: its kind (`sports`, `traditional` or `table`), its line in both languages, and its pictures: one for the tile, one for the panel. Today's six: Last Shell
is `table`, the others `sports`. A test fails when a game lacks one of these.

Pictures are taken from the game itself by a script, `npm run pictures -- <game>`, looked at by a person and committed with the game. A tile is at most 60 kB, a panel's picture 150 kB. Only those in
sight are fetched. Until one is there, or when it cannot be fetched, the tile shows the pinwheel's blades on a colour. The site's own server does not know `.jpg` files yet; it has to.

## Left to the builder

File layout, names, how the arrows find the next tile, the exact spacing (follow the mockup), and in which steps it is built.

## How it is proven

- Tests: the filters, Played lately, the columns by number of games, what shows when (each condition above), a pick that counts at once and a fetch that waits, mode and seats that come back, both languages.
- Clicking through all games quickly in a real browser: no picture of the screen takes over 50 ms, and one game is fetched.
- In a real browser, with today's six games and with 32 pretend ones, at 1280 by 720, 1600 by 900, 1920 by 1080 and 3840 by 2160: nothing cut off or covered, no text too small.
- The trial of the public site (`scripts/site-trial.ts`), which clicks through title and lobby, passes for all six games; local play and split screen too.
- The user looks at it before it goes into `master`.
