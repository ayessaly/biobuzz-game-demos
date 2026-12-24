import * as THREE from 'three';
import type { Alliance, PlaquePlace } from '../data';
import { digitBoxes, PLAQUE } from './plaqueLayout';

export const ALLIANCE_COLOUR: Record<Alliance, string> = { red: '#c8102e', blue: '#0b3fc4' };
const PX_PER_MM = 6;

function plaqueTexture(number: string, alliance: Alliance, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = PLAQUE.width * PX_PER_MM;
  canvas.height = PLAQUE.height * PX_PER_MM;
  const c = canvas.getContext('2d')!;
  c.fillStyle = ALLIANCE_COLOUR[alliance];
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#ffffff';
  c.font = 'bold 400px Arial, "Helvetica Neue", "Liberation Sans", sans-serif';
  c.direction = 'ltr';
  const boxes = digitBoxes(number.length);
  [...number].forEach((d, i) => {
    // Stretch the ink of each digit to its box, so that size and margins do not depend on the font.
    const b = boxes[i]!, t = c.measureText(d);
    const inkW = t.actualBoundingBoxLeft + t.actualBoundingBoxRight, inkH = t.actualBoundingBoxAscent + t.actualBoundingBoxDescent;
    const sy = (b.h * PX_PER_MM) / inkH;
    const sx = d === '1' ? Math.min(sy, (b.w * PX_PER_MM) / inkW) * 0.8 : (b.w * PX_PER_MM) / inkW; // a 1 stays narrow
    c.save();
    c.translate(b.x * PX_PER_MM + (b.w * PX_PER_MM - inkW * sx) / 2, b.y * PX_PER_MM);
    c.scale(sx, sy);
    c.fillText(d, t.actualBoundingBoxLeft, t.actualBoundingBoxAscent);
    c.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/** The two plaques of one robot, in robot space. */
export function createPlaques(number: string, alliance: Alliance, places: readonly PlaquePlace[], anisotropy: number): THREE.Mesh[] {
  const face = new THREE.MeshBasicMaterial({ map: plaqueTexture(number, alliance, anisotropy), toneMapped: false, fog: false });
  const edge = new THREE.MeshStandardMaterial({ color: ALLIANCE_COLOUR[alliance], roughness: 0.8 });
  const t = PLAQUE.thickness / 1000;
  const geo = new THREE.BoxGeometry(PLAQUE.width / 1000, PLAQUE.height / 1000, t);
  return places.map((p) => {
    const mesh = new THREE.Mesh(geo, [edge, edge, edge, edge, face, edge]); // +Z is the printed side
    const n = new THREE.Vector3(...p.normal), up = new THREE.Vector3(...p.up);
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, n), up, n));
    mesh.position.fromArray(p.centre).addScaledVector(n, t / 2);
    mesh.name = `plaque_${p.name}`;
    return mesh;
  });
}
