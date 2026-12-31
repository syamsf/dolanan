import { mk, type Clip } from '../../../core/render/person/athlete.ts';

/** The movements at the net; how long each takes is in ../rules.ts. */

const E = { focus: 0.7, open: 0.2, smile: 0 };
export const READY = mk({ hy: -0.12, hbend: 0.24, cbend: 0.2, nbend: -0.1, focus: 0.3, smile: 0.3, rex: 1, rey: -0.4, lex: -1, ley: -0.4 }, [0.25, 0.96, -0.4], [-0.25, 0.96, -0.4]);
const DIG: Clip = { stance: { R: [0.27, 0.16], L: [-0.25, -0.18] }, wait: -0.09, keys: [
  [-0.5, READY], [-0.3, mk({ hy: -0.22, hbend: 0.4, cbend: 0.26, nbend: -0.35, ...E, rex: 0.8, lex: -0.8 }, [0.2, 0.84, -0.46], [-0.2, 0.84, -0.46])],
  [-0.12, mk({ hy: -0.36, hz: 0.06, hbend: 0.56, cbend: 0.26, nbend: -0.55, ...E, rex: 0.3, rey: -1, lex: -0.3, ley: -1, rg: 0.8, lg: 0.8, shrug: 0.03 }, [0.04, 0.66, -0.52], [-0.04, 0.66, -0.52])],
  [0, mk({ hy: -0.25, hz: -0.02, hbend: 0.42, cbend: 0.2, nbend: -0.5, ...E, rex: 0.3, rey: -1, lex: -0.3, ley: -1, rg: 0.8, lg: 0.8, shrug: 0.05 }, [0.04, 0.88, -0.58], [-0.04, 0.88, -0.58])],
  [0.14, mk({ hy: -0.05, hz: -0.08, hbend: 0.16, cbend: 0.04, nbend: -0.5, rex: 0.3, rey: -1, lex: -0.3, ley: -1, rg: 0.8, lg: 0.8, shrug: 0.05, open: 0.3, Rh: 0.3 }, [0.04, 1.2, -0.58], [-0.04, 1.2, -0.58])], [0.3, mk({ hy: -0.06, hbend: 0.14, cbend: 0.08, nbend: -0.4 }, [0.12, 1.16, -0.5], [-0.12, 1.16, -0.5])], [0.55, READY]] };
const SET: Clip = { stance: { R: [0.16, -0.08], L: [-0.15, 0.12] }, wait: -0.09, hand: 'both', apart: 0.12, keys: [
  [-0.5, READY], [-0.28, mk({ hy: -0.14, hbend: 0.12, cbend: -0.04, nbend: -0.45, ...E, rex: 1, rey: -0.5, rez: -0.2, lex: -1, ley: -0.5, lez: -0.2, rg: 0.1, lg: 0.1 }, [0.15, 1.6, -0.26], [-0.15, 1.6, -0.26])],
  [-0.1, mk({ hy: -0.22, hbend: 0.16, cbend: -0.1, nbend: -0.6, ...E, rex: 1, rey: -0.4, rez: -0.3, lex: -1, ley: -0.4, lez: -0.3, rg: 0.1, lg: 0.1 }, [0.13, 1.66, -0.16], [-0.13, 1.66, -0.16])],
  [0, mk({ hy: -0.08, cbend: -0.1, nbend: -0.6, rex: 1, rey: -0.4, rez: -0.3, lex: -1, ley: -0.4, lez: -0.3, rg: 0.05, lg: 0.05, Rh: 0.2, Lh: 0.2 }, [0.12, 1.86, -0.2], [-0.12, 1.86, -0.2])],
  [0.12, mk({ hy: 0.05, cbend: -0.08, nbend: -0.55, rex: 1, rey: -0.2, lex: -1, ley: -0.2, rg: 0, lg: 0, Rh: 0.6, Lh: 0.6, open: 0.3, shrug: 0.04 }, [0.13, 2.04, -0.28], [-0.13, 2.04, -0.28])], [0.28, mk({ hy: 0, nbend: -0.45, rg: 0.1, lg: 0.1 }, [0.2, 1.8, -0.3], [-0.2, 1.8, -0.3])], [0.52, READY]] };
