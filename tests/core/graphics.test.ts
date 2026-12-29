import { describe, expect, it } from 'vitest';
import { browserOf, withoutCard } from '../../src/core/graphics.ts';

describe('whether the graphics card draws', () => {
  it('knows the names of those that draw with the processor', () => {
    for (const n of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'llvmpipe (LLVM 19.1.0, 256 bits)', 'Mesa/X.org, softpipe', 'Apple Software Renderer', 'Google SwiftShader',
    ]) expect(withoutCard(n), n).toBe(true);
  });
  it('takes everything else for a card, also what it does not know', () => {
    for (const n of [
      'ANGLE (NVIDIA, Vulkan 1.4.329 (NVIDIA NVIDIA GeForce RTX 2050 (0x000025AD)), NVIDIA)', 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'Mali-G52', 'WebKit WebGL', '', null, undefined, 3,
    ]) expect(withoutCard(n), String(n)).toBe(false);
  });
});

describe('which browser it is', () => {
  const like = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
  it('tells apart those whose settings it knows', () => {
    expect(browserOf(like)).toBe('chrome');
    expect(browserOf(`${like} Edg/159.0.0.0`)).toBe('edge');
    expect(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:153.0) Gecko/20100101 Firefox/153.0')).toBe('firefox');
    expect(browserOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15')).toBe('other');
    expect(browserOf('Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/6.0 Chrome/94.0.4606.31 TV Safari/537.36')).toBe('other');
  });
});
