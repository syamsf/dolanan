import type { ActRow, ArrowRow, MatchHead, MoveRow, PointRecord, RunRow, SaveMatch, StrikeRow, ThrowRow } from '../../src/shared/matchData.ts';

/** A small valid match record. */
export const MATCH_ID = '00000000-0000-4000-8000-000000000001';

export const head = (over: Partial<MatchHead> = {}): MatchHead => ({
  ended: 'cut', seconds: 12.5, game: 'badminton', mode: 'singles', length: 11, difficulty: 'normal', seed: 1766480000000, score: '1\u20130', winner: null,
  rules: { ai: { sigma: 0.105 } }, paused_s: 0, fps_median: 60, fps_low: 58, screen_delay_ms: 20, online: false, host_ms_median: 31, host_ms_high: 40,
  players: [
    { slot: 0, team: 0, kind: 'phone', phone_id: 'c1', name: 'Sam', aim: { left: -25, middle: 35, right: 83 }, delay_ms_median: 31, delay_ms_high: 60, disconnects: 0, ai_took_over_s: 0, felt: null, total: null, seen_late_ms: null, line: null },
    { slot: 2, team: 1, kind: 'ai', phone_id: null, name: 'AI', aim: null, delay_ms_median: null, delay_ms_high: null, disconnects: 0, ai_took_over_s: 0, felt: null, total: null, seen_late_ms: null, line: null },
  ],
  ...over,
});

export const record = (no = 1): PointRecord => ({
  point: { no, server_slot: 0, winner_team: 0, reason: 'in', last_slot: 0, hits: 1, seconds: 1.8, score_after: `${no}-0` },
  shots: [
    { no: 1, slot: 0, by_ai: false, serve: true, at_s: 3.2, faced: null, faced_kind: null, time_s: null, run_m: null, height_m: null, warned: false, outcome: 'hit', timing_ms: null, power: 0.7, side: 'fore', tip_deg: 12, point_deg: -4.5, drop_button: false, delay_ms: 31, head_deg: 101.5, way_deg: 12, steer: -0.4, early_swings: 0, extra_swings: 0, shot: 'serveLong', kind: null, quality: 'good', lane: null, target_x: -1.3, target_z: -5.9, landed: 'in', ai: null },
    { no: 2, slot: 2, by_ai: true, serve: false, at_s: 4.4, faced: 'serveLong', faced_kind: null, time_s: 1.2, run_m: 2.4, height_m: 1.9, warned: false, outcome: 'missed', timing_ms: null, power: null, side: null, tip_deg: null, point_deg: null, drop_button: false, delay_ms: null, head_deg: null, way_deg: null, steer: null, early_swings: 0, extra_swings: 0, shot: null, kind: null, quality: null, lane: null, target_x: null, target_z: null, landed: null, ai: { timing_ms: 80, shot: 'clear', fooled: false } },
  ],
});

export const save = (over: Partial<SaveMatch> = {}): SaveMatch => ({ id: MATCH_ID, age: 20, head: head(), record: record(), ...over });

export const thrown = (no = 1, over: Partial<ThrowRow> = {}): ThrowRow => ({
  no, slot: 0, by_ai: false, frame: 1, ball: 1, fresh: true, at_s: 6.5, place_m: 0.05, aimed_deg: 0.2, angle_deg: 0.31, speed_kmh: 27.5, curve: 0.4, gutter: false,
  stood: '1111111111', remained: '0000001000', felled: 9, dps: 540, twist_deg: 52.5, heading_deg: -12, delay_ms: 28, ...over,
});

export const shot = (no = 1, over: Partial<ArrowRow> = {}): ArrowRow => ({
  no, slot: 0, by_ai: false, target: 1, arrow: 1, at_s: 6.5, dist_m: 15, moving: false, wind_ms: -1.2, yaw_deg: 4.21, pitch_deg: 1.35, pull: 0.96,
  off_x_m: 0.05, off_y_m: -0.112, points: 9, kite: false, kind: 'still', lull_ms: 0, gust_ms: 0, golden: false, hold: 'upright', shake_deg: 0.12, jerk_deg: 0.2, aim_s: 4.7, delay_ms: 28, ...over,
});

export const strike = (no = 1, over: Partial<StrikeRow> = {}): StrikeRow => ({
  no, slot: 0, by_ai: false, round: 1, at_s: 6.5, clock_s: 4.25, kind: 'cut', line_deg: 88, guard_deg: 90, across_deg: 2, came: 'hit', strength: 0.6, push_m: 0.9, edge_m: 2.45, wild: false, delay_ms: 28, full_sword: false, timely: null, ...over,
});

export const act = (no = 1, over: Partial<ActRow> = {}): ActRow => ({
  no, slot: 0, by_ai: false, round: 2, load: 1, at_s: 41.5, night: null, what: 'shot', target: 2, live: true, sort: null, good_pct: 60, seen: false, lost: 1, lit: 0, left_in: 5, points: null, how: 'phone', took_s: null, ...over,
});
export const runRow = (over: Partial<RunRow> = {}): RunRow => ({ slot: 0, nights: 2, points: 1450, kept: true, charms: ['kendang', 'gong'], masks: ['fog'], earned: 1900, spent: 450, bought: ['saw'], ...over });

export const move = (no = 1, over: Partial<MoveRow> = {}): MoveRow => ({
  no, slot: 0, by_ai: false, part: 1, at_s: 6.52, faced: 'dink', asked: 'up', way: 'right', what: 'pop', came: 'early', timing_ms: -210, strength: 0.7, won: false, delay_ms: 28, more: { height: 0.61, run: 1.2 }, ...over,
});
