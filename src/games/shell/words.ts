import type { Words } from '../../core/lang.ts';

/** Every sentence twice: English, Indonesian. A key that ends in _ says what the thing does. */
export const WORDS = {
  // Who and what
  you: ['You', 'Kamu'],
  dalang: ['Dalang', 'Dalang'],
  pot: ['Points', 'Poin'],
  lampsYou: ['You have {n} left.', 'Lampumu tinggal {n}.'],
  lampsHim: ['Dalang has {n} left.', 'Lampu Dalang tinggal {n}.'],
  // Loading
  loaded: ['{l} live, {b} blank', '{l} tajam, {b} hampa'],
  shake: ['He shakes them, so nobody knows the order.', 'Dia mengocoknya, supaya tidak ada yang tahu urutannya.'],
  inGo: ['In they go, one by one.', 'Dimasukkan satu per satu.'],
  again: ['A new load', 'Isian baru'],
  // Turns
  yourTurn: ['Your turn. Use items, then shoot.', 'Giliranmu. Pakai barang, lalu tembak.'],
  hisTurn: ['Dalang’s turn.', 'Giliran Dalang.'],
  hisDoubt: ['He takes his time. He is not sure.', 'Dia berpikir lama. Dia tidak yakin.'],
  hisSure: ['He does not hesitate at all.', 'Dia tidak ragu sama sekali.'],
  turn: ['Your turn', 'Giliranmu'],
  watch: ['Watch the table', 'Lihat meja'],
  // Shots
  aimYou: ['You aim at Dalang.', 'Kamu membidik Dalang.'],
  aimHim: ['Dalang aims at you.', 'Dalang membidikmu.'],
  aimYouSelf: ['The gun turns round until it points at you.', 'Senapan berputar sampai mengarah kepadamu.'],
  aimHimSelf: ['He turns the gun on himself.', 'Dia mengarahkan senapan ke dirinya.'],
  live: ['Live!', 'Tajam!'],
  blank: ['Blank', 'Hampa'],
  selfGood: ['A blank at yourself: you go on.', 'Hampa ke diri sendiri: kamu lanjut.'],
  hisSelfGood: ['A blank at himself: he goes on.', 'Hampa ke dirinya: dia lanjut.'],
  nothing: ['Nothing happens. The turn passes.', 'Tidak terjadi apa-apa. Giliran pindah.'],
  pumpNow: ['Pump the gun.', 'Kokang senapannya.'],
  winRound: ['You win the round', 'Kamu menang babak ini'],
  loseRun: ['You lose', 'Kamu kalah'],
  // Points and charms
  shotBase: ['Shot', 'Tembakan'],
  kendang: ['Kendang', 'Kendang'],
  kendang_: ['A drum. Blank at yourself: multiplier +2', 'Hampa ke diri sendiri: pengali +2'],
  kentongan: ['Kentongan', 'Kentongan'],
  kentongan_: ['A watchman’s drum. Live at Dalang: multiplier +2', 'Tajam ke Dalang: pengali +2'],
  kelereng: ['Kelereng', 'Kelereng'],
  kelereng_: ['Marbles. +10 for every spent shell on the table', '+10 untuk setiap selongsong di meja'],
  // Items
  saw: ['Saw', 'Gergaji'],
  saw_: ['The next live shot takes one lamp more.', 'Tembakan tajam berikutnya memadamkan satu lampu lebih banyak.'],
  sawn: ['Sawn off.', 'Laras terpotong.'],
  do_saw: ['Saw back and forth', 'Gergaji bolak-balik'],
  do_pump: ['Pull the phone back, then push', 'Tarik ponsel, lalu dorong'],
  putBack: ['Put it back', 'Taruh lagi'],
  use: ['Pick it up', 'Ambil'],
  cancel: ['Back', 'Kembali'],
  do_saw_touch: ['Slide back and forth', 'Geser bolak-balik'],
  do_pump_touch: ['Slide down, then up', 'Geser ke bawah, lalu ke atas'],
  do_saw_keys: ['Hold or tap Space', 'Tahan atau ketuk Spasi'],
  key_use: ['Space: pick it up', 'Spasi: ambil'],
  key_shoot: ['Hold Space: shoot', 'Tahan Spasi: tembak'],
  sawn_already: ['Sawn off already', 'Larasnya sudah terpotong'],
  // The gun on the phone
  atHim: ['Dalang', 'Dalang'],
  atMe: ['Yourself', 'Diri sendiri'],
  hold: ['hold to shoot', 'tahan untuk menembak'],
  goOn: ['a blank: go on', 'hampa: lanjut'],
  touchOnly: ['Touch only', 'Sentuhan saja'],
  keys: ['Arrows choose, Space does, Backspace puts back', 'Panah untuk memilih, Spasi untuk memakai, Backspace untuk menaruh lagi'],
  esc: ['Esc: lobby', 'Esc: lobi'],
  toLang: ['Ganti ke bahasa Indonesia', 'Change to English'],
} as const satisfies Words;
export type Key = keyof typeof WORDS;

/** Those a phone may be sent: the app has them too (protocol-fixtures/table-words.json). */
export const PHONE_KEYS: readonly Key[] = [
  'yourTurn', 'hisTurn', 'watch', 'do_saw', 'do_pump', 'do_saw_touch', 'do_pump_touch', 'saw', 'saw_', 'sawn_already',
  'putBack', 'use', 'cancel', 'atHim', 'atMe', 'hold', 'goOn', 'dalang', 'you', 'touchOnly',
  'inGo',
];
