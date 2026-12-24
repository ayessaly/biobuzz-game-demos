/** Points at the place on the field where points were just scored. */
import * as THREE from 'three';
import type { Alliance, FieldData, Rect } from '../data';
import type { Pose, Spot } from '../state';
import type { FieldView } from './field';

const COLOR = { red: 0xff2030, blue: 0x2060ff };
/** `strength` 0..1 fades the mark out. */
export interface Mark { at: Spot | 'robot'; pose?: Pose; alliance: Alliance; strength: number }

export class Highlights {
  readonly root = new THREE.Group();
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly rects = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>();

  /** One see-through column per FLOWER: exactly its scoring volume. */
  private readonly columns = new Map<string, THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>>();

  constructor(field: FieldData, private readonly view: FieldView) {
    const flat = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.42, 48).rotateX(-Math.PI / 2), flat());
    this.ring.position.y = 0.012;
    this.root.add(this.ring);
    for (const side of ['red', 'blue'] as const) for (const [name, r] of [['loading', field.zones[side].loading_zone], ['garden', field.zones[side].garden]] as [string, Rect][]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x[1] - r.x[0], r.z[1] - r.z[0]).rotateX(-Math.PI / 2), flat());
      m.position.set((r.x[0] + r.x[1]) / 2, 0.01, (r.z[0] + r.z[1]) / 2);
      m.material.color.setHex(COLOR[side]);
      this.rects.set(`${name}:${side}`, m);
      this.root.add(m);
    }
    for (const [name, f] of Object.entries(field.flowers)) {
      const lo = f.rings.middle.y_bottom, hi = f.rings.top.y_top;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, hi - lo, 32, 1, true), flat());
      m.position.set(f.center[0], (lo + hi) / 2, f.center[2]);
      this.columns.set(`flower:${name}`, m);
      this.root.add(m);
    }
  }

  show(marks: readonly Mark[]) {
    this.ring.visible = false;
    for (const m of [...this.rects.values(), ...this.columns.values()]) m.visible = false;
    const glow = { red: 0, blue: 0 };
    for (const m of marks) {
      if (m.at === 'robot') {
        this.ring.visible = true;
        this.ring.position.x = m.pose!.x; this.ring.position.z = m.pose!.z;
        this.ring.material.color.setHex(COLOR[m.alliance]);
        this.ring.material.opacity = 0.9 * m.strength;
      } else if (m.at.startsWith('hive:')) glow[m.at.slice(5) as Alliance] = m.strength;
      else if (this.columns.has(m.at)) {
        const c = this.columns.get(m.at)!;
        c.visible = true; c.material.color.setHex(COLOR[m.alliance]); c.material.opacity = 0.32 * m.strength;
      } else { const r = this.rects.get(m.at)!; r.visible = true; r.material.opacity = 0.65 * m.strength; }
    }
    this.view.glow('red', glow.red);
    this.view.glow('blue', glow.blue);
  }
}
