import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const ping = onDemand({
  id: 'ping',
  name: 'Table tennis',
  kind: 'sports',
  line: 'Read the spin: orange dives, blue floats.',
  indonesian: {
    name: 'Tenis meja', line: 'Baca putarannya: oranye menukik, biru melayang.', keys: 'panah mengayun ke arah itu: atas, bawah, atau samping',
    guide: ['Pegang seperti bet: ujung atas HP adalah betnya. Gesek ke atas untuk topspin, ayun ke samping untuk bola melengkung. Bola biru: gesek ke atas.', 'Potong ke bawah untuk backspin. Bola tinggi: smes.'],
  },
  lengths: [{ value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 7,
  lengthTitle: 'Points',
  serve: 'swing',
  two: true,
  moves: { how: ['Hold it like a bat. Brush up, chop down, or swing sideways.', 'Pegang seperti bet. Gesek ke atas, potong ke bawah, atau ayun ke samping.'] },
  keys: 'arrows swing that way: up, down or sideways',
  guide: [
    { clip: 'forehand', text: 'Hold it like a bat: the top end is its face. Brush up for topspin, swing sideways for a curve. A blue ball: brush up.' },
    { clip: 'overhead', text: 'Chop down for backspin. A high ball: smash it.' },
  ],
  howTo: [
    ['ring', ['Wait for yellow', 'Tunggu kuning'], ['A ring closes on the ball. Swing when it turns yellow. Your player moves alone.', 'Lingkaran menutup ke bola. Ayun saat menjadi kuning. Pemainmu bergerak sendiri.']],
    ['spin', ['Read the colour', 'Baca warnanya'], ['Orange dives, blue floats. Against a blue ball, brush up.', 'Oranye menukik, biru melayang. Untuk bola biru, gesek ke atas.']],
    ['heights', ['Brush, chop or smash', 'Gesek, potong, atau smes'], ['Brush up for topspin, chop down for backspin, swing sideways for a curve. Smash a high ball.', 'Gesek naik untuk topspin, potong turun untuk backspin, ke samping untuk melengkung. Smes bola tinggi.']],
  ],
}, () => import('./play.ts'));
