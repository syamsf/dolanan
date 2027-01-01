import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of innings. */
export const batting = onDemand({
  id: 'batting',
  name: 'Baseball',
  kind: 'sports',
  line: 'Hit it where nobody is, and run.',
  indonesian: {
    name: 'Bisbol', line: 'Pukul ke tempat kosong, lalu lari.', keys: 'panah atas memukul tinggi, kiri atau kanan datar, bawah rendah; melempar: pilih dengan kiri, atas, kanan, bawah, lalu panah bawah',
    guide: ['Genggam HP seperti tongkat pemukul, dengan dua tangan. Ayun saat lingkaran hijau: ke atas untuk bola tinggi, ke samping untuk datar. Untuk melempar, ayun ke bawah.'],
    special: { title: 'Main', off: 'Inning', on: 'Sepuluh lemparan' },
  },
  special: { title: 'Play', off: 'Innings', on: 'Ten pitches', length: 1 },
  lengths: [{ value: 1, label: '1 inning' }, { value: 2, label: '2 innings' }, { value: 3, label: '3 innings' }],
  defaultLength: 2,
  lengthTitle: 'Innings',
  serve: 'swing',
  two: true,
  whole: true,
  moves: { how: ['At bat: swing when the ring is green. As pitcher: choose one, then swing down.', 'Memukul: ayun saat lingkaran hijau. Melempar: pilih satu, lalu ayun ke bawah.'] },
  keys: 'up swings high, left or right flat, down low; to pitch choose with left, up, right or down, then down arrow on the ring',
  guide: [{ clip: 'sword', text: 'Hold the phone tight like a bat, with both hands. Swing when the ring is green: up for a high ball, sideways for a flat one. To pitch, swing it down.' }],
  howTo: [
    ['ring', ['Swing on green', 'Ayun saat hijau'], ['Up sends it high and far, but it can be caught. Sideways is flat and quick. Early goes left, late goes right.', 'Ke atas: tinggi dan jauh, tapi bisa ditangkap. Ke samping: datar dan cepat. Terlalu cepat ke kiri, terlambat ke kanan.']],
    ['plate', ['Let bad ones go by', 'Biarkan bola ngawur'], ['A bad pitch comes wide of the plate: do not swing. Three of them, and you walk to first base.', 'Bola ngawur datang jauh dari plate: jangan diayun. Tiga kali, kamu jalan ke base satu.']],
    ['cards', ['Then you pitch', 'Lalu kamu melempar'], ['Choose fast, slow, curve or bad, then swing down when the ring is green. Mix them: that is hard to hit.', 'Pilih cepat, lambat, melengkung, atau ngawur, lalu ayun ke bawah saat hijau. Campur, supaya sulit dipukul.']],
  ],
}, () => import('./play.ts'));
