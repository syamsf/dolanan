import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLADE, BLADES, FOLD, TILE, iconSvg, iconUrl, wordmarkHtml } from '../../src/shared/logo.ts';

const count = (s: string, part: string): number => s.split(part).length - 1;

describe('the pinwheel logo', () => {
  it('has four blades, a quarter turn apart, in two colours that take turns', () => {
    expect(BLADES.map((b) => b.turn)).toEqual([0, 90, 180, 270]);
    expect(BLADES[0]!.color).toBe(BLADES[2]!.color);
    expect(BLADES[1]!.color).toBe(BLADES[3]!.color);
    expect(BLADES[0]!.color).not.toBe(BLADES[1]!.color);
  });
  it('draws the icon on its yellow tile', () => {
    const svg = iconSvg();
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"'); // or a browser won't show it as a picture
    expect(svg).toContain(`fill="${TILE}"`);
    expect(count(svg, BLADE)).toBe(4);
    expect(decodeURIComponent(iconUrl())).toBe(`data:image/svg+xml,${svg}`);
  });
  it('stands in for the o of the name', () => {
    expect(wordmarkHtml()).toMatch(/^D<svg.*aria-hidden="true".*<\/svg>lanan$/);
  });
  it('is the same drawing in the phone app', () => {
    const mark = readFileSync('android/app/src/main/res/drawable/ic_launcher_foreground.xml', 'utf8');
    expect(count(mark, `"${BLADE}"`)).toBe(4);
    expect(count(mark, `"${FOLD}"`)).toBe(4);
    for (const b of BLADES) for (const c of [b.color, b.fold]) expect(mark).toContain(`"${c}"`);
    expect(readFileSync('android/app/src/main/res/values/colors.xml', 'utf8')).toContain(TILE);
    expect(readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')).toContain('android:icon="@mipmap/ic_launcher"');
  });
});
