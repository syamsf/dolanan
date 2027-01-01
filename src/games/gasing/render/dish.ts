import { BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import { canvasTexture, matte } from '../../../core/render/kit.ts';
import { bowl, G, GAPS } from '../rules.ts';

const FULL = Math.PI * 2;
const near = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** The bowl: painted, with a striped rail, and a rim with three gaps. */
export function dish(): Group {
  const g = new Group();
  const [rings, around] = [26, 96];
  const [at, uv, index]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j <= around; j++) {
      const [r, a] = [(i / rings) * G.r, (j / around) * FULL];
      at.push(Math.cos(a) * r, bowl(r), Math.sin(a) * r);
      uv.push(0.5 + (Math.cos(a) * r) / G.r / 2, 0.5 + (Math.sin(a) * r) / G.r / 2);
      if (i === rings || j === around) continue;
      const k = i * (around + 1) + j;
      index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
    }
  }
  const paint = canvasTexture(1024, 1024, (c) => {
    const f = c.createRadialGradient(512, 512, 30, 512, 512, 512);
    f.addColorStop(0, '#ffcf8a');
    f.addColorStop(0.55, '#e79a52');
    f.addColorStop(1, '#b9652e');
    c.fillStyle = f;
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(110,40,10,.10)';
      c.beginPath();
      c.moveTo(512, 512);
      c.arc(512, 512, 430, (i / 16) * FULL, ((i + 1) / 16) * FULL);
      c.fill();
    }
    c.lineWidth = 7;
    c.strokeStyle = 'rgba(255,255,255,.55)';
    for (const r of [120, 260]) { c.beginPath(); c.arc(512, 512, r, 0, 7); c.stroke(); }
    const rail = (G.rail / G.r) * 512;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * FULL;
      if (GAPS.some((q) => near(a, q) < G.gap)) continue;
      c.fillStyle = i % 2 ? '#ffd21f' : '#7a3a12';
      c.beginPath();
      c.arc(512, 512, rail + 17, a, a + 0.0873);
      c.arc(512, 512, rail - 17, a + 0.0873, a, true);
      c.fill();
    }
    // The ways out: red, with arrows that go over the edge.
    for (const q of GAPS) {
      c.save();
      c.translate(512, 512);
      c.rotate(q);
      c.fillStyle = 'rgba(216,32,47,.38)';
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 512, -G.gap, G.gap);
      c.arc(0, 0, 372, G.gap, -G.gap, true);
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 15;
      c.lineCap = c.lineJoin = 'round';
      for (const r of [402, 442, 482]) { c.beginPath(); c.moveTo(r - 20, -34); c.lineTo(r, 0); c.lineTo(r - 20, 34); c.stroke(); }
      c.restore();
    }
  });
  const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)).setIndex(index);
  geo.computeVertexNormals();
  const bed = new Mesh(geo, new MeshStandardMaterial({ ...(paint ? { map: paint } : { color: '#e79a52' }), roughness: 0.4, side: DoubleSide }));
  bed.receiveShadow = true;
  g.add(bed);
  const edge = [...GAPS].sort((a, b) => a - b);
  const [wall, lip, knob] = [matte('#d8202f', 0.4), matte('#fff4e0', 0.4), matte('#ffd21f', 0.35)];
  edge.forEach((a, i) => {
    const [from, to] = [a + G.gap, (edge[i + 1] ?? edge[0]! + FULL) - G.gap];
    for (const [thick, high, m] of [[0.085, 0.03, wall], [0.04, 0.12, lip]] as const) {
      // Rolled over, it goes round from x to z.
      const o = new Mesh(new TorusGeometry(G.r + 0.09, thick, 12, 60, to - from).rotateX(Math.PI / 2), m);
      o.position.y = bowl(G.r) + high;
      o.rotation.y = -from;
      o.castShadow = o.receiveShadow = true;
      g.add(o);
    }
    for (const e of [from, to]) {
      const o = new Mesh(new SphereGeometry(0.11, 18, 14), knob);
      o.position.set(Math.cos(e) * (G.r + 0.09), bowl(G.r) + 0.07, Math.sin(e) * (G.r + 0.09));
      o.castShadow = true;
      g.add(o);
    }
  });
  const skirt = new Mesh(new CylinderGeometry(G.r + 0.14, G.r + 0.26, bowl(G.r), 72, 1, true), matte('#7a3f1c', 0.6));
  skirt.position.y = bowl(G.r) / 2;
  g.add(skirt);
  return g;
}
