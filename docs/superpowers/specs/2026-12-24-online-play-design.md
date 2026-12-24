# Online play

Date: 2026-12-24. Status: approved by the user on 2026-12-24, the waiting ball included.

## Intent

The user: "add the functionality over the internet, for now i'll using cloudflare tunnel ... if it's online, it should
show the player own screen". A friend plays from their own home, on their own computer or TV, with their own Android
phone as the racket. Each screen shows the view of the people in front of it.

This is step 2 of 3. Step 1, split screen, is done. Step 3 is bowling and archery all at once.

Decided by the user: a friend looks at their own computer or TV, not at their phone; the laptop runs the match and
sends positions; and the friend opens a link that is new each time (a free quick tunnel, no account).

## What it looks like

**On your laptop**, the lobby has a new button, "Play online". It takes some seconds, then:

    Play online                                     [Stop]
    Send this link to your friends:
    https://some-random-words.trycloudflare.com/?room=ABCD&key=...   [Copy]
    1 friend's screen is connected

**Your friend** opens the link in a browser:

    Join Dolanan            ->     Scan with your phone     (their own QR code)
    [ Start ]                      Players: Ann, Budi
                                   Tennis, Versus. Waiting for the host to start.

They scan the code on their own screen; the app joins your game from there. You choose the sport and start the match.
In the match your screen shows your side and theirs shows their side, each filling the whole screen.

## Goals

1. All four sports can be played by people in two to four homes.
2. Each screen shows its own people's view: full screen for one side, split when both sides sit at that screen.
3. A friend's swing is judged by what they saw, so distance does not make their timing worse, and nobody loses time to
   react because the other player is far away.
4. The friend needs a link, a browser and the app: no account, and nothing to install on their computer.
5. Nothing on the laptop can be reached from the internet except what a friend needs to play.
6. Playing in one room works as today, and does not need the internet.

## Non-goals

- Finding strangers to play with, chat, voice, or accounts.
- Your own fixed address. The design leaves room for it: only the part that starts the tunnel would change.
- iPhones. Keyboard players at a friend's screen.
- Aim calibration and "Measure" at a friend's screen. They set their screen's delay with the - and + buttons.
- A friend's screen changing the sport or starting the match.
- Everyone bowling or shooting at once (step 3): bowling and archery take turns, and every screen shows the same turn.
- Cheating by a friend you invited yourself.

## It would be a failure if

- a stranger could open project files, the database, or start or watch a game without the link;
- the friend's swings were often called late when they were not;
- the picture on the friend's screen stuttered on a normal home connection;
- playing at home got worse.

## Measured

One run through a quick tunnel, 30 s, 1.7 KB 30 times a second, both ends on the user's laptop on Wi-Fi:

| | Middle | 95% | 99% | Worst |
|---|---|---|---|---|
| One way, ms | 29 | 80 | 133 | |
| Round trip, ms | 59 | 126 | 167 | 245 |
| Gap between two arrivals, ms (33 sent) | | | 111 | 239 |

One moment of a match, written out plainly: tennis 1.7 KB (at most 2.2), badminton 1.5, bowling 1.5, archery 1.3. That
is about 0.4 Mbit/s of upload for each friend's screen. Everything a scene draws from is plain data in all four sports,
apart from score tables kept as Maps. A real friend's connection has not been measured.

## Approaches

How the match gets to the other screen, chosen by the user on 2026-12-24:

| Approach | For | Against |
|---|---|---|
| **1. The laptop runs the match and sends positions** (chosen) | Sharp; one truth; little data | Friends see it slightly late |
| 2. Every computer runs the match from the swings | Least delay | Two computers that disagree show two matches |
| 3. Send video | Little work for the friend's computer | Blurry, heavy upload, poor fit for this tunnel |

How the laptop is opened to the internet, my call:

