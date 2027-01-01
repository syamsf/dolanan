import { onDemand } from '../../core/lazy.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';

/** `cfg.length` is the number of heats; in the relay there are at most so many. */
export const sendok = onDemand({
  id: 'sendok',
  name: 'Balap kelereng',
  kind: 'traditional',
  line: 'Carry the marble. Do not drop it!',
  indonesian: {
    name: 'Balap kelereng', line: 'Bawa kelerengnya. Jangan sampai jatuh!', keys: 'panah atas berjalan, tahan Spasi juga untuk berlari; kiri, kanan, dan bawah memiringkan sendok',
    guide: ['Pegang HP mendatar, layarnya di atas: HP-mu adalah sendok. Diam saat bedug berbunyi, itulah posisi datar. Dorong jempol ke depan untuk berjalan, lebih jauh untuk berlari.'],
    special: { title: 'Main', off: 'Lomba', on: 'Estafet 2 lawan 2' },
  },
  special: { title: 'Play', off: 'Race', on: 'Relay, 2 against 2' },
  lengths: [{ value: 1, label: '1 heat' }, { value: 3, label: '3 heats' }],
  defaultLength: 3,
  lengthTitle: 'Heats',
  serve: 'swing',
  each: true,
  full: true,
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Hold it flat, like a spoon. Thumb forward walks, further runs. Tilt to keep the marble in.', 'Pegang mendatar seperti sendok. Jempol ke depan: jalan, lebih jauh: lari. Miringkan, jaga kelerengnya.'] },
  keys: 'up arrow walks, with Space it runs; left, right and down tilt the spoon',
  guide: [{ clip: 'still', text: 'Hold the phone flat, its screen up: it is the spoon. Keep still while the drum beats: that is level. Push your thumb forward to walk, and further to run.' }],
  howTo: [
    ['spoon', ['The phone is the spoon', 'HP-mu adalah sendok'], ['Hold it flat. The marble rolls where you tilt: keep it in the middle.', 'Pegang mendatar. Kelereng menggelinding ke arah miringnya: jaga di tengah.']],
    ['ahead', ['Walk, or dare to run', 'Jalan, atau nekat lari'], ['Push your thumb forward to walk, further to run. Running shakes the spoon a lot more.', 'Dorong jempol ke depan untuk jalan, lebih jauh untuk lari. Berlari jauh lebih goyang.']],
    ['dropped', ['Save it on the rim', 'Selamatkan di bibir'], ['On the rim it hangs for a moment: tilt back at once. If it falls, you lose time. Slow down for curves and the plank.', 'Di bibir sendok kelereng tertahan sebentar: cepat miringkan balik. Kalau jatuh, waktumu hilang. Pelan di tikungan dan papan.']],
  ],
}, () => import('./play.ts'));
