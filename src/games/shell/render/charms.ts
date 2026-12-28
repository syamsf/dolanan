import { BoxGeometry, CylinderGeometry, DoubleSide, type CanvasTexture, type Group } from 'three';
import { canvasTexture, surface } from '../../../core/render/kit.ts';
import { BLACK, CHARMS, isBlack, type CharmId } from '../charms.ts';
import { BRASS, copies, group, solid } from './things.ts';

/** Drawn on a small leather figure, 100 x 100. */
export const DRAWN: Record<CharmId, string> = {
  kendang: 'M22 34h56l8 16-8 16H22l-8-16zM36 34l-6 32M64 34l6 32',
  kentongan: 'M38 12h24v70q-12 10-24 0zM47 28h6v38h-6z',
  kelereng: 'M34 66a15 15 0 1 1 .1 0M68 72a12 12 0 1 1 .1 0M58 36a11 11 0 1 1 .1 0',
  kerupuk: 'M50 14c18-6 34 10 30 28 10 18-8 40-28 36-22 8-40-10-34-30-8-20 14-38 32-34M40 40h4M60 36h4M54 58h4M36 58h4',
  angklung: 'M18 22h64M30 22v52M30 74h14V34M58 22v40h16V30M22 82h58',
  kunang: 'M50 40a13 13 0 1 1-.1 0M50 38L38 22M50 38l12-16M37 52L16 40M63 52l21-12M34 72l-12 10M66 72l12 10',
  payon: 'M10 52l40-32 40 32M22 48v36M78 48v36M22 62h56',
  gong: 'M50 20a30 30 0 1 1-.1 0M50 41a9 9 0 1 1-.1 0M20 12h60',
  celengan: 'M22 54q0-22 28-22 24 0 28 18l8 4v10l-9 4-5 14h-9l-2-8H42l-2 8h-9l-4-13q-5-5-5-15zM34 34l-6-12 16 8M44 26h16M70 48h.1M22 52q-10-2-8-12',
  batik: 'M18 18h64v64H18zM50 18l32 32-32 32-32-32zM50 36l14 14-14 14-14-14zM50 50h.1',
  keranjang: 'M18 46h64l-9 38H27zM28 46a22 30 0 0 1 44 0M23 60h54M26 72h48M42 46l3 38M58 46l-3 38',
  payung: 'M12 50q38-62 76 0zM50 14v64q0 10 10 8M32 50q18-30 36 0',
  korek: 'M46 86V44h8v42zM50 12q16 18 0 32-16-14 0-32',
  sisa: 'M28 16h44l-7 68H35zM33 66q8-6 17 0t16 0M58 56l14-48',
  gerhana: 'M50 18a32 32 0 1 1-.1 0M60 24a26 26 0 1 0 0 52M50 4v6M50 90v6M4 50h6M90 50h6',
  sumur: 'M26 46h48v38H26zM20 46h60M30 46V20M70 46V20M22 20h56M50 20v18M44 38h12v8M26 60h48M26 72h48M42 46v14M58 60v12',
  lintah: 'M24 76q-10-20 8-26t24-14 24-16M32 84q-2-16 12-20t26-16 14-26M72 16l12-4 6 10M36 62l8 8M48 52l8 8M60 40l8 8',
  cermin: 'M50 10a23 25 0 1 1-.1 0M50 60v28M42 88h16M40 34l12-12M42 46l20-20',
};
const leather = (id: CharmId): CanvasTexture | null => canvasTexture(256, 300, (g) => {
  g.fillStyle = isBlack(id) ? '#1d1428' : '#c8442f';
  g.fillRect(0, 0, 256, 300);
  g.strokeStyle = isBlack(id) ? '#c58bff' : '#ffcf6a';
  g.lineWidth = 9;
  g.strokeRect(14, 14, 228, 272);
  g.setLineDash([3, 14]);
  g.lineWidth = 6;
  g.strokeRect(30, 30, 196, 240);
  g.setLineDash([]);
  g.translate(48, 62);
  g.scale(1.6, 1.6);
  g.lineJoin = g.lineCap = 'round';
  g.stroke(new Path2D(DRAWN[id]));
});
const thread = new CylinderGeometry(0.0016, 0.0016, 0.04, 5);
const plate = new BoxGeometry(0.062, 0.073, 0.004);
const maps = new Map<CharmId, CanvasTexture | null>();
/** `glows`: by itself, in the dark at the table. */
function tag(id: CharmId, glows: number, color: string): Group {
  if (!maps.has(id)) maps.set(id, leather(id));
  const map = maps.get(id)!;
  const m = surface(map, isBlack(id) ? '#1d1428' : '#c8442f', 0.6);
  m.side = DoubleSide;
  if (map) {
    m.color.set(color);
    m.emissive.set('#ffffff');
    m.emissiveMap = map;
    m.emissiveIntensity = glows;
  }
  return group(solid(thread, BRASS, [0, -0.02, 0]), solid(plate, m, [0, -0.076, 0]));
}
const each = (make: (id: CharmId) => Group): Record<CharmId, () => Group> => Object.fromEntries([...CHARMS, ...BLACK].map((id) => [id, copies(() => make(id))])) as Record<CharmId, () => Group>;
const AT_TABLE = each((id) => tag(id, 0.35, '#ffffff'));
const AT_STALL = each((id) => tag(id, 0.12, '#c9a9a2'));
/** A charm on its thread; it hangs from the origin. */
export const charmTag = (id: CharmId): Group => AT_TABLE[id]();
/** The same under the lantern of the stall, which is bright. */
export const charmForSale = (id: CharmId): Group => AT_STALL[id]();
