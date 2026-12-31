/** Camera views, smooth moves between them, and orbiting by mouse or touch. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Alliance, FieldData } from '../data';
import type { Pose, ViewId } from '../state';

interface Shot { position: THREE.Vector3; target: THREE.Vector3 }

const MOVE_SECONDS = 0.9;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Points that have to be in frame. */
const WHOLE = [-1.86, 1.86].flatMap((x) => [-1.86, 1.86].flatMap((z) => [v(x, -0.02, z), v(x, 0.3, z)]))
  .concat([v(-0.6, 1.68, 0.35), v(0.6, 1.68, -0.35)]);

export class Cameras {
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.08, 60);
  private readonly controls: OrbitControls;
  private view: ViewId = 'overview';
  private move: { from: Shot; elapsed: number } | null = null;
  private goal: Shot;
  private followed: THREE.Vector3 | null = null;
  private touched = false;

  constructor(
    dom: HTMLElement, private readonly field: FieldData, private readonly poseOf: (robot: number) => Pose,
    private readonly reducedMotion: () => boolean, invalidate: () => void,
  ) {
    const c = (this.controls = new OrbitControls(this.camera, dom));
    c.enableDamping = !reducedMotion();
    c.minDistance = 0.5;
    c.maxDistance = 11;
    c.maxPolarAngle = Math.PI * 0.495; // never below the floor
    c.enablePan = false;
    c.addEventListener('change', invalidate);
    c.addEventListener('start', () => { this.touched = true; this.move = null; });
    this.goal = this.shot('overview');
    this.jump(this.goal);
  }

  get current(): ViewId { return this.view; }

  select(id: ViewId, instant = this.reducedMotion()) {
    this.view = id;
    this.touched = false;
    this.goal = this.shot(id);
    this.followed = this.anchor();
    if (instant) { this.move = null; this.jump(this.goal); }
    else this.move = { from: { position: this.camera.position.clone(), target: this.controls.target.clone() }, elapsed: 0 };
  }

  resize(width: number, height: number) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.touched) this.select(this.view, true); // keep the view framed, but respect an orbit made by hand
  }

  /** Returns true while the camera still moves by itself. */
  update(dt: number): boolean {
    const now = this.anchor();
    if (now && this.followed) {
      const d = now.clone().sub(this.followed);
      if (d.lengthSq() > 0) {
        this.goal.position.add(d); this.goal.target.add(d);
        if (!this.move) { this.camera.position.add(d); this.controls.target.add(d); }
      }
      this.followed = now;
    }
    if (this.move) {
      this.move.elapsed += dt;
      const u = Math.min(1, this.move.elapsed / MOVE_SECONDS), k = u * u * (3 - 2 * u);
      const { from } = this.move;
      const target = from.target.clone().lerp(this.goal.target, k);
      // Blend the arm to the target in spherical terms, so that the camera swings round instead of cutting through.
      const a = new THREE.Spherical().setFromVector3(from.position.clone().sub(from.target));
      const b = new THREE.Spherical().setFromVector3(this.goal.position.clone().sub(this.goal.target));
      if (b.phi < 0.02) b.theta = 0;
      let turn = b.theta - a.theta;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      const s = new THREE.Spherical(a.radius + (b.radius - a.radius) * k, a.phi + (b.phi - a.phi) * k, a.theta + turn * k);
      this.jump({ position: new THREE.Vector3().setFromSpherical(s).add(target), target });
      if (u === 1) this.move = null;
      return true;
    }
    return this.controls.update();
  }

  private jump(s: Shot) {
    this.controls.target.copy(s.target);
    this.camera.position.copy(s.position);
    this.camera.lookAt(s.target);
    this.controls.update();
  }

  private robotIndex(): number | null {
    return /^(robot|beside):/.test(this.view) ? Number(this.view.split(':')[1]) : null;
  }

  private anchor(): THREE.Vector3 | null {
    const i = this.robotIndex();
    if (i === null) return null;
    const p = this.poseOf(i);
    return v(p.x, 0.14, p.z);
  }

  private shot(id: ViewId): Shot {
    if (id === 'overview') return this.fit(v(0, 0.35, 0), v(0, this.camera.aspect < 1.1 ? 1.15 : 0.72, 1), WHOLE); // steeper when the picture is tall
    if (id === 'top') return this.fit(v(0, 0, 0), v(0, 1, 0.0001), WHOLE);
    const narrow = Math.max(1, 1.15 / this.camera.aspect);
    if (id.startsWith('hive:')) {
      const which = id.slice(5) as Alliance, side = which === 'red' ? -1 : 1;
      const p = this.field.hives[which].pivot;
      const target = v(p[0], p[1] + 0.05, 0);
      // The raised cell of red opens to the audience; blue is the same view turned half round.
      const arm = v(side * 1.15, 0.75, -side * 1.75).multiplyScalar(narrow);
      return { target, position: target.clone().add(arm) };
    }
    const look = (target: THREE.Vector3, arm: THREE.Vector3) => ({ target, position: target.clone().add(arm.multiplyScalar(narrow)) });
    if (id === 'hives') return look(v(0, 1.0, 0), v(1.1, 0.8, 3.1));
    if (id === 'balls') return look(v(-1.72, 0.05, -0.42), v(1.25, 0.95, 0.75));
    const [what, name] = id.split(':') as [string, string], side = name === 'red' ? 1 : -1;
    if (what === 'flower') {
      // From outside the wall, a little to one side: the robot comes towards the camera behind the FLOWER.
      const f = this.field.flowers[name]!, out = v(-f.inward[0], 0, -f.inward[2]);
      return look(v(f.center[0], 0.36, f.center[2]), out.clone().multiplyScalar(1.25).add(v(out.z * 0.85, 0.62, -out.x * 0.85)));
    }
    if (what === 'garden') return look(v(-1.42 * side, 0.06, 1.62 * side), v(0.35 * side, 0.85, 1.25 * side));
    if (what === 'loading') return look(v(-1.65 * side, 0.05, -0.8 * side), v(0.75 * side, 1.15, 1.5 * side));
    // Behind the robot in its starting direction, slightly to one side: rear plaque and the field ahead.
    const p = this.poseOf(Number(name));
    const target = v(p.x, 0.14, p.z);
    const yaw = p.yaw + (what === 'beside' ? -0.6 : 0.6), d = 1.15 * narrow;
    return { target, position: target.clone().add(v(Math.sin(yaw) * d, 0.62 * d, Math.cos(yaw) * d)) };
  }

  /** Shortest distance along `dir` at which all points are inside the picture, then centred. */
  private fit(target: THREE.Vector3, dir: THREE.Vector3, points: THREE.Vector3[]): Shot {
    const cam = this.camera.clone(), q = v(0, 0, 0);
    const t = target.clone(), d = dir.clone().normalize();
    let dist = 6;
    for (let i = 0; i < 24; i++) {
      cam.position.copy(t).addScaledVector(d, dist);
      cam.lookAt(t);
      cam.updateMatrixWorld();
      const lo = v(9, 9, 0), hi = v(-9, -9, 0);
      for (const p of points) { q.copy(p).project(cam); lo.min(q); hi.max(q); }
      const spanX = (hi.x - lo.x) / 2, spanY = (hi.y - lo.y) / 2;
      dist = Math.min(10.8, dist * (1 + 0.8 * (Math.max(spanX, spanY) / 0.95 - 1)));
      const h = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist;
      const e = cam.matrixWorld.elements;
      t.addScaledVector(v(e[4]!, e[5]!, e[6]!), ((hi.y + lo.y) / 2) * h * 0.8);
    }
    return { target: t, position: t.clone().addScaledVector(d, dist) };
  }
}
