/** 3D view of the invented robot: plain shapes, so that nobody takes it for a product. */
import * as THREE from 'three';
import g from '../config/generic.json';
import type { Team } from '../config/teams';
import type { PlaquePlace } from '../data';
import type { GenericState } from '../state';
import { mergeRigid } from '../scene/loader';
import { createPlaques } from './plaque';

const { width: W, length: L, height: H } = g.size, R = g.drive.wheelRadius, T = g.tray.length;
/** Inside width of the tray: a NECTAR with a little room. */
const INNER = 0.1, WALL = 0.004, SIDE = 0.075, MAST_Z = 0.0;

export const GENERIC_PLAQUES: PlaquePlace[] = [
  { name: 'rear', centre: [0, 0.2, L / 2], normal: [0, 0, 1], up: [0, 1, 0] },
  { name: 'left', centre: [-W / 2 + 0.002, 0.165, 0.02], normal: [-1, 0, 0], up: [0, 1, 0] },
  { name: 'right', centre: [W / 2 - 0.002, 0.165, 0.02], normal: [1, 0, 0], up: [0, 1, 0] },
];

const mat = (color: number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const M = {
  frame: mat(0x3d4650, 0.5, 0.3), panel: mat(0x7a5ea8, 0.7), metal: mat(0xaeb6bd, 0.35, 0.7), wheel: mat(0x22272c, 0.85), roll: mat(0x8f979e, 0.6, 0.2),
  tray: new THREE.MeshStandardMaterial({ color: 0xe9e4f4, roughness: 0.4, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }), soft: mat(0x2f9c78, 0.8),
};

function box(parent: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.castShadow = !m.transparent; o.receiveShadow = !m.transparent;
  parent.add(o);
  return o;
}

/** One draw call per material instead of one per part. */
const one = (g: THREE.Group) => mergeRigid(g, () => true);

export class GenericView {
  readonly root = new THREE.Group();
  readonly plaques: THREE.Mesh[];
  private readonly wheels: THREE.Group[];
  private readonly stage: THREE.Group;
  private readonly tray: THREE.Group;
  private readonly roller: THREE.Group;

  constructor(readonly team: Team, anisotropy: number) {
    const base = new THREE.Group(), stage = new THREE.Group(), tray = new THREE.Group(), roller = new THREE.Group(), { root } = this;
    root.name = team.id;
    // Drive base: two side pods, joined at the rear, so that the tray can reach the tiles between them.
    for (const s of [-1, 1]) {
      box(base, M.frame, 0.012, 0.05, L, s * (W / 2 - 0.006), 0.075, 0);
      box(base, M.frame, 0.012, 0.05, L, s * 0.105, 0.075, 0);
      box(base, M.panel, W / 2 - 0.1, 0.006, L, s * (W / 2 + 0.1) / 2, 0.103, 0);
      box(base, M.panel, 0.006, 0.1, 0.22, s * (W / 2 - 0.003), 0.155, 0.02);
      box(base, M.metal, 0.016, H - 0.1, 0.03, s * 0.085, H / 2 + 0.05, MAST_Z);
      box(stage, M.roll, 0.01, H - 0.1, 0.02, s * 0.071, 0, MAST_Z);
    }
    box(base, M.frame, W, 0.05, 0.03, 0, 0.13, L / 2 - 0.015);
    box(base, M.panel, 0.2, 0.09, 0.006, 0, 0.2, L / 2 - 0.004);
    box(base, M.metal, 0.186, 0.016, 0.03, 0, H - 0.008, MAST_Z);

    const hub = new THREE.CylinderGeometry(R * 0.8, R * 0.8, 0.034, 20).rotateZ(Math.PI / 2), little = new THREE.CapsuleGeometry(0.008, 0.026, 2, 6);
    this.wheels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], k) => {
      const w = new THREE.Group(), disc = new THREE.Mesh(hub, M.wheel);
      disc.castShadow = true;
      w.add(disc);
      const lean = k === 0 || k === 3 ? 1 : -1; // rollers of a mecanum wheel stand at 45 degrees, mirrored from corner to corner
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 2 * Math.PI, m = new THREE.Mesh(little, M.roll);
        m.position.set(0, Math.cos(a) * (R - 0.008), Math.sin(a) * (R - 0.008));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, -lean * Math.sin(a), lean * Math.cos(a)).normalize());
        w.add(m);
      }
      const merged = one(w);
      merged.position.set(sx! * 0.152, R, sz! * (L / 2 - 0.06));
      root.add(merged);
      return merged;
    });

    // Tray: origin in the middle of its floor.
    box(tray, M.tray, INNER + 2 * WALL, WALL, T, 0, -WALL / 2, 0);
    for (const s of [-1, 1]) box(tray, M.tray, WALL, SIDE, T, s * (INNER + WALL) / 2, SIDE / 2, 0);
    for (const s of [-1, 1]) box(tray, M.panel, 0.006, 0.008, T, s * (INNER + WALL) / 2, SIDE + 0.003, 0);
    box(tray, M.panel, INNER + 2 * WALL, SIDE, WALL, 0, SIDE / 2, T / 2);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, INNER + 0.02, 12).rotateZ(Math.PI / 2), M.metal);
    roller.add(drum);
    for (let i = 0; i < 4; i++) { const f = box(roller, M.soft, INNER - 0.012, 0.016, 0.003, 0, 0, 0); f.position.set(0, Math.cos(i * Math.PI / 2) * 0.014, Math.sin(i * Math.PI / 2) * 0.014); f.rotation.x = i * Math.PI / 2; }
    for (const s of [-1, 1]) box(tray, M.panel, 0.006, 0.06, 0.02, s * (INNER / 2 + 0.006), 0.098, -T / 2 + 0.02);
    this.stage = one(stage);
    this.tray = one(tray);
    this.roller = one(roller);
    this.roller.position.set(0, 0.118, -T / 2 + 0.02);
    this.tray.add(this.roller);
    root.add(one(base), this.stage, this.tray);

    this.plaques = createPlaques(team.number, team.alliance, GENERIC_PLAQUES, anisotropy);
    root.add(...this.plaques);
  }

  apply(s: GenericState) {
    this.root.position.set(s.pose.x, 0, s.pose.z);
    this.root.rotation.y = s.pose.yaw;
    // Rolling forwards (towards -Z) turns the top of the wheel towards -Z.
    this.wheels.forEach((w, i) => { w.rotation.x = -s.rolled[i]! / R; });
    const { lift, reach, tilt } = s.tray;
    this.tray.position.set(0, lift, g.tray.mouthZ - reach + T / 2);
    this.tray.rotation.x = -tilt;
    // The inner stage of the lift goes up with the tray, once the tray is above the fixed mast.
    this.stage.position.y = H / 2 + 0.05 + Math.max(0, lift + 0.09 - H);
    this.roller.rotation.x = -s.roller;
  }
}
