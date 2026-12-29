/** Whether what draws, by the name it gives itself, is the processor and not a graphics card. What is not known is taken for a card: a browser may keep the name to itself. */
export const withoutCard = (name: unknown): boolean => typeof name === 'string' && /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);

/** The name of what draws. */
export function drawer(gl: WebGLRenderingContext | WebGL2RenderingContext): unknown {
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  return gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
}

/** The browsers whose setting for the graphics card can be told step by step. */
export type Browser = 'chrome' | 'edge' | 'firefox' | 'other';

export function browserOf(agent: string): Browser {
  if (/SMART-TV|SamsungBrowser/i.test(agent)) return 'other';
  return /\bEdg\//.test(agent) ? 'edge' : /\bFirefox\//.test(agent) ? 'firefox' : /Chrome\//.test(agent) ? 'chrome' : 'other';
}
