import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { modelUrl } from '../data';

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadModel(file: string): Promise<THREE.Group> {
  return (await gltf.loadAsync(modelUrl(file))).scene;
}

/** Plain float copy of an attribute (the files store quantised, interleaved data). */
function plain(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return new THREE.BufferAttribute(out, 3);
}

/**
 * Bake a rigid model into one mesh per material: a few draw calls instead of about 200.
 * `casts` decides per node whether it throws a shadow.
 */
export function mergeRigid(root: THREE.Object3D, casts: (name: string) => boolean): THREE.Group {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const groups = new Map<string, { material: THREE.Material; cast: boolean; parts: THREE.BufferGeometry[] }>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = o.material as THREE.Material, src = o.geometry as THREE.BufferGeometry;
    const cast = !material.transparent && casts(o.name);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', plain(src.getAttribute('position')));
    g.setAttribute('normal', plain(src.getAttribute('normal')));
    g.setIndex(Array.from(src.getIndex()!.array));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
    const key = `${material.uuid}/${cast}`;
    const entry = groups.get(key) ?? { material, cast, parts: [] };
    entry.parts.push(g);
    groups.set(key, entry);
  });
  const out = new THREE.Group();
  for (const { material, cast, parts } of groups.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.name = material.name;
    mesh.castShadow = cast;
    mesh.receiveShadow = !material.transparent;
    if (material.transparent) material.depthWrite = false;
    if (material.name.startsWith('tape')) { material.polygonOffset = true; material.polygonOffsetFactor = -2; material.polygonOffsetUnits = -2; }
    out.add(mesh);
  }
  return out;
}
