import * as THREE from 'three';
import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterId } from '../Character3DRegistry';

export type GLBModelKey = 'robot' | 'xbot' | 'soldier';

const MODEL_MODULES: Record<GLBModelKey, number> = {
  robot: require('../../../../assets/models/RobotExpressive.glb'),
  xbot: require('../../../../assets/models/Xbot.glb'),
  soldier: require('../../../../assets/models/Soldier.glb'),
};

export interface CharacterModelSpec {
  modelKey: GLBModelKey;
  targetHeight: number;
  primaryColor: number;
  secondaryColor: number;
  accentColor: number;
  metalness: number;
  roughness: number;
  accessory: 'teacher' | 'coach' | 'cafe' | 'challenger' | 'companion';
}

export const CHARACTER_MODEL_SPECS: Record<CharacterId, CharacterModelSpec> = {
  maya: {
    modelKey: 'xbot',
    targetHeight: 1.72,
    primaryColor: 0x0f766e, // Emerald teacher blazer
    secondaryColor: 0x1e293b,
    accentColor: 0x34d399,
    metalness: 0.18,
    roughness: 0.45,
    accessory: 'teacher',
  },
  leo: {
    modelKey: 'xbot',
    targetHeight: 1.76,
    primaryColor: 0x1d4ed8, // Cobalt studio jacket
    secondaryColor: 0x0f172a,
    accentColor: 0x38bdf8,
    metalness: 0.22,
    roughness: 0.4,
    accessory: 'coach',
  },
  elena: {
    modelKey: 'xbot',
    targetHeight: 1.68,
    primaryColor: 0xbe123c, // Rose café cardigan
    secondaryColor: 0x3f2e26,
    accentColor: 0xfb7185,
    metalness: 0.12,
    roughness: 0.52,
    accessory: 'cafe',
  },
  kael: {
    modelKey: 'soldier',
    targetHeight: 1.8,
    primaryColor: 0xb45309, // Amber strategist armor
    secondaryColor: 0x1e293b,
    accentColor: 0xf59e0b,
    metalness: 0.45,
    roughness: 0.35,
    accessory: 'challenger',
  },
  pip: {
    modelKey: 'robot',
    targetHeight: 1.48,
    primaryColor: 0x6d28d9, // Violet companion shell
    secondaryColor: 0x1e1b4b,
    accentColor: 0xa78bfa,
    metalness: 0.35,
    roughness: 0.3,
    accessory: 'companion',
  },
};

export interface FacialRigHandles {
  isMorphDriven: boolean;
  morphMeshes: THREE.Mesh[];
  headBone: THREE.Object3D | null;
  eyelids: THREE.Mesh[];
  eyebrows: THREE.Mesh[];
  mouthMesh: THREE.Mesh | null;
  pupils: THREE.Mesh[];
}

export interface InstantiatedGLBCharacter {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  animations: THREE.AnimationClip[];
  bonesCount: number;
  skinnedMeshCount: number;
  hasMorphTargets: boolean;
  facial: FacialRigHandles;
}

const gltfCache = new Map<GLBModelKey, Promise<GLTF>>();

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = globalThis.atob ? globalThis.atob(base64) : Buffer.from(base64, 'base64').toString('binary');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function loadGLBArrayBuffer(modelKey: GLBModelKey): Promise<ArrayBuffer> {
  const moduleRef = MODEL_MODULES[modelKey];
  const asset = Asset.fromModule(moduleRef);

  if (Platform.OS === 'web') {
    if (!asset.uri) {
      await asset.downloadAsync();
    }
    const uri = asset.localUri || asset.uri;
    const response = await fetch(uri);
    if (!response.ok) {
      throw new Error(`Failed to fetch GLB (${modelKey}) from ${uri}: HTTP ${response.status}`);
    }
    return await response.arrayBuffer();
  }

  await asset.downloadAsync();
  const localUri = asset.localUri || asset.uri;
  if (!localUri) {
    throw new Error(`Missing localUri for native GLB asset: ${modelKey}`);
  }
  const b64 = await FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return base64ToArrayBuffer(b64);
}

export function loadGLTFTemplate(modelKey: GLBModelKey): Promise<GLTF> {
  const existing = gltfCache.get(modelKey);
  if (existing) return existing;

  const promise = (async () => {
    const buffer = await loadGLBArrayBuffer(modelKey);
    const loader = new GLTFLoader();
    return await new Promise<GLTF>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf),
        (err) => reject(err)
      );
    });
  })();

  gltfCache.set(modelKey, promise);
  return promise;
}

export function preloadAllCharacterGLBs(): Promise<void> {
  return Promise.all([
    loadGLTFTemplate('robot'),
    loadGLTFTemplate('xbot'),
    loadGLTFTemplate('soldier'),
  ]).then(() => undefined);
}

function findHeadBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      const n = obj.name.toLowerCase();
      if (n === 'mixamorighead' || n === 'head' || n.endsWith('head')) {
        found = obj;
      }
    }
  });
  return found;
}

function findRightHandBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      const n = obj.name.toLowerCase();
      if (n.includes('righthand') && !n.includes('thumb') && !n.includes('index')) {
        found = obj;
      }
    }
  });
  return found;
}

function attachBoneFacialRig(
  headBone: THREE.Object3D,
  spec: CharacterModelSpec
): Omit<FacialRigHandles, 'isMorphDriven' | 'morphMeshes' | 'headBone'> {
  // Coordinates tuned in head-bone local space (meters/scaled units after parent scale)
  // Xbot/Soldier head bone is ~100x in Mixamo local units before root scale!
  // Detect local bone scale relative to root so face rig fits cleanly
  const faceGroup = new THREE.Group();
  faceGroup.name = 'ProceduralBoneFacialRig';

  // Xbot/Soldier Mixamo skeletons in GLB are already in ~1.0x local bone scale (normalized by parent)
  const boneScale = spec.modelKey === 'soldier' ? 0.12 : 1.0;
  faceGroup.scale.setScalar(boneScale);
  faceGroup.position.set(0, 0.085 * boneScale, 0.105 * boneScale);

  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    emissive: spec.accentColor,
    emissiveIntensity: 0.25,
    roughness: 0.15,
  });
  const lidMat = new THREE.MeshStandardMaterial({ color: spec.secondaryColor, roughness: 0.5 });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: spec.accentColor,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  const eyelids: THREE.Mesh[] = [];
  const eyebrows: THREE.Mesh[] = [];
  const pupils: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 14), eyeWhiteMat);
    eyeSocket.position.set(side * 0.032, 0.012, 0);
    eyeSocket.scale.set(1, 1, 0.65);
    faceGroup.add(eyeSocket);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 12, 12), pupilMat);
    pupil.position.set(side * 0.032, 0.012, 0.01);
    faceGroup.add(pupil);
    pupils.push(pupil);

    const eyelid = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.024), lidMat);
    eyelid.position.set(side * 0.032, 0.024, 0.004);
    eyelid.scale.y = 0.05;
    faceGroup.add(eyelid);
    eyelids.push(eyelid);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.012), browMat);
    brow.position.set(side * 0.032, 0.036, 0.006);
    faceGroup.add(brow);
    eyebrows.push(brow);
  }

  const mouthMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.022, 6, 12), mouthMat);
  mouthMesh.rotation.z = Math.PI / 2;
  mouthMesh.position.set(0, -0.028, 0.005);
  mouthMesh.scale.set(0.35, 1, 0.7);
  faceGroup.add(mouthMesh);

  headBone.add(faceGroup);

  return { eyelids, eyebrows, mouthMesh, pupils };
}

function attachCharacterAccessories(
  modelRoot: THREE.Object3D,
  headBone: THREE.Object3D | null,
  rightHandBone: THREE.Object3D | null,
  spec: CharacterModelSpec
): void {
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    metalness: 0.45,
    roughness: 0.28,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.55,
    roughness: 0.25,
  });

  if (spec.accessory === 'teacher' && headBone) {
    // Stylized round glasses on Maya's head bone
    const glasses = new THREE.Group();
    const s = 1.0;
    glasses.scale.setScalar(s);
    glasses.position.set(0, 0.098 * s, 0.122 * s);
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0032, 8, 20), accentMat);
      rim.position.set(side * 0.032, 0, 0);
      glasses.add(rim);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.004, 0.004), accentMat);
    glasses.add(bridge);
    headBone.add(glasses);

    if (rightHandBone) {
      const pointer = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.35, 10), accentMat);
      pointer.position.set(0, 0.14, 0.08);
      pointer.rotation.x = Math.PI / 3;
      rightHandBone.add(pointer);
    }
  } else if (spec.accessory === 'coach' && headBone) {
    // Studio headphones on Leo's head bone
    const phones = new THREE.Group();
    const s = 1.0;
    phones.scale.setScalar(s);
    phones.position.set(0, 0.105 * s, 0.01 * s);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.01, 10, 24, Math.PI), darkMat);
    phones.add(band);
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 16), accentMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.096, -0.015, 0);
      phones.add(cup);
    }
    headBone.add(phones);

    if (rightHandBone) {
      const mic = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.16, 12), darkMat);
      const grill = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 14), accentMat);
      grill.position.y = 0.09;
      mic.add(handle, grill);
      mic.position.set(0, 0.07, 0.05);
      mic.rotation.x = Math.PI / 4;
      rightHandBone.add(mic);
    }
  } else if (spec.accessory === 'cafe' && headBone) {
    // French beret on Elena's head bone
    const beret = new THREE.Group();
    const s = 1.0;
    beret.scale.setScalar(s);
    beret.position.set(0.015 * s, 0.185 * s, -0.01 * s);
    beret.rotation.z = -0.22;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.045, 20), accentMat);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.025, 8), darkMat);
    stem.position.y = 0.03;
    beret.add(cap, stem);
    headBone.add(beret);

    if (rightHandBone) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.065, 14), accentMat);
      cup.position.set(0, 0.05, 0.04);
      rightHandBone.add(cup);
    }
  } else if (spec.accessory === 'challenger' && headBone) {
    // Tactical glowing visor badge on Kael
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.035, 0.05),
      new THREE.MeshStandardMaterial({
        color: spec.accentColor,
        emissive: spec.accentColor,
        emissiveIntensity: 0.55,
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    visor.position.set(0, 0.08, 0.1);
    headBone.add(visor);
  }
}

