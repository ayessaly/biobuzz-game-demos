import * as THREE from 'three';
import type { RobotData } from '../data';
import type { Team } from '../config/teams';
import type { RobotKind, RobotState, StarterBotState } from '../state';
import { loadModel } from '../scene/loader';
import { GenericView } from './generic';
import { createPlaques } from './plaque';
import { PLAQUE } from './plaqueLayout';

const CASTS = /^(frame|control_hub|intake_arm_mesh)$/;
const LEFT = ['wheel_L1', 'wheel_L2', 'wheel_L3'], RIGHT = ['wheel_R1', 'wheel_R2', 'wheel_R3'];

/** What the viewer needs from any kind of robot. A new kind adds a view, a state and an entry in createRobots. */
export interface RobotView {
  readonly root: THREE.Group;
  apply(s: RobotState): void;
  /** Height in CSS pixels of the digits on the best plaque, foreshortening included; 0 when all face away. */
  digitPixels(camera: THREE.PerspectiveCamera, viewHeight: number): number;
}

class StarterBotView {
  readonly root = new THREE.Group();
  private readonly nodes = new Map<string, { node: THREE.Object3D; axis: THREE.Vector3 }>();
  readonly plaques: THREE.Mesh[];

  constructor(model: THREE.Object3D, readonly team: Team, private readonly data: RobotData, anisotropy: number, wheelShadow: THREE.BufferGeometry) {
    const body = model.clone(true); // geometry and materials stay shared
    for (const [name, m] of Object.entries(data.movingNodes)) {
      const node = body.getObjectByName(name);
      if (!node) throw new Error(`starterbot.glb has no node ${name}`);
      this.nodes.set(name, { node, axis: new THREE.Vector3(...m.axis) });
    }
    // Low-poly stand-ins throw the wheel shadows; they write neither colour nor depth.
    const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (const n of [...LEFT, ...RIGHT]) {
      const g = new THREE.Mesh(wheelShadow, ghost);
      g.castShadow = true;
      g.position.copy(this.nodes.get(n)!.node.position);
      this.root.add(g);
    }
    this.plaques = createPlaques(team.number, team.alliance, data.plaques, anisotropy);
    this.root.add(body, ...this.plaques);
    this.root.name = team.id;
  }

  apply(s: StarterBotState) {
    this.root.position.set(s.pose.x, 0, s.pose.z);
    this.root.rotation.y = s.pose.yaw;
    const r = this.data.drive.wheelRadius;
    for (const n of LEFT) this.turn(n, s.travelLeft / r);
    for (const n of RIGHT) this.turn(n, s.travelRight / r);
    this.turn('intake_roller', s.intake);
    this.turn('intake_gear', s.intake / 5); // 100T gear on a 20T gear, its own axis is already reversed
    this.turn('corner_wheel_L', s.intake);
    this.turn('corner_wheel_R', s.intake);
    this.turn('launcher_wheel', s.launcher);
    this.turn('windmill', s.windmill);
    this.turn('intake_arm', s.armLift);
  }

  private turn(name: string, angle: number) {
    const n = this.nodes.get(name)!;
    n.node.quaternion.setFromAxisAngle(n.axis, angle);
  }
}

function digitPixels(plaques: readonly THREE.Mesh[], camera: THREE.PerspectiveCamera, viewHeight: number): number {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), dir = new THREE.Vector3(), n = new THREE.Vector3();
  let best = 0;
  for (const m of plaques) {
    m.getWorldPosition(p); m.getWorldQuaternion(q);
    dir.copy(camera.position).sub(p);
    const dist = dir.length(), facing = n.set(0, 0, 1).applyQuaternion(q).dot(dir) / dist;
    if (facing > 0.25)
      best = Math.max(best, ((PLAQUE.digitHeight / 1000) * facing * viewHeight) / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
  }
  return best;
}

export async function createRobots(teams: readonly Team[], kinds: readonly RobotKind[], data: RobotData, anisotropy: number): Promise<RobotView[]> {
  const starter = kinds.includes('starterbot') ? await starterBots(data, anisotropy) : null;
  return teams.map((team, i) => {
    const view = kinds[i] === 'generic' ? new GenericView(team, anisotropy) : starter!(team);
    return {
      root: view.root,
      apply(s) {
        if (s.kind === 'generic' && view instanceof GenericView) view.apply(s);
        else if (s.kind === 'starterbot' && view instanceof StarterBotView) view.apply(s);
        else throw new Error(`state of a ${s.kind} for another kind of robot`);
      },
      digitPixels: (camera, height) => digitPixels(view.plaques, camera, height),
    };
  });
}

async function starterBots(data: RobotData, anisotropy: number): Promise<(team: Team) => StarterBotView> {
  const model = await loadModel('starterbot.glb');
  // The suggested switch place makes the robot 6.7 mm longer than the starting cube.
  model.getObjectByName('power_switch')?.removeFromParent();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.Material;
    o.castShadow = CASTS.test(o.name);
    o.receiveShadow = !mat.transparent;
    if (mat.transparent) mat.depthWrite = false;
  });
  const wheel = new THREE.CylinderGeometry(data.drive.wheelRadius * 0.95, data.drive.wheelRadius * 0.95, 0.02, 12).rotateZ(Math.PI / 2);
  return (team) => new StarterBotView(model, team, data, anisotropy, wheel);
}
