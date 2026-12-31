import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const padel = onDemand({
  id: 'padel',
  name: 'Padel',
  kind: 'sports',
  line: 'A glass court: the ball comes back off the walls.',
  indonesian: {
    name: 'Padel', line: 'Lapangan kaca: bola memantul dari dindingnya.', keys: 'panah: atas lob, kiri dan kanan ke sudut, bawah smes',
    guide: ['Pegang seperti bet: ujung atas HP adalah betnya. Angkat untuk lob, atau ayun ke samping ke sudut kaca. Dua lingkaran: pukul sekarang, atau tunggu pantulan kaca.', 'Ayun ke bawah untuk smes bola tinggi.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Hold it like a paddle. Lift for a lob, swing sideways for a corner, down to smash.', 'Pegang seperti bet. Angkat untuk lob, ayun ke samping untuk ke sudut, ke bawah untuk smes.'] },
  keys: 'arrows: up is a lob, left and right the corners, down a smash',
  guide: [
    { clip: 'forehand', text: 'Hold it like a paddle: the top end is its face. Lift it for a lob, or swing it sideways into a corner. Two rings: hit it now, or wait until it comes back off the glass.' },
    { clip: 'overhead', text: 'Swing it down to smash a high ball.' },
  ],
  howTo: [
    ['ring', ['Wait for yellow', 'Tunggu kuning'], ['A ring closes on the ball. Swing when it turns yellow. Your player runs alone.', 'Lingkaran menutup ke bola. Ayun saat menjadi kuning. Pemainmu berlari sendiri.']],
    ['glass', ['Two rings? You choose', 'Dua lingkaran? Pilih'], ['Hit the ball at the first one, or wait until it comes back off the glass.', 'Pukul di lingkaran pertama, atau tunggu sampai bola memantul dari kaca.']],
    ['heights', ['Lob, corner or smash', 'Lob, sudut, atau smes'], ['Lift for a lob over them, swing sideways into a corner, and down to smash a high ball.', 'Angkat untuk lob di atas lawan, ayun ke samping ke sudut, dan ke bawah untuk smes bola tinggi.']],
  ],
}, () => import('./play.ts'));
