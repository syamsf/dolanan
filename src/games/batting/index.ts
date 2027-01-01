import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of innings. */
export const batting = onDemand({
  id: 'batting',
  name: 'Baseball',
  kind: 'sports',
  line: 'Hit it where nobody is, and run.',
  indonesian: {
    name: 'Bisbol', line: 'Pukul ke tempat kosong, lalu lari.', keys: 'panah atas memukul tinggi, kiri atau kanan datar, bawah rendah; melempar: pilih dengan kiri, atas, kanan, bawah, lalu panah bawah; tekan panah berkali-kali untuk lari, dan sekali saat lingkaran pas untuk menangkap',
    guide: ['Genggam HP seperti tongkat pemukul, dengan dua tangan. Ayun saat lingkaran hijau: ke atas untuk bola tinggi, ke samping untuk datar. Lalu ayunkan untuk lari. Untuk melempar, ayun ke bawah.'],
    special: { title: 'Main', off: 'Inning', on: 'Sepuluh lemparan' },
  },
  special: { title: 'Play', off: 'Innings', on: 'Ten pitches', length: 1 },
  lengths: [{ value: 1, label: '1 inning' }, { value: 2, label: '2 innings' }, { value: 3, label: '3 innings' }],
  defaultLength: 2,
  lengthTitle: 'Innings',
  serve: 'swing',
  two: true,
  whole: true,
  moves: { how: ['At bat: swing on green, then pump to run. As pitcher: choose, swing down, then catch on the ring.', 'Memukul: ayun saat hijau, lalu ayunkan HP untuk lari. Melempar: pilih, ayun ke bawah, lalu tangkap saat lingkaran pas.'] },
  keys: 'up swings high, left or right flat, down low; to pitch choose with left, up, right or down, then down arrow on the ring; push any arrow again and again to run, and once on the ring to catch',
  guide: [{ clip: 'sword', text: 'Hold the phone tight like a bat, with both hands. Swing when the ring is green: up for a high ball, sideways for a flat one. Then pump it to run. To pitch, swing it down.' }],
  howTo: [
    ['ring', ['Swing on green', 'Ayun saat hijau'], ['Up sends it high and far, but it can be caught. Sideways is flat and quick. Let a wide one go by.', 'Ke atas: tinggi dan jauh, tapi bisa ditangkap. Ke samping: datar dan cepat. Bola yang melebar, biarkan lewat.']],
    ['run', ['Pump to run', 'Ayun untuk lari'], ['After a hit, pump your phone as fast as you can: that is how fast you run, and how many bases you get.', 'Setelah kena, ayunkan HP secepat mungkin: secepat itu kamu lari, dan sebanyak itu base yang kamu dapat.']],
    ['cards', ['Then you pitch and catch', 'Lalu kamu melempar dan menangkap'], ['Choose a pitch and swing down on green. When they hit it, swing on the ring to catch it, and swing again to throw.', 'Pilih lemparan dan ayun ke bawah saat hijau. Kalau bolanya kena, ayun saat lingkaran pas untuk menangkap, lalu ayun lagi untuk melempar.']],
  ],
}, () => import('./play.ts'));
