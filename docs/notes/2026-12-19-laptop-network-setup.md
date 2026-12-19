# Laptop network setup: Wi-Fi power saving and the firewall

Two laptop settings decide whether phones can join and whether play feels responsive. Both were
diagnosed on 2026-12-19 on this laptop:

- Wi-Fi device: `wlan0`
- Home connection: your home Wi-Fi's NetworkManager connection name (written `<home-wifi>` below)
- LAN: `192.168.1.0/24`, with the laptop at `192.168.1.20`
- Firewall: `ufw`, default incoming policy `DROP`

Adjust the names for another machine.

## 1. Turn off Wi-Fi power saving

### Why

In power-save mode the Wi-Fi card sleeps between beacons, and the access point holds incoming
packets until it wakes. Messages from the phones then arrive in bursts, hundreds of milliseconds
late. Serves feel delayed, and swings arrive after the ball has gone past; the game shows
"Wi-Fi lag".

Measured from the phone with `ping` (round trip):

| Laptop Wi-Fi power save | Phone → laptop | Laptop → phone |
|---|---|---|
| On (the default here) | 243 ms average, 800 ms worst | 155–590 ms |
| Off | 9 ms average, 17 ms worst | 62 ms average, 120 ms worst |
| Off, plus the app's low-latency Wi-Fi lock | — | 6 ms average, 14 ms worst |

The phone side is handled by the app: it holds Android's low-latency Wi-Fi lock while it is on
screen. Only the laptop needs this setting.

### Check

```
iw dev                          # lists Wi-Fi devices (here: wlan0)
iw dev wlan0 get power_save    # "Power save: on" means it's on
```

### Turn it off for this session (resets on reboot or reconnect)

```
sudo iw dev wlan0 set power_save off
```

### Turn it off permanently for the home network only (recommended)

This leaves power saving on for other networks, which saves battery away from home. The
NetworkManager property `802-11-wireless.powersave` takes 0 = default, 1 = ignore,
2 = disable, 3 = enable.

```
nmcli -t -f NAME,TYPE connection show --active   # find the connection name (<home-wifi>)
nmcli connection modify "<home-wifi>" 802-11-wireless.powersave 2
nmcli connection up "<home-wifi>"         # reconnect to apply
```

(`nmcli connection modify` may ask for authentication; prefix it with `sudo` if it does.)

### Or turn it off permanently for every Wi-Fi network

Create `/etc/NetworkManager/conf.d/wifi-powersave-off.conf`:

```
[connection]
wifi.powersave = 2
```

Then run `sudo systemctl restart NetworkManager`.

### Verify from the phone

With wireless debugging paired (`adb mdns services` lists the phone):

```
adb shell ping -c 20 -i 0.5 192.168.1.20     # expect an average around 10 ms
```

## 2. Open the game port in the firewall

### Why

`ufw` drops incoming connections by default. Phones connect to the laptop's dev server, so its
port (5173 by default) must accept connections from the home LAN, and nothing wider.

### Open it to the home LAN only

```
sudo ufw allow from 192.168.1.0/24 to any port 5173 proto tcp
```

Tighter: accept only on the Wi-Fi interface, not Docker bridges or a VPN.

```
sudo ufw allow in on wlan0 from 192.168.1.0/24 to any port 5173 proto tcp
```

The rule matches any network that uses `192.168.1.x`, and many café and hotel networks do. The
safest habit is to **open the port only while playing** and remove the rule afterwards.

### Close it after playing

```
sudo ufw status numbered        # find the rule's number
sudo ufw delete <number>
# or by its spec:
sudo ufw delete allow from 192.168.1.0/24 to any port 5173 proto tcp
```

The rule for port 5199 (`[7]` on 2026-12-19) only existed for a leftover test server. It is not
needed:

```
sudo ufw delete allow from 192.168.1.0/24 to any port 5199 proto tcp
```

### Verify from the phone

```
adb shell "toybox nc -z -w 3 192.168.1.20 5173 && echo open || echo closed"
```

| Result | Meaning |
|---|---|
| `open` | The firewall allows it and the server is running. |
| `Connection refused` | The firewall allows it, but nothing is listening. Start `npm run dev`. |
| `Timeout` | The firewall is dropping it, or the phone is on another network. |

## What an open port exposes

The Vite dev server serves project files to anyone who can reach the port. `vite.config.ts`
blocks the sensitive ones with `server.fs.deny`:

- Vite's defaults: `.env`, certificates and keys, `.npmrc`, `.git`.
- `**/android/**`, which holds the signing passwords in `android/keystore.properties`.
- `*.{jks,keystore}`.

The release key itself lives outside the project (`~/.config/phone-tennis/release.jks`), and the
server refuses it. Keep that deny list in place whenever the Vite config changes. Opening the port
only while playing limits what's exposed to the time you're actually using it.

## Related troubleshooting

- **Phone stuck on "Reconnecting…" with "Can't reach the laptop at X".** The QR code was made for
  an address the laptop no longer has, for example after switching Wi-Fi. Reload the game page
  (the QR code also refreshes itself every 5 s) and rescan.
- **Vite says "Found another Vite dev process for this project".** Another dev server is still
  running. Stop it (`kill <PID>`, PID from the error) before `npm run dev`.
