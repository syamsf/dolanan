# Phone Tennis

A tennis game that runs in the browser on your laptop. Phones are the rackets: swing your
phone and the player on screen swings. Up to four people can play, and the AI fills any empty
spot.

## Requirements

- Node 24
- The laptop and the phones on the same Wi-Fi network

## Run it

```
npm install
npm run dev
```

The terminal prints a `Network` URL such as `https://192.168.1.20:5173/`. Open that URL in a
browser on the laptop. The page uses a self-signed certificate, so the browser shows a warning
the first time: choose Advanced, then continue to the site. You only need to do this once.

## The lobby

Press Start on the title screen to reach the lobby:

- **QR code and room code.** Players join by scanning the code (see Phones below).
- **Mode.** Solo (you against the AI), Versus (one player per side) or Doubles (up to four).
- **AI level.** Easy, Normal or Hard. It plays any side without a human.
- **Match length.** 1 game, 3 games or 5 games (first to win 1, 2 or 3 games).

Each player card shows who is connected and a latency dot (green is good, red is laggy).

## Keyboard fallback

No phone handy? Press **K** in the lobby to add a keyboard player. Press it again for a second
one.

| Key | Action |
| --- | --- |
| Space | Swing (first keyboard player) |
| Enter | Swing (second keyboard player) |
| ArrowUp + swing | Lob |
| ArrowDown + swing | Slice |
| Shift + swing | Topspin |

On a serve, the same key tosses the ball and then hits it.

## Demo mode

Open the page with `?demo` added to the URL (for example `https://192.168.1.20:5173/?demo`) to
watch the AI play a doubles match on its own, restarting after each one. Click once on the page
to enable sound.

## How shots work

- **Timing steers the ball.** Where the ball is when you swing decides which way it goes
  (early and late send it to opposite sides). A well-timed hit shows NICE! and is cleaner;
  a mistimed one shows EARLY, LATE or WRONG SIDE.
- **Swing power sets speed and depth.** A harder swing is faster and deeper, and a soft one is
  slower and shorter.
- **Tilt picks the shot type.** Tilt the screen up for a lob, down for a slice. Held level, a
  gentle swing is a flat shot and a hard swing is topspin.

## Phones

An Android app is coming. Until then, a temporary browser controller lives at `/play/`; the
QR code in the lobby already points to it. It will be removed once the app exists.

## Troubleshooting

- **The page won't load, or the QR code is missing.** The terminal must show a `Network` URL.
  Check that the laptop is on Wi-Fi and that a firewall isn't blocking port 5173.
- **The warning page appears again.** Open the Network URL (not `localhost`) and accept the
  certificate for that address.
- **The wrong address is printed or shown.** A laptop with several networks (VPN, Docker) can
  pick the wrong one. Disconnect the extra network, or type the right address into the browser.
- **No sound.** Browsers start muted until you click: press Start (or click the page in demo
  mode).
- **Choppy graphics.** Close other heavy tabs. Make sure the browser has hardware acceleration
  turned on.
- **"Lost the connection to the server."** The dev server stopped. Restart `npm run dev` and
  reload the page.
- **A phone shows a red latency dot.** Move closer to the router or switch the phone to the 5 GHz
  band. Swings are timestamped, so moderate lag is corrected, but a very laggy phone will feel
  late.

## Development

```
npm test           # unit tests
npm run typecheck  # TypeScript
npm run build      # bundle check only: the relay runs in the dev server (npm run dev), so a build alone does not serve the game
```
