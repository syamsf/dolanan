import { Color, DataTexture, MeshStandardMaterial, Vector2, type Texture } from 'three';
import { FONT, canvasTexture } from '../kit.ts';
import { shouldersOf } from './bones.ts';
import { KITS, type Kit, type Who } from './cast.ts';

/** What the face does. `eye`: how open, and how much a shut eye smiles. `lid`: focus (above 0) or worry (below), and the lower lid pushed up. `brow`: up, and drawn together. `look`: right and up. `mouth`: smile, and how open. */
export interface Face { uEye: { value: Vector2 }; uLid: { value: Vector2 }; uBrow: { value: Vector2 }; uLook: { value: Vector2 }; uMouth: { value: Vector2 } }

const VERTEX_HEAD = /* glsl */ `
attribute float part; attribute float shut;
varying vec3 vRest; varying vec3 vRestN; varying float vPart; varying float vShut;
`;
const VERTEX = /* glsl */ `
#include <begin_vertex>
vRest = position; vRestN = normal; vPart = part; vShut = shut;
`;

/** Everything is painted by where a point is on the body as it was modelled (vRest), so it needs no pictures and stays sharp from close by. */
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vRest; varying vec3 vRestN; varying float vPart; varying float vShut;
uniform vec3 cSkin, cHair, cTeam, cEye;
uniform int uKit; // 0 the bow, 1 the lane, 2 the sword, 3 the courts, 4 the ring
uniform float uShoulder, uLash, uPeak;
uniform sampler2D uNumber;
uniform vec2 uEye, uLid, uBrow, uLook, uMouth;
const vec3 cDark = vec3(0.0168, 0.0232, 0.0467);
const vec3 cWhite = vec3(0.9216, 0.8963, 0.8388);
float px = 0.001;

