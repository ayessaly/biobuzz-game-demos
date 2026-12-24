import * as THREE from 'three';
import type { BallKind, FieldData, Vec3 } from '../data';

export interface BallsView {
  root: THREE.Group;
  /** Centres in the order pollen, nectar_red, nectar_blue. */
  setPositions(p: readonly Vec3[]): void;
}

const KINDS: BallKind[] = ['pollen', 'nectar_red', 'nectar_blue'];

export function createBalls(f: FieldData): BallsView {
  const root = new THREE.Group(), m = new THREE.Matrix4();
  const meshes = KINDS.map((kind) => {
    const r = kind === 'pollen' ? f.balls.pollen.radius : f.balls.nectar.radius;
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(r, 16, 10),
      new THREE.MeshStandardMaterial({ color: f.balls[kind].color_srgb_hex, roughness: 0.7 }),
      f.staged[kind].length,
    );
    mesh.name = kind;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  });
  return {
    root,
    setPositions(p) {
      let i = 0;
      for (const mesh of meshes) {
        for (let k = 0; k < mesh.count; k++, i++) {
          const q = p[i]!;
          mesh.setMatrixAt(k, m.makeTranslation(q[0], q[1], q[2]));
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
