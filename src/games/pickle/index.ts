import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const pickle = onDemand({
  id: 'pickle',
  name: 'Pickleball',
  kind: 'sports',
  line: 'Soft at the net, until one pops up. Then smash.',
  indonesian: {
    name: 'Pickleball', line: 'Pelan di net, sampai ada yang melambung. Lalu smes.', keys: 'panah: atas pelan, kiri dan kanan melebar, bawah keras',
    guide: ['Pegang seperti bet: ujung atas HP adalah betnya. Angkat untuk bola pelan, atau ayun ke samping untuk membuat lawan berlari.', 'Ayun ke bawah untuk smes bola yang melambung.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Hold it like a paddle. Lift for a soft ball, swing down to smash.', 'Pegang seperti bet. Angkat untuk bola pelan, ayun ke bawah untuk smes.'] },
  keys: 'arrows: up is soft, left and right go wide, down is hard',
  guide: [
    { clip: 'forehand', text: 'Hold it like a paddle: the top end is its face. Lift it for a soft ball, or swing it sideways to make them run.' },
    { clip: 'overhead', text: 'Swing it down to smash a ball that pops up.' },
  ],
  howTo: [
    ['ring', ['Wait for yellow', 'Tunggu kuning'], ['A ring closes on the ball. Swing when it turns yellow. Your player runs alone.', 'Lingkaran menutup ke bola. Ayun saat menjadi kuning. Pemainmu berlari sendiri.']],
    ['heights', ['Low: lift. High: smash', 'Rendah angkat, tinggi smes'], ['The arrow shows which. Lift the phone for a low ball, swing down on a high one. Sideways makes them run.', 'Panahnya memberi tahu. Angkat HP untuk bola rendah, ayun turun bola tinggi. Ke samping membuat lawan berlari.']],
    ['kitchen', ['Orange: let it bounce', 'Oranye: biarkan memantul'], ['A ball into the orange strip has to bounce before you hit it. Keep it soft there, until one flies high.', 'Bola ke area oranye harus memantul dulu sebelum dipukul. Main pelan di sana, sampai ada yang melambung.']],
  ],
}, () => import('./play.ts'));