/** 1 where d is below 0, with an edge one pixel soft. */
float ink(float d) { float w = fwidth(d) * 0.8 + 1e-6; return 1.0 - smoothstep(-w, w, d); }
/** The same on the face, where the pixel's size is known: d itself may bend too much there. */
float spot(float d) { return 1.0 - smoothstep(-px, px, d); }
float band(float x, float at, float wide) { return ink(abs(x - at) - wide); }
float oval(vec2 p, vec2 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.0) / max(b, 1e-3); }
float glow(vec2 p, vec2 r) { p /= r; return exp(-dot(p, p)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

/** How far from the middle of the eye its corners are. */
const float CORNER = 0.0285;
float along01(float x) { return 1.0 - min(1.0, (x * x) / (CORNER * CORNER)); }
/** The line of a shut eye. */
float shutLine(float k) { return mix(-0.012 * k - 0.003, 0.019 * k - 0.008, uEye.y); }
float lidTop(float x) {
  float k = along01(x), side = uLid.x > 0.0 ? mix(0.06, 0.019 + x * 0.3, uLid.x) : mix(0.06, 0.021 - x * 0.42, -uLid.x);
  return min(mix(shutLine(k), 0.036 * sqrt(k), uEye.x), side);
}

vec3 paintEye(vec3 col, vec2 e, float s) {
  float k = along01(e.x), top = lidTop(e.x), slope = (lidTop(e.x + 0.001) - lidTop(e.x - 0.001)) / 0.002, steep = sqrt(1.0 + min(slope * slope, 3.0));
  float low = mix(shutLine(k), -0.034 * sqrt(k) + uLid.y * 0.013 * k, uEye.x);
  // the lashes: a line along the upper lid, and a wing at the outer corner
  float thick = mix(0.0036, 0.0056, smoothstep(-0.03, 0.02, e.x)) * mix(1.0, 1.15, uLash);
  float lash = max(oval(e - vec2(0.0006, 0.0012), vec2(0.0325, 0.0405)), (e.y - top) / steep - thick);
  lash = max(lash, (mix(top - 0.001, min(top - 0.001, 0.004), uEye.x) - e.y) / mix(steep, 1.0, uEye.x));
  lash = max(lash, abs(e.x) - 0.0297); // it ends at the corners
  vec2 w = e - vec2(0.029, lidTop(0.024) * 0.75 + 0.002);
  float wing = max(abs(w.y - w.x * 0.7) - 0.0036 * (1.0 - w.x / 0.012), max(-w.x - 0.004, w.x - 0.012));
  col = mix(col, vec3(0.055, 0.035, 0.045), max(spot(lash), uLash * spot(wing)));
  // the eye between the lids
  float open = spot(max(oval(e, vec2(CORNER, 0.036)), max((e.y - top) / steep, (low - e.y) / steep))) * smoothstep(0.02, 0.1, uEye.x);
  vec2 g = e - vec2(uLook.x * s * 0.0085, uLook.y * 0.008) + vec2(0.0018, 0.001);
  float r = length(g * vec2(1.0, 0.92));
  vec3 eye = vec3(0.93, 0.945, 0.96) * (1.0 - 0.3 * smoothstep(0.013, 0.0, top - e.y));
  vec3 iris = mix(cEye * 1.7 + 0.03, cEye * 0.45, smoothstep(-0.014, 0.014, g.y));
  eye = mix(eye, mix(iris, cEye * 0.22, smoothstep(0.0185, 0.0242, r)), spot(r - 0.0238));
  eye = mix(eye, vec3(0.02, 0.018, 0.03), spot(r - 0.0132));
  vec2 h = vec2(g.x * s, g.y); // the light in it is on the same side in both
  eye = mix(eye, vec3(1.35), spot(length(h - vec2(-0.007, 0.0095)) - 0.0064));
  eye = mix(eye, vec3(1.0), 0.75 * spot(length(h - vec2(0.0078, -0.009)) - 0.003));
  return mix(col, eye, open);
}

vec3 paintMouth(vec3 col, vec2 m) {
  float smile = uMouth.x, open = uMouth.y;
  float wide = mix(0.026, 0.043, smoothstep(-0.2, 1.0, smile)) * mix(1.0, 0.86, open * (1.0 - smile)), t = clamp(m.x / wide, -1.0, 1.0), arc = 1.0 - t * t;
  float up = -smile * 0.021 * arc + smile * 0.0095 + open * 0.009 * arc, down = up - open * 0.041 * arc * (1.4 - 0.4 * arc);
  float steep = sqrt(1.0 + pow(smile * 0.042 * t / wide, 2.0)), over = abs(m.x) - wide;
  vec3 inside = mix(vec3(0.24, 0.03, 0.045), vec3(0.78, 0.22, 0.22), spot(oval(m - vec2(0.0, down), vec2(0.024, 0.014)))); // and the tongue
  inside = mix(inside, vec3(0.96), spot(up - 0.0095 * smoothstep(0.2, 0.7, open) - m.y)); // the teeth
  col = mix(col, inside, spot(max(max(m.y - up, down - m.y) / steep, over)) * smoothstep(0.02, 0.1, open));
  float edge = max(min(abs(m.y - up), abs(m.y - down)) / steep - mix(0.0027, 0.0016, abs(t)), over);
  return mix(col, cSkin * vec3(0.33, 0.15, 0.14), 0.92 * spot(edge));
}

/** q: from the middle of the skull. */
vec3 paintFace(vec3 col, vec2 q) {
  px = length(fwidth(q)) * 0.62 + 1e-6;
  float s = q.x < 0.0 ? -1.0 : 1.0;
  vec2 e = vec2(abs(q.x) - 0.0665, q.y + 0.004) / 1.1;
  col = mix(col, col * vec3(1.05, 0.74, 0.7), 0.42 * glow(e - vec2(0.022, -0.054), vec2(0.027, 0.017))); // cheeks
  col *= 1.0 - 0.1 * glow(e - vec2(0.0, 0.026), vec2(0.034, 0.018)); // the lid's shade
  col = paintEye(col, e, s);
  vec2 b = vec2(e.x, q.y - 0.0625 - uBrow.x * 0.014);
  b.y += 10.0 * (e.x + 0.004) * (e.x + 0.004) - e.x * (0.05 + uBrow.y * 0.42);
  float brow = mix(0.0064, 0.0022, smoothstep(-0.02, 0.034, e.x)) * mix(1.15, 0.85, uLash);
  col = mix(col, cHair * 0.5, 0.94 * spot(length(vec2(max(abs(b.x) - 0.027, 0.0), b.y)) - brow));
  return paintMouth(col, q + vec2(0.0, 0.101));
}

/** arm: how far down the arm. */
vec3 paintShirt(vec3 P, float ax, float arm) {
  vec3 col = cTeam;
  float sleeve = step(0.2, ax) * step(-0.074, dot(vec2(ax - uShoulder, P.y - 1.375), vec2(0.7986, 0.6018))); // not the side of the trunk below it
  if (uKit == 0) { // white sleeves up to the neck
    float seam = (ax - 0.082) * 0.915 - (1.44 - P.y) * 0.4;
    col = mix(cTeam, cWhite, ink(-seam));
    col = mix(col, cDark, ink(abs(seam) - 0.0028));
    col = mix(col, cTeam, band(arm, 0.159, 0.0085) * sleeve);
    col = mix(col, cTeam * 0.72, ink(abs(P.z - 0.004) - 0.036 + (P.y - 0.87) * 0.05) * step(seam, 0.0));
    if (P.z < 0.0) { // a small pinwheel on the chest
      vec2 o = P.xy - vec2(-0.062, 1.285);
      float a = (atan(o.y, o.x) / 6.2832 + length(o) * 6.0) * 4.0;
      col = mix(col, cWhite, ink(length(o) - 0.024));
      col = mix(col, mod(floor(a), 2.0) < 1.0 ? cDark : cTeam, ink(length(o) - 0.0195) * step(0.12, fract(a)));
    }
  } else if (uKit == 1) { // white sides, buttons
    float side = ax - 0.09;
    col = mix(cTeam, cWhite, ink(-side));
    col = mix(col, cDark, ink(abs(side) - 0.003));
    if (arm > 0.0) {
      col = mix(col, cTeam, ink(0.15 + (1.36 - P.y) * 0.25 - ax));
      col = mix(col, cWhite, band(arm, 0.163, 0.008) * step(0.205, ax));
    }
    if (P.z < 0.0) {
      col = mix(col, cTeam * 0.62, band(P.x, 0.012, 0.0012));
      if (P.y > 0.92 && P.y < 1.38) col = mix(col, cWhite, ink(length(vec2(P.x, mod(P.y - 0.93, 0.095) - 0.0475)) - 0.0075));
    }
  } else if (uKit == 3) { // dark sides, white lines over the shoulders and round the sleeves
    float side = abs(P.z - 0.006) - 0.03 - (P.y - 0.87) * 0.03, seam = (ax - 0.088) * 0.93 - (1.44 - P.y) * 0.36;
    col = mix(col, cDark, ink(side) * step(arm, 0.02) * step(P.y, 1.27) * (1.0 - sleeve));
    col = mix(col, cWhite, ink(abs(side) - 0.0035) * step(arm, 0.02) * step(P.y, 1.27) * (1.0 - sleeve));
    col = mix(col, cWhite, ink(abs(seam) - 0.0042) * step(1.2, P.y));
    col = mix(col, cWhite, band(arm, 0.147, 0.0075) * sleeve);
  } else if (uKit == 4) { // a dark vest, edged at the neck and the arms
    col = cDark * 1.5;
    col = mix(col, cTeam, ink(0.012 - arm) * step(1.3, P.y));
    col = mix(col, cTeam, ink(abs(abs(P.z - 0.004) - 0.03) - 0.004) * step(P.y, 1.25) * step(0.1, ax));
  } else { // most of it is under the vest
    col = mix(cWhite, cTeam, band(arm, 0.159, 0.0085) * sleeve);
  }
  return col * (1.0 - 0.35 * band(arm, uKit == 1 ? 0.1795 : 0.149, 0.0009) * sleeve); // the hem's seam
}
vec3 paintNumber(vec3 col, vec2 at, float size) {
  float n = texture2D(uNumber, at / size + 0.5).r;
  return abs(at.x) < size * 0.5 && abs(at.y) < size * 0.5 ? mix(col, cWhite, n) : col;
}
vec3 paintShoe(vec3 P, float ax) {
  float x = ax - 0.092, rise = 0.012 * smoothstep(-0.12, -0.18, P.z);
  vec3 col = mix(cWhite, cTeam, ink(abs(P.z + 0.045 + (P.y - 0.055) * 0.9) - 0.0105) * smoothstep(0.025, 0.03, abs(x)));
  col = mix(col, cTeam, ink(0.052 - P.z - P.y * 0.15));
  col = mix(col, cDark, ink(oval(vec2(x, P.z + 0.03), vec2(0.03, 0.055))) * step(0.1, P.y) * 0.9);
  col = mix(col, uKit == 1 ? cDark : cWhite * 0.9, ink(P.y - 0.0325 - rise)); // the sole
  col = mix(col, cTeam, ink(P.y - 0.0105 - rise));
  return col * (1.0 - 0.3 * band(P.y, 0.0335 + rise, 0.0012));
}
`;

const COLOR = /* glsl */ `
int id = int(vPart + 0.5);
vec3 P = vRest, paint = cTeam;
float ax = abs(P.x), rough = 0.6, isSkin = 0.0, isCloth = 0.0, isHair = 0.0;
float arm = dot(vec2(ax - uShoulder, P.y - 1.375), vec2(0.6018, -0.7986));
if (id <= 1) {
  isSkin = 1.0; rough = 0.5; paint = cSkin;
  if (id == 0) paint = mix(paint, paint * vec3(1.03, 0.82, 0.78), 0.4 * smoothstep(0.55, 0.62, arm) * step(0.8, P.y)); // warmer fingers
  else {
    vec2 q = P.xy - vec2(0.0, 1.67);
    paint = mix(paint, paint * vec3(1.05, 0.78, 0.74), 0.4 * glow(q + vec2(0.0, 0.046), vec2(0.017)) * step(P.z, -0.15)); // nose
    paint = mix(paint, paint * vec3(1.02, 0.8, 0.76), 0.5 * smoothstep(0.165, 0.18, ax)); // ears
    if (P.z < -0.06) paint = paintFace(paint, q);
  }
} else if (id == 2) {
  if (uKit == 1 && P.y > 1.447) discard; // under the collar, and it would come through it
  isCloth = 1.0; rough = 0.82; paint = paintShirt(P, ax, arm);
  if (uKit != 2 && P.z > 0.03 && P.y > 1.0) paint = paintNumber(paint, P.xy - vec2(0.0, 1.215), 0.2);
} else if (id == 3) { // shorts with a stripe; plain trousers
  if (P.y > (uKit == 4 ? 0.95 : 0.93)) discard; // always under the shirt, and it would come through it in a deep bend
  isCloth = 1.0; rough = 0.85; paint = cDark;
  if (uKit == 1) paint *= 1.0 + 0.1 * noise(P.xy * 300.0);
  else if (uKit == 4) { // satin
    rough = 0.36;
    paint = mix(cTeam * 0.95, cWhite, band(P.z, 0.004, 0.02) * smoothstep(0.12, 0.14, ax));
    paint = mix(paint, cWhite, ink(P.y - 0.586));
  }
  else {
    paint = mix(paint, cWhite, band(P.z, 0.004, 0.0125) * smoothstep(0.12, 0.14, ax));
    paint = mix(paint, cTeam, ink(P.y - 0.583));
  }
} else if (id == 4) { // socks
  isCloth = 1.0; rough = 0.9;
  float top = uKit == 2 ? 0.3 : 0.205;
  paint = mix(cWhite, cTeam, band(P.y, top - 0.034, 0.006));
  paint *= 1.0 - 0.1 * step(0.5, fract(atan(P.z, ax - 0.092) * 7.0)) * smoothstep(top - 0.024, top - 0.02, P.y);
  if (uKit == 4) { // the shaft of a boot, laced in front
    isCloth = 0.0; rough = 0.42; paint = mix(cWhite, cTeam, ink(0.238 - P.y));
    float front = step(P.z, 0.0), lx = ax - 0.092;
    paint = mix(paint, cDark * 1.6, front * ink(abs(lx) - 0.016) * step(P.y, 0.245));
    paint = mix(paint, cWhite, front * ink(abs(lx) - 0.018) * ink(abs(mod(P.y + abs(lx) * 0.35, 0.022) - 0.011) - 0.0034) * step(P.y, 0.24));
  }
} else if (id == 5) {
  rough = 0.45; paint = paintShoe(P, ax);
} else if (id == 6) {
  isHair = 1.0; rough = 0.55;
  float round = atan(P.x, -P.z), strands = noise(vec2(round * 26.0 + P.y * 9.0, P.y * 5.0)) * 0.6 + noise(vec2(round * 70.0 + P.y * 14.0, P.y * 7.0)) * 0.4;
  paint = cHair * (0.9 + 0.2 * strands);
  paint = mix(paint * 0.75, paint * 1.12, smoothstep(1.55, 1.86, P.y));
} else if (id == 7) { // collar, and the band round a tail of hair
  isCloth = 1.0; rough = 0.8; paint = P.z > 0.15 || uKit == 2 ? cTeam : uKit == 0 ? cDark : cWhite;
} else if (id == 8) { // helmet
  rough = 0.38; paint = mix(cTeam, cWhite, ink(ax - 0.028));
  paint = mix(paint, cDark, band(ax, 0.0285, 0.0022));
  float ear = length(vec2(P.z - 0.012, P.y - 1.647));
  if (ax > 0.2) paint = mix(mix(paint, cWhite, ink(ear - 0.036)), cTeam, ink(ear - 0.026));
  if (dot(vRestN, P - vec3(0.0, 1.68, 0.0)) < 0.0) paint = cDark; // its inside
} else if (id == 9) { // vest, and pads on the knees
  isCloth = 1.0; rough = 0.62;
  if (P.y > 0.9) {
    paint = mix(paint, cWhite, band(P.y, 1.107, 0.036));
    if (P.z > 0.03) paint = paintNumber(paint, P.xy - vec2(0.0, 1.285), 0.17);
  }
} else if (id == 11) { // on the wrists and round the head
  isCloth = 1.0; rough = 0.9; paint = cWhite;
  float high = P.y - 1.753 + 0.2 * (P.z + 0.17);
  if (P.y < 1.5) paint = mix(paint, cTeam, band(arm, 0.456, 0.0075));
  else {
    paint = mix(paint, cTeam, band(high, 0.0, 0.0055));
    if (P.z < -0.16) paint = mix(paint, vRestN.y > 0.0 ? cTeam : cTeam * 0.6, uPeak * smoothstep(0.45, 0.6, abs(vRestN.y))); // the peak
  }
} else if (id == 12) { // a skirt
  if (P.y > 0.915) discard; // always under the shirt
  isCloth = 1.0; rough = 0.85;
  paint = mix(cDark, cTeam, band(P.y, 0.69, 0.0075));
  paint = mix(paint, cWhite, band(P.y, 0.7065, 0.003));
  paint *= 1.0 + 0.25 * smoothstep(0.9, 0.75, P.y) * sin(atan(P.x, -P.z) * 26.0 + 1.57);
} else if (id == 13) { // gloves
  rough = 0.3; paint = cTeam;
  paint = mix(paint, cWhite, ink(arm - 0.492));
  paint = mix(paint, cTeam * 0.7, band(arm, 0.455, 0.006));
  paint *= 1.0 - 0.45 * band(arm, 0.494, 0.0016);
  paint *= 1.0 - 0.3 * band(P.z, 0.012, 0.0013) * step(0.5, arm); // the seam round the fist
  paint *= 0.94 + 0.12 * noise(P.xy * 60.0);
} else if (id == 14) { // the belt
  isCloth = 1.0; rough = 0.5; paint = mix(cWhite, cTeam, band(P.y, 0.933, 0.007));
} else { // leather: the quiver on the right, the guard on the left arm
  rough = 0.5;
  if (P.x > 0.0) paint = mix(vec3(0.21, 0.105, 0.055), cTeam, band(P.y, 0.86, 0.02));
  else paint = mix(vec3(0.3, 0.15, 0.075), vec3(0.09, 0.05, 0.03), smoothstep(0.004, 0.0, min(min(abs(arm - 0.35), abs(arm - 0.4)), abs(arm - 0.445)) - 0.0075));
}
float close = clamp(1.0 - fwidth(P.y) * 260.0, 0.0, 1.0); // threads can be seen only from close by
if (isCloth > 0.5) paint *= 1.0 - 0.09 * close * (sin((P.x + P.z) * 1900.0) * sin(P.y * 1900.0) * 0.5 + 0.5);
diffuseColor.rgb = paint;
`;

/** The light from all round is that of the scene, but with less of the floor's colour in it, which would make faces green on grass, and with a little that comes from where the camera is. Corners get less of all light. */
const SHUT = /* glsl */ `
#if NUM_HEMI_LIGHTS > 0
{
  vec3 sky = hemisphereLights[0].skyColor, floor_ = hemisphereLights[0].groundColor;
  float high = 0.5 * dot(normal, hemisphereLights[0].direction) + 0.5, bright = dot(floor_, vec3(0.2126, 0.7152, 0.0722));
  vec3 warm = mix(floor_, bright * vec3(1.16, 1.0, 0.86), 0.85);
  vec3 all = mix(warm, sky, high) + 0.3 * sky * vec3(1.04, 1.0, 0.94) * saturate(dot(normal, normalize(vViewPosition)));
  #ifdef ENVMAP_TYPE_PMREM
  vec3 round = getIBLIrradiance(normal);
  all += mix(round, dot(round, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.12, 1.0, 0.88), 0.7 * (1.0 - high));
  #endif
  reflectedLight.indirectDiffuse = all * BRDF_Lambert(material.diffuseColor);
}
#endif
reflectedLight.indirectDiffuse *= mix(1.0, vShut, 0.95);
reflectedLight.indirectSpecular *= vShut;
reflectedLight.directDiffuse *= mix(1.0, vShut, 0.45);
`;

/** Light through the skin, bands of light on the hair, and a soft bright edge. All of it goes with the light of the scene, so nobody glows at night. */
const LIGHT = /* glsl */ `
{
  vec3 V = normalize(vViewPosition), N = normal;
  float around = 0.0;
  #if NUM_HEMI_LIGHTS > 0
  around = dot(hemisphereLights[0].skyColor, vec3(0.2126, 0.7152, 0.0722)) / 2.0;
  #endif
  #if NUM_DIR_LIGHTS > 0
  vec3 L = directionalLights[0].direction, sun = directionalLights[0].color / 2.7;
  float nl = dot(N, L);
  outgoingLight += isSkin * diffuseColor.rgb * vec3(0.2, 0.05, 0.03) * sun * smoothstep(-0.4, 0.1, nl) * (1.0 - smoothstep(0.05, 0.65, nl)) * vShut;
  if (isHair > 0.5) {
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float strand = (noise(vec2(atan(vRest.x, -vRest.z) * 34.0, vRest.y * 8.0)) - 0.5) * 0.14 - 0.12;
    float th = dot(normalize(up - N * dot(up, N) + N * strand), normalize(L + V));
    float thin = pow(sqrt(max(0.0, 1.0 - th * th)), 70.0), broad = pow(sqrt(max(0.0, 1.0 - pow(th + 0.12, 2.0))), 24.0);
    outgoingLight += ((diffuseColor.rgb * 1.6 + 0.05) * thin * 0.55 + diffuseColor.rgb * broad * 0.5) * sun * smoothstep(-0.2, 0.5, nl) * vShut;
  }
  #endif
  float rim = pow(1.0 - saturate(dot(N, V)), 3.0) * vShut * around;
  #ifdef ENVMAP_TYPE_PMREM
  { // a thin edge of the sky that is behind them
    vec3 back = transformDirectionByInverseViewMatrix(normalize(N * 0.6 - V), viewMatrix);
    vec3 behind = textureLod(envMap, envMapRotation * normalize(back + vec3(0.0, 0.35, 0.0)), roughnessToMip(0.55)).rgb * envMapIntensity;
    float thin = smoothstep(0.55, 1.0, 1.0 - saturate(dot(N, V)));
    outgoingLight += thin * vShut * behind * (0.3 * diffuseColor.rgb + 0.05);
  }
  #endif
  outgoingLight += rim * (isSkin * diffuseColor.rgb * vec3(0.4, 0.33, 0.3) + isCloth * (diffuseColor.rgb * 0.45 + 0.03) + isHair * (diffuseColor.rgb * 0.7 + 0.02));
}
#include <opaque_fragment>
`;

const numberMap = (n: number): Texture => canvasTexture(256, 256, (g) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff';
  g.font = `900 210px ${FONT}`;
  g.textAlign = 'center';
  g.fillText(String(n), 128, 202);
}) ?? new DataTexture(new Uint8Array(4), 1, 1);

/** What the skin, hair and clothes of one person are painted with, the face to move, and the colour of their team, which may be changed. */
export function personPaint(who: Who, kit: Kit, team: string): { material: MeshStandardMaterial; face: Face; dye: Color } {
  const v = (x = 0): { value: Vector2 } => ({ value: new Vector2(x, 0) });
  const face: Face = { uEye: v(1), uLid: v(), uBrow: v(), uLook: v(), uMouth: v(0.5) };
  const number = numberMap(who.number);
  const own = {
    ...face, cSkin: { value: new Color(who.skin) }, cHair: { value: new Color(who.hair) }, cTeam: { value: new Color(team) }, cEye: { value: new Color(who.eyes) },
    uKit: { value: KITS.indexOf(kit) }, uShoulder: { value: shouldersOf(who) }, uLash: { value: who.lash }, uPeak: { value: who.style === 'tail' ? 1 : 0 }, uNumber: { value: number },
  };
  const material = new MeshStandardMaterial();
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = (VERTEX_HEAD + s.vertexShader).replace('#include <begin_vertex>', VERTEX);
    s.fragmentShader = (FRAGMENT_HEAD + s.fragmentShader)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <aomap_fragment>', SHUT)
      .replace('#include <opaque_fragment>', LIGHT);
  };
  material.customProgramCacheKey = () => 'person';
  Object.assign(material, { number }); // so that it is thrown away with the material
  return { material, face, dye: own.cTeam.value };
}