export async function instantiateCharacterGLB(characterId: CharacterId): Promise<InstantiatedGLBCharacter> {
  const spec = CHARACTER_MODEL_SPECS[characterId] || CHARACTER_MODEL_SPECS.maya;
  const gltf = await loadGLTFTemplate(spec.modelKey);

  const clonedScene = SkeletonUtils.clone(gltf.scene);
  const root = new THREE.Group();
  root.name = `Character_${characterId}`;
  root.add(clonedScene);

  let bonesCount = 0;
  let skinnedMeshCount = 0;
  const morphMeshes: THREE.Mesh[] = [];

  clonedScene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      bonesCount++;
    }
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshCount++;
      obj.frustumCulled = false;
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) {
        morphMeshes.push(mesh);
      }

      // Clone material so each character has an isolated PBR palette
      if (mesh.material) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const updated = materials.map((mat, idx) => {
          const clonedMat = mat.clone();
          if (clonedMat instanceof THREE.MeshStandardMaterial) {
            const matName = (clonedMat.name || '').toLowerCase();
            if (spec.modelKey === 'robot') {
              if (matName.includes('main')) {
                clonedMat.color.setHex(spec.primaryColor);
                clonedMat.metalness = spec.metalness;
                clonedMat.roughness = spec.roughness;
              } else if (matName.includes('grey')) {
                clonedMat.color.setHex(spec.secondaryColor);
              }
            } else if (spec.modelKey === 'xbot') {
              if (idx === 0 || matName.includes('beta_surface') || matName.includes('surface')) {
                clonedMat.color.setHex(spec.primaryColor);
                clonedMat.metalness = spec.metalness;
                clonedMat.roughness = spec.roughness;
              } else {
                clonedMat.color.setHex(spec.secondaryColor);
              }
            } else if (spec.modelKey === 'soldier') {
              // Preserve soldier's baked texture while tinting armor tone
              clonedMat.color.lerp(new THREE.Color(spec.primaryColor), 0.35);
              clonedMat.metalness = Math.max(clonedMat.metalness, spec.metalness * 0.6);
            }
          }
          return clonedMat;
        });
        mesh.material = Array.isArray(mesh.material) ? updated : updated[0];
      }
    }
  });

  // Normalize character height & ground feet cleanly at y = 0
  clonedScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clonedScene);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 0.001) {
    const scaleFactor = spec.targetHeight / size.y;
    clonedScene.scale.multiplyScalar(scaleFactor);
  }
  clonedScene.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(clonedScene);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  clonedScene.position.x -= center.x;
  clonedScene.position.z -= center.z;
  clonedScene.position.y -= scaledBox.min.y;

  // Soldier faces -Z by default in Three.js example GLB; orient all characters toward +Z camera
  if (spec.modelKey === 'soldier') {
    clonedScene.rotation.y = Math.PI;
  }

  const headBone = findHeadBone(clonedScene);
  const rightHandBone = findRightHandBone(clonedScene);

  let facial: FacialRigHandles;
  if (morphMeshes.length > 0) {
    facial = {
      isMorphDriven: true,
      morphMeshes,
      headBone,
      eyelids: [],
      eyebrows: [],
      mouthMesh: null,
      pupils: [],
    };
  } else if (headBone) {
    const boneFace = attachBoneFacialRig(headBone, spec);
    facial = {
      isMorphDriven: false,
      morphMeshes: [],
      headBone,
      ...boneFace,
    };
  } else {
    facial = {
      isMorphDriven: false,
      morphMeshes: [],
      headBone: null,
      eyelids: [],
      eyebrows: [],
      mouthMesh: null,
      pupils: [],
    };
  }

  attachCharacterAccessories(clonedScene, headBone, rightHandBone, spec);

  return {
    root,
    modelRoot: clonedScene,
    animations: gltf.animations || [],
    bonesCount,
    skinnedMeshCount,
    hasMorphTargets: morphMeshes.length > 0,
    facial,
  };
}