/** From the last step of the run-up: both arms back, up, drawn like a bow, and through. */
const SPIKE: Clip = { stance: { R: [0.17, 0.08], L: [-0.15, -0.1], yaw: -0.3 }, wait: -0.11, hand: 'R', keys: [
  [-0.74, mk({ hy: -0.1, hbend: 0.3, cbend: 0.24, ...E }, [0.3, 0.9, 0.2], [-0.3, 0.9, 0.2])], [-0.56, mk({ hy: -0.34, hbend: 0.5, cbend: 0.36, nbend: -0.5, ...E, rex: 0.6, rey: 0, rez: 1, lex: -0.6, ley: 0, lez: 1 }, [0.32, 0.86, 0.42], [-0.32, 0.86, 0.42])],
  [-0.4, mk({ hy: 0.02, hbend: 0.02, cbend: -0.08, nbend: -0.4, hyaw: -0.2, cyaw: -0.3, ...E, Rh: 0.7, Lh: 0.7, rex: 1, rey: 0, lex: -0.8, ley: -0.3 }, [0.34, 1.5, -0.12], [-0.12, 1.86, -0.36])],
  [-0.24, mk({ hy: 0.02, hbend: -0.16, cbend: -0.24, nbend: -0.3, hyaw: -0.4, cyaw: -0.72, ctilt: -0.1, ...E, Rz: 0.3, Ry: 0.26, Rh: 0.9, Lz: 0.22, Ly: 0.16, Lh: 0.9, rex: 1, rey: 0.4, rez: 0.5, lex: -0.8, ley: -0.2, rg: 0.1 }, [0.42, 1.74, 0.2], [-0.14, 1.96, -0.36])],
  [-0.1, mk({ hy: 0.02, hbend: -0.2, cbend: -0.28, nbend: -0.2, hyaw: -0.36, cyaw: -0.7, ctilt: -0.06, ...E, Rz: 0.36, Ry: 0.32, Rh: 0.9, Lz: 0.28, Ly: 0.2, Lh: 0.9, rex: 1, rey: 0.5, rez: 0.6, lex: -0.8, ley: -0.2, rg: 0.1 }, [0.42, 1.72, 0.26], [-0.16, 1.9, -0.36])],
  [0, mk({ hy: 0.02, hbend: 0.06, cbend: 0.06, nbend: -0.1, hyaw: 0.06, cyaw: 0.1, ctilt: 0.14, focus: 0.9, open: 0.7, Rz: 0.14, Ry: 0.12, Rh: 0.7, Lz: 0.04, Ly: 0.06, Lh: 0.6, rex: 1, rey: 0.1, rez: 0.3, lex: -0.8, ley: -0.8, rg: 0.05 }, [0.16, 2.02, -0.28], [-0.26, 1.36, -0.26])],
  [0.09, mk({ hy: 0, hbend: 0.26, cbend: 0.4, hyaw: 0.24, cyaw: 0.5, ctilt: 0.1, focus: 0.8, open: 0.7, Rz: 0, Ry: 0.1, Lz: -0.06, rex: 1, rey: 0.2, lex: -1, ley: -0.4, lez: 0.6, rg: 0.1 }, [0.02, 1.36, -0.6], [-0.32, 1.1, 0.02])],
  [0.22, mk({ hy: -0.04, hbend: 0.3, cbend: 0.42, hyaw: 0.3, cyaw: 0.66, open: 0.4, rex: 0.8, rey: 0, lex: -1, ley: -0.2, lez: 0.8 }, [-0.18, 0.96, -0.42], [-0.34, 1.06, 0.12])], [0.42, mk({ hy: -0.24, hbend: 0.34, cbend: 0.26 }, [0.18, 0.92, -0.32], [-0.3, 0.98, -0.12])], [0.68, READY]] };
const BLOCK: Clip = { wait: 0.02, keys: [
  [-0.56, READY], [-0.42, mk({ hy: -0.3, hbend: 0.24, cbend: 0.1, nbend: -0.35, ...E }, [0.24, 1.3, -0.3], [-0.24, 1.3, -0.3])], [-0.26, mk({ hy: 0, cbend: -0.02, nbend: -0.3, ...E, Rh: 0.7, Lh: 0.7, rg: 0, lg: 0 }, [0.2, 1.86, -0.24], [-0.2, 1.86, -0.24])],
  [0, mk({ hy: 0.02, hbend: 0.04, cbend: 0.06, nbend: -0.24, focus: 0.9, open: 0.4, Rh: 0.8, Lh: 0.8, Rz: 0.1, Lz: 0.12, shrug: 0.06, rg: 0, lg: 0, rex: 1, rey: -0.2, lex: -1, ley: -0.2 }, [0.17, 2.04, -0.34], [-0.17, 2.04, -0.34])], [0.24, mk({ hy: 0, cbend: 0.1, Rh: 0.5, Lh: 0.5 }, [0.18, 1.9, -0.3], [-0.18, 1.9, -0.3])], [0.42, mk({ hy: -0.22, hbend: 0.3, cbend: 0.2 }, [0.26, 1.3, -0.34], [-0.26, 1.3, -0.34])], [0.64, READY]] };
/** 0 is when the ball leaves the hands. */
const TOSS: Clip = { stance: { R: [0.14, 0.18], L: [-0.13, -0.16], yaw: -0.2 }, keys: [[-0.32, mk({ hy: -0.04, cbend: 0.08, nbend: 0.1 }, [0.14, 1.08, -0.38], [-0.14, 1.08, -0.38])], [-0.16, mk({ hy: -0.2, hbend: 0.24, cbend: 0.24, nbend: -0.1, focus: 0.5 }, [0.14, 0.86, -0.42], [-0.14, 0.86, -0.42])], [0, mk({ hy: 0, cbend: -0.08, nbend: -0.4, focus: 0.5, Rh: 0.2, rg: 0, lg: 0 }, [0.13, 1.66, -0.46], [-0.14, 1.7, -0.46])], [0.14, mk({ hy: 0, cbend: -0.12, nbend: -0.5, focus: 0.5, rg: 0, lg: 0 }, [0.24, 1.78, -0.32], [-0.18, 1.92, -0.4])], [0.3, mk({ hy: -0.08, hbend: 0.12, nbend: -0.5 }, [0.34, 1.2, 0.1], [-0.2, 1.7, -0.36])]] };
export const STROKES: Readonly<Record<string, Clip>> = { dig: DIG, set: SET, spike: SPIKE, block: BLOCK, toss: TOSS };
