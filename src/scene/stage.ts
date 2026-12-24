/** Renderer, light and the neutral hall floor: a plain studio backdrop that only shows shadows. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const HALL = 0xdfe4e9;
const MAX_DPR = 2;

export class Stage {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  width = 1;
  height = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false; // only redrawn when something moved, see render()
    r.info.autoReset = false;

    const s = this.scene;
    s.background = new THREE.Color(HALL);
    const pmrem = new THREE.PMREMGenerator(r);
    s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.45;
    pmrem.dispose();

    s.add(new THREE.HemisphereLight(0xffffff, 0xb9c0c8, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(-2.4, 6, 3.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.012;
    Object.assign(sun.shadow.camera, { left: -2.9, right: 2.9, top: 2.9, bottom: -2.9, near: 1, far: 12 });
    s.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.22 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.0165; // just under the tape that field.glb puts on the venue floor
    floor.receiveShadow = true;
    s.add(floor);
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    this.renderer.setSize(this.width, this.height, false);
  }

  render(camera: THREE.Camera, moved: boolean) {
    this.renderer.info.reset();
    if (moved) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, camera);
  }
}
