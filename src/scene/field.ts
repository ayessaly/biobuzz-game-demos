import * as THREE from 'three';
import type { Alliance, FieldData } from '../data';
import { loadModel, mergeRigid } from './loader';

export interface FieldView {
  root: THREE.Group;
  /** rotation.x in radians: negative raises the audience cell, positive the far cell. */
  setHiveAngle(which: Alliance, angle: number): void;
  /** Make a hive shine in its own colour: 0 = off, 1 = full. */
  glow(which: Alliance, amount: number): void;
  /** True when a hive stands between the two points. */
  hiveBetween(from: THREE.Vector3, to: THREE.Vector3): boolean;
}

const GLOW = { red: 0xff2030, blue: 0x2060ff };
const FLOWER_SHADOW = /Pipe|Layer_C/;

export async function createField(f: FieldData): Promise<FieldView> {
  const [base, red, blue] = await Promise.all([
    loadModel('field.glb'), loadModel(f.hives.red.file), loadModel(f.hives.blue.file),
  ]);
  const root = new THREE.Group();
  root.add(mergeRigid(base, (n) => !/^tile|^tape/.test(n) && (!/Flower/.test(n) || FLOWER_SHADOW.test(n))));
  const hive = (which: Alliance, model: THREE.Group) => {
    const g = mergeRigid(model, (n) => /Rib|Tube/.test(n));
    g.position.fromArray(f.hives[which].pivot);
    g.rotation.x = THREE.MathUtils.degToRad(f.hives[which].cad_rotation_x_deg);
    root.add(g);
    return g;
  };
  const hives = { red: hive('red', red), blue: hive('blue', blue) };
  const boxes = [hives.red, hives.blue].map((g) => ({ g, box: new THREE.Box3().setFromObject(g.clone().rotateX(-g.rotation.x)).translate(g.position.clone().negate()) }));
  const shine = (g: THREE.Group) => {
    const out: THREE.MeshStandardMaterial[] = [];
    g.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) out.push(o.material); });
    return out;
  };
  const materials = { red: shine(hives.red), blue: shine(hives.blue) };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), hit = new THREE.Vector3(), ray = new THREE.Ray();
  return {
    root,
    setHiveAngle: (which, angle) => { hives[which].rotation.x = angle; },
    glow: (which, amount) => { for (const m of materials[which]) { m.emissive.setHex(GLOW[which]); m.emissiveIntensity = amount * 0.55; } },
    hiveBetween: (from, to) => boxes.some(({ g, box }) => {
      g.worldToLocal(a.copy(from)); g.worldToLocal(b.copy(to));
      ray.set(a, b.clone().sub(a).normalize());
      return ray.intersectBox(box, hit) !== null && hit.distanceTo(a) < b.distanceTo(a);
    }),
  };
}