| Approach | For | Against |
|---|---|---|
| **A. A second, small door for the tunnel only** (chosen) | What is not on its short list does not exist for a stranger; home play untouched | One more server to look after |
| B. The tunnel leads to the server we use now | Nothing to build | It hands out project files, and anyone could make rooms and saves |
| C. One new server for both | One thing | Every home feature must be kept apart from strangers by rules that can be forgotten |

## How it works

### Starting

`npm start` builds the game and serves it at the same address as today, without the development server. "Play online" is
there only then: friends must get the same version as the laptop runs. In `npm run dev` the button says so instead.

"Play online" makes a new secret key, opens the door on the laptop's own address (127.0.0.1) and starts `cloudflared`
towards it. The link is shown once the address answers. Asking for it too early makes computers remember "not found", so
the first try is about 10 s after the tunnel is up, then every 5 s; after 45 s it says what went wrong. "Stop", or
stopping `npm start`, ends the tunnel, closes the door and throws the key away. If the tunnel dies, the lobby says that the
link has ended and offers a new one. If `cloudflared` is missing, it says how to get it.

### The door

It serves only: the built page and its files, from a list made when it opens; the app to download; and, with the
right key, the join page and the live connection, `/ws`. Anything else is "not found".

Someone who comes through the door can only be a friend's **screen** or a **phone**. They cannot make a room, save, or
read anything from the database. Those stay with the page on the laptop.

Limits: 12 live connections; 4 KB a message; 200 messages a second from each. Wrong keys are only
refused: the key cannot be guessed, and a pause would shut friends out whenever someone opens a broken link. At most 3 friends' screens and, as today, 4 phones.

Cloudflare carries the traffic and could read it: names, swings and positions. As at home, matches are stored in your
database with the name and phone model of everyone who played; the friend's join page says so in one line.

### The friend's screen

The same page, opened with a room and key. It never runs a match. The laptop sends it:

- **about the match**, when it changes: sport, mode, names, who is a person, who sits at which screen, chips, "Waiting
  for ...", results;
- **a moment**, 30 times a second: the time on the laptop's clock and what the match looks like. One may be skipped on a
  slow line;
- **events** (hits, points, bounces), each with its time. These are never skipped.

The friend's page keeps its clock in step with the laptop's as the phones do now. It shows the match a little in the past, 100 ms
to start with and up to 300 if the line is uneven, changing slowly so that nobody sees it. Between two moments it
blends: the core blends players, ball and rings, and each sport its own things. Events are shown at their own time, with
sound, trails, words and score made by the same code as on the laptop.

The friend's page confirms what it has received. When half a second of moments is still unconfirmed the laptop sends no more
until the line has caught up, and then goes on with the newest. Without this they would pile up unseen on the way. A
screen that confirms nothing for 3 s counts as dropped.

### Which view

As in step 1, but by screen: a screen shows the sides on which its own people play.

| People at this screen | Picture |
|---|---|
| On one side, singles | Full, close behind the player, as when playing alone |
| On one side, doubles | Full, from behind the pair |
| On both sides | Split |
| Nobody (only watching) | The whole court |
| Bowling and archery | The turn being played, as now |

Each screen has its own 4-letter room code, and a phone belongs to the screen whose code it scanned. So the present app
already works with a second screen at home. The lobby marks who is online.

### Fair timing

Today a match has one screen delay for everyone. In tennis and badminton it becomes one for each player, and may change
during a match:

- at the laptop: the Screen setting, as today;
- at a friend's screen: how far in the past it shows the match, plus its own Screen setting. It tells the laptop. At most
  500 ms: 300 in the past and 200 of Screen setting.

The match already goes back to the moment a player saw when they swung. A swing may also be on its way for 0.15 s today; for
a friend that becomes what their line needs, up to 0.3 s.

### The ball waits for a friend

When a friend hits, the laptop learns of it 0.15 to 0.3 s after the ball reached their racket. Today a late hit is made
up for: the ball jumps onto its new path, as far along as it would have been. Then the other player loses that time, and in a
trial a badminton smash took only 0.32 to 0.50 s from hit to hit. The friend would see the ball fly past before it jumps.

