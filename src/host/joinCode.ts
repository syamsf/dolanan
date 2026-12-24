import QRCode from 'qrcode';
import { joinUrl } from '../core/helpers.ts';

/** How often the laptop's LAN address is looked up again, so that a Wi-Fi switch can't leave a stale QR code. */
const LAN_CHECK_MS = 5000;

/** Where phones join a room, as text and as a QR code; both null until known. */
export class JoinCode {
  room: string | null = null;
  url: string | null = null;
  qr: string | null = null;

  constructor(private readonly onChange: () => void) {
    setInterval(() => void this.refresh(), LAN_CHECK_MS);
  }

  set(room: string): void {
    this.room = room;
    void this.refresh();
  }

  /** The address is only known at the time it is looked up: a laptop that hops networks gets another one. */
  private async refresh(): Promise<void> {
    const forRoom = this.room;
    if (!forRoom) return;
    const info = await fetch('/api/info')
      .then((r) => r.json() as Promise<{ lanIp: string | null }>)
      .catch(() => null);
    if (!info && this.url) return; // a failed check keeps the code already on screen
    const next = joinUrl(info?.lanIp ?? null, location.hostname, location.port, forRoom);
    if (this.room !== forRoom || next === this.url) return; // a newer room took over, or nothing changed
    this.url = next;
    this.onChange();
    try {
      const image = await QRCode.toDataURL(next, { width: 280, margin: 1 });
      if (this.url !== next) return;
      this.qr = image;
      this.onChange();
    } catch (err) {
      console.error('QR code failed; the join URL is still shown', err);
    }
  }
}
