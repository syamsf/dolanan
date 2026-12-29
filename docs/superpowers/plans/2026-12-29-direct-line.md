# Direct line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone on the same Wi-Fi as the screen talks to it directly, with the server as the way in and the backup.

**Architecture:** The page offers a WebRTC data channel through the relay, the phone answers. Messages that count once go both ways and are told apart by a number; streams go one way.

**Tech Stack:** TypeScript, Vitest, browser WebRTC; Kotlin, `io.github.webrtc-sdk:android-prefixed-stripped:150.7871.10` (package `livekit.org.webrtc`).

**Spec:** docs/superpowers/specs/2026-12-29-direct-line-design.md

## Global Constraints

- PROTOCOL_VERSION stays 4. A phone message stays under 4096 bytes. App 1.20 (versionCode 22), minSdk 26, targetSdk 36.
- Alive: something heard in the last 1500 ms. Direct ping every 400 ms. Again after 5, 15, 30, 60 s.
- No STUN or TURN server. Only private IPv4 addresses leave the phone.
- No Claude attribution in commits. Nothing is pushed or deployed.

## Review Focus

- The direct line dies in mid-rally (Wi-Fi off, router isolates): the swing still counts once, by the server. (Task 2, 4)
- Both copies of a swing arrive: it counts once, also when the server's comes first. (Task 1)
- An old app, or a phone at another screen: no offer, nothing changes. (Task 2)
- The page is reloaded or the phone rejoins: numbers and lines begin anew, no message is taken for an old one. (Task 1, 2)
- A stray or broken offer or answer, or one for an earlier try: ignored, the server line stays. (Task 2, 4)

### Task 1: The messages and the numbers

**Files:** Modify `src/shared/protocol.ts`, `protocol-fixtures/*.json`; create `src/core/numbered.ts`; tests `tests/shared/fixtures.test.ts` (reads the fixtures), `tests/core/numbered.test.ts`.

**Produces:** `PhoneMsg` and `HostToPhone` gain `{ type: 'direct'; id: number; sdp: string }`; `Numbered = { n?: number }` on what both parsers return; `STREAMS: ReadonlySet<PhoneMsg['type']>`;
`class Once { fresh(m: PhoneMsg & Numbered): boolean }`.

- [ ] Fixtures: `direct` valid both ways; invalid without `sdp`, with one over 3500 characters, with `id` not whole. `n` survives on a swing and a hit; a bad `n` is dropped and the message kept.
- [ ] `Once`: without `n` always fresh; the same `n` twice is fresh once; a swing with n 4 after a blade with n 9 is fresh; a blade with n 8 after n 9 is not; it remembers at least the last 500.
- [ ] Implement, run, commit.

### Task 2: The page's side

**Files:** Create `src/host/directLines.ts`, `src/host/rtc.ts`; test `tests/host/directLines.test.ts`.

**Produces:** `interface Rtc { offer(): Promise<string>; answer(sdp: string): Promise<void>; send(raw: string): void; close(): void }`;
`class DirectLines { constructor(o: { open(on: { open(): void; message(raw: string): void; closed(): void }): Rtc; offer(id: string, m: Direct): void; heard(id: string, m: PhoneMsg & Numbered): void }); joined(id, app?): void; left(id): void; answered(id, m: Direct): void; tick(now): void; alive(id, now): boolean; send(id, m: HostToPhone): boolean }`; `speaksDirect(app?: string): boolean`.

- [ ] Tests with a pretend Rtc: no offer to 1.19 or none; one offer to 1.20 and 2.0; an answer with an old id is ignored; alive only after something was heard, and until 1500 ms after; a try that is not open after 8 s counts as failed;
  tries after 5, 15, 30, 60 s and then none; `left` closes; a message that is no phone message, or over 4096 characters, or a `join` or `direct`, is dropped; more than 500 in a second are dropped.
- [ ] Implement, run, commit.

### Task 3: In the match

**Files:** Modify `src/host/main.ts`, `src/core/clocks.ts`, `src/core/ui.ts`, `src/core/words.ts`, `server/kept-page.ts`, `README.md`; tests `tests/core/clocks.test.ts`, `tests/core/hud.test.ts`, `tests/server/relay.test.ts`.

**Produces:** `PhoneClocks.pong(id, h0, p, now, direct?)`, `PhoneClocks.rtt(id, direct?)`; `Chip.direct?: true`.

- [ ] The two ways have their own round trips; a label says `48 ms direct`; the relay passes `direct` both ways and keeps `n`.
- [ ] `fromPhone` asks `Once` first, whichever way it came; `buzz` sends both ways.
- [ ] Implement, run, commit.

### Task 4: The app

**Files:** Create `net/Direct.kt` (interfaces, `privateOnly(sdp)`), `net/RtcDirect.kt`; modify `protocol/Protocol.kt`, `session/PhoneSession.kt`, `AppViewModel.kt`, `build.gradle.kts`, `libs.versions.toml`, `AndroidManifest.xml`; tests `PhoneSessionTest.kt`, `net/DirectTest.kt`, fixtures.

**Produces:** `interface DirectConnector { fun answer(offer: String, listener: DirectListener): DirectHandle }`, `DirectListener { onAnswer(sdp); onOpen(); onMessage(text); onClosed() }`, `DirectHandle { send(text); close() }`.

- [ ] Session tests: an offer is answered with its id; a swing goes both ways with one number; a blade goes only directly while it is alive, by the server 1.5 s after the last word; a direct ping is answered directly; the same hit twice buzzes once;
  a new offer replaces the line; leaving, pausing and a lost socket close it; without an offer no message has a number.
- [ ] `privateOnly` keeps 192.168/16, 10/8, 172.16/12 candidates and drops the rest.
- [ ] RtcDirect does everything on a thread of its own: closing waits for WebRTC's threads, which may wait for the session's lock.
- [ ] Implement, run, commit.

### Task 5: For real

- [ ] The page against a second browser as the phone, over the real relay: connects, a swing counts once, survives the direct line being cut. (`scripts/direct-check.ts`)
- [ ] The app in an emulator against the page. Then the whole suite, a fresh reviewer for the branch, the app on the user's phone, and numbers from real swings.