So online the match itself waits: when the ball reaches a friend's racket and their swing has not arrived, the match
stands still, at most as long as their swing may take. As soon as it arrives, or cannot come any more, the match goes on from
there. It looks like the short stop on impact that many games have. Everyone sees the same, and nobody loses time. A swing made
early enough makes no pause at all. The pause is only for players at a friend's screen; at the laptop everything is as today.

| | The match waits (chosen by the user) | The ball jumps |
|---|---|---|
| Time to react | As at home | 0.15 to 0.3 s less, of as little as 0.32 s |
| Look | A blink of standing still when a friend hits | The ball flies past, then jumps |
| Pace | A long rally takes a little longer | As at home |

This is tried first of all, on a pretend slow line, and played by the user before the rest is built.

### Bowling and archery

These judge an arrow or a ball when the message arrives, which is too late for a friend:

- **Archery:** the arrow is judged against the target where the friend saw it. Their own sight is drawn as soon as it arrives, without
  the 100 ms of waiting. It still trails their hand by about 0.1 s. That is a known limit.
- **Bowling:** when a friend lets go of an aim button, the player goes back to where the friend saw them stop.

### When something goes

- **A friend's phone drops:** as today: wait, then the computer takes over; they get their place back.
- **A friend's screen drops:** the page tries again by itself. After 3 s its players count as gone, as when their phones
  drop, since they cannot see. A screen with nobody playing at it never stops the match.
- **The laptop's page is hidden:** friends see "Waiting for the host". The match stands still, as today.
- **The laptop's page is reloaded:** the match is lost, as today, but the link, the friends' screens and their phones stay for
  60 s, and the page takes them back into a new lobby. After that friends see "The game has ended".

### The app, version 1.7

It understands the join links with `https`, and joins over the secure connection with the key. Typing an
address by hand stays for home. The join page tells friends that version 1.7 is needed and offers it. It includes the
archery thumb fix of 1.6.1, which was never installed. `targetSdk` stays 36. Older apps keep working at home.

## What is stored

A match is stored in your database as today, with two more things: that it was online, and each player's typical delay in place of the
one for the match. The report keeps online matches out of its numbers on how hard the computer plays. Old records stay as they are.

## Built in two parts, each playable

1. **A second screen at home.** Another computer on the same Wi-Fi opens a link and shows its own view, with the present app.
   A tool pretends the line is slow and uneven. It starts with the waiting ball. The user plays it before part 2.
2. **The internet:** the door, the tunnel, `npm start`, "Play online" and the app 1.7. It ends with a match against a
   real friend.

## Tests

- What each kind of connection may and may not do, by each door: every message of the laptop's page is refused at the internet door.
- The door gives "not found" for `/package.json`, `/src/...`, `/docker/.env`, `/api/info` and paths with `..`; a wrong or missing key gets no connection; limits hold.
- Every moment of a match in each sport survives being sent: written out, read back and drawn data is the same.
- Playback over a pretend line (30 to 150 ms, uneven, with gaps): time never runs backwards, every event is shown once and in order.
- In tennis and badminton, a swing timed on what a friend saw gets the same result as the same swing at the laptop, at any delay up to 500 ms.
- The time from a friend's hit to the next contact is the same as at home, at any delay; without a friend's screen no match ever waits.
- An arrow at a swaying target scores as it would have where the friend saw the target.
- A reload of the laptop's page keeps the link and brings friends back; after 60 s it does not.
- Which view each screen gets, as in the table. The step 1 tests still pass.
- By eye and measured: two browsers and two pretend phones, all sports; both screens at 60 pictures a second; then through a real tunnel.

## Left to the builder

- How messages are written down, as long as a moment stays below 4 KB and `core` never imports `games`.
- The looks of the friend's lobby, within the present style.
- How the match standing still is drawn, so that it feels like a hit and not like a fault.
