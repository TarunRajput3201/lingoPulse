import * as THREE from 'three';
import { CharacterId, CharacterMood, CHARACTER_PROFILES } from '../Character3DRegistry';
import { ENVIRONMENT_3D } from '../../../constants/theme';
import {
  getToonGradientTexture,
  createSculptedHeadGeometry,
  createSculptedTorsoGeometry,
  attachFacialAnatomy,
  createSculptedEye,
  createCurvedEyebrow,
  createSculptedMouthRig,
  createHairLock,
  createArticulatedArm,
} from './SculptedCharacterPrimitives';

export interface RigInstance {
  root: THREE.Group;
  characterGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  mouthMesh: THREE.Mesh | THREE.Group;
  leftEyeMesh: THREE.Mesh | THREE.Group;
  rightEyeMesh: THREE.Mesh | THREE.Group;
  leftEyebrow?: THREE.Mesh;
  rightEyebrow?: THREE.Mesh;
  eyelids: (THREE.Group | THREE.Mesh)[];
  accessoryMesh?: THREE.Object3D;
  auraRings?: THREE.Mesh[];
  particles?: THREE.Points;
  pedestal: THREE.Group;
  environmentGroup?: THREE.Group;
  update: (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => void;
  dispose: () => void;
}

export type EnvironmentType = 'classroom' | 'studio' | 'cafe' | 'challenge' | 'auto';

export interface EnvironmentInstance {
  group: THREE.Group;
  type: 'classroom' | 'studio' | 'cafe' | 'challenge';
  update: (delta: number, time: number, isSpeaking: boolean) => void;
  dispose: () => void;
}

/**
 * Creates the complete real-time 3D Character Rig, Environment Stage, and Studio Lighting.
 */
export function createCharacter3DScene(
  characterId: CharacterId,
  themeMode: 'daylight' | 'evening' | 'celebration' = 'daylight',
  environmentType: EnvironmentType = 'auto'
): {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: RigInstance;
} {
  const scene = new THREE.Scene();

  // Perspective camera with natural portrait focal length (40° FOV) framing bust, face & stage cleanly
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.set(0, 0.30, 2.95);
  camera.lookAt(0, 0.22, 0);

  // Lighting Setup
  const envLighting = ENVIRONMENT_3D[themeMode] || ENVIRONMENT_3D.daylight;

  // Key Directional Light (Warm studio key with real-time soft shadows)
  const keyLight = new THREE.DirectionalLight(envLighting.keyLight.color, envLighting.keyLight.intensity * 1.15);
  keyLight.position.set(...envLighting.keyLight.position);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 10;
  keyLight.shadow.bias = -0.0008;
  scene.add(keyLight);

  // Fill Light (Soft cool ambient fill to prevent harsh shadows)
  const fillLight = new THREE.DirectionalLight(envLighting.fillLight.color, envLighting.fillLight.intensity);
  fillLight.position.set(...envLighting.fillLight.position);
  scene.add(fillLight);

  // Rim / Silhouette Light (Accents character silhouette against background)
  const rimLight = new THREE.DirectionalLight(envLighting.rimLight.color, envLighting.rimLight.intensity * 1.35);
  rimLight.position.set(...envLighting.rimLight.position);
  scene.add(rimLight);

  // Bounce / Hemisphere Light (Natural sky/ground ambient gradient)
  const hemiLight = new THREE.HemisphereLight(envLighting.skyColor, envLighting.groundColor, envLighting.ambientLight.intensity * 1.1);
  scene.add(hemiLight);

  // Root Scene Group
  const root = new THREE.Group();
  scene.add(root);

  // Multi-tier Pedestal Stage
  const profile = CHARACTER_PROFILES[characterId] || CHARACTER_PROFILES.maya;
  const pedestal = createPedestalStage(profile);
  root.add(pedestal);

  // 3D Thematic Environment Backdrop & Props
  const env = build3DEnvironment(environmentType, characterId, themeMode, profile);
  root.add(env.group);

  // Ambient Floating Particle Motes
  const particles = createAmbientParticles(profile.accentColor);
  root.add(particles);

  // Construct Character Rig
  const rig = buildCharacterRig(scene, characterId, profile, root, pedestal, particles, env);

  return { scene, camera, rig };
}

/**
 * Creates the 3D Island Pedestal Platform with soft contact shadow
 */
function createPedestalStage(profile: typeof CHARACTER_PROFILES[CharacterId]): THREE.Group {
  const stage = new THREE.Group();
  stage.position.set(0, -0.66, 0);

  const topColor = new THREE.Color(profile.pedestalColor);
  const borderColor = new THREE.Color(profile.pedestalBorder);
  const bottomColor = new THREE.Color(profile.pedestalBottom);

  // Upper Platform Disc with beveled edge
  const topGeo = new THREE.CylinderGeometry(0.96, 0.99, 0.12, 36);
  const topMat = new THREE.MeshStandardMaterial({
    color: topColor,
    roughness: 0.35,
    metalness: 0.1,
  });
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.y = 0.06;
  topMesh.receiveShadow = true;
  stage.add(topMesh);

  // Glowing Inlaid Accent Ring
  const rimGeo = new THREE.TorusGeometry(0.98, 0.032, 16, 40);
  const rimMat = new THREE.MeshStandardMaterial({
    color: borderColor,
    emissive: borderColor,
    emissiveIntensity: 0.5,
    roughness: 0.2,
    metalness: 0.4,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.rotation.x = Math.PI / 2;
  rimMesh.position.y = 0.12;
  stage.add(rimMesh);

  // Lower Beveled Base
  const baseGeo = new THREE.CylinderGeometry(1.02, 1.06, 0.1, 36);
  const baseMat = new THREE.MeshStandardMaterial({
    color: bottomColor,
    roughness: 0.45,
    metalness: 0.2,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = -0.05;
  baseMesh.receiveShadow = true;
  stage.add(baseMesh);

  // Ground Contact Shadow Disc
  const hasDocument = typeof document !== 'undefined';
  const shadowCanvas = hasDocument ? document.createElement('canvas') : null;
  let shadowMat: THREE.Material;
  if (shadowCanvas) {
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const ctx = shadowCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.38)');
      grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.18)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const texture = new THREE.CanvasTexture(shadowCanvas);
    shadowMat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });
  } else {
    shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
  }

  const shadowGeo = new THREE.PlaneGeometry(2.4, 2.4);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = -0.11;
  stage.add(shadowMesh);

  return stage;
}

/**
 * Creates ambient floating particle motes drifting in 3D
 */
function createAmbientParticles(accentHex: string): THREE.Points {
  const particleCount = 28;
  const positions = new Float32Array(particleCount * 3);

  for (let i = 0; i < particleCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.55 + Math.random() * 0.95;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = -0.4 + Math.random() * 1.5;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: new THREE.Color(accentHex),
    size: 0.045,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
  });

  return new THREE.Points(geometry, material);
}

/**
 * Builds high-fidelity lifelike eyes with Sclera, Iris, Pupil, and Specular Catchlights.
 */
function createDetailedEye(
  irisColorHex: number,
  isLeft: boolean
): {
  eyeGroup: THREE.Group;
  scleraMesh: THREE.Mesh;
  irisMesh: THREE.Mesh;
  eyelidMesh: THREE.Mesh;
} {
  const eyeGroup = new THREE.Group();

  // 1. Sclera (Slightly flattened front so iris & pupil sit cleanly on surface)
  const scleraGeo = new THREE.SphereGeometry(0.068, 20, 20);
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    roughness: 0.15,
    metalness: 0.05,
  });
  const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat);
  scleraMesh.scale.set(1, 1.08, 0.55);
  eyeGroup.add(scleraMesh);

  // 2. Iris Disc & Raised Pupil (Always clearly visible in front of sclera z = 0.037)
  const irisGroup = new THREE.Group();
  irisGroup.position.set(0, 0, 0.041);
  eyeGroup.add(irisGroup);

  const irisOuterMat = new THREE.MeshBasicMaterial({ color: irisColorHex });
  const irisMesh = new THREE.Mesh(new THREE.CircleGeometry(0.044, 24), irisOuterMat);
  irisGroup.add(irisMesh);

  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0F172A });
  const pupilMesh = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 16), pupilMat);
  pupilMesh.scale.set(1, 1, 0.35);
  pupilMesh.position.set(0, 0, 0.004);
  irisGroup.add(pupilMesh);

  // 3. Dual Specular Catchlights (The hallmark of lifelike eyes!)
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const mainCatchlight = new THREE.Mesh(new THREE.CircleGeometry(0.011, 12), catchlightMat);
  mainCatchlight.position.set(isLeft ? 0.014 : -0.014, 0.015, 0.014);
  irisGroup.add(mainCatchlight);

  const secCatchlight = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 10), catchlightMat);
  secCatchlight.position.set(isLeft ? -0.012 : 0.012, -0.012, 0.014);
  irisGroup.add(secCatchlight);

  // 4. Eyelid for Natural Blinking
  const eyelidGeo = new THREE.SphereGeometry(0.072, 18, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const eyelidMat = new THREE.MeshStandardMaterial({ color: 0xFAD0B0, roughness: 0.45 });
  const eyelidMesh = new THREE.Mesh(eyelidGeo, eyelidMat);
  eyelidMesh.scale.set(1, 1.08, 0.65);
  eyelidMesh.rotation.x = -Math.PI / 2;
  eyelidMesh.visible = false;
  eyeGroup.add(eyelidMesh);

  return { eyeGroup, scleraMesh, irisMesh, eyelidMesh };
}

/**
 * Creates 3D Expressive Eyebrow
 */
function createEyebrow(colorHex: number): THREE.Mesh {
  const browGeo = new THREE.BoxGeometry(0.08, 0.016, 0.02);
  const browMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.4,
  });
  return new THREE.Mesh(browGeo, browMat);
}

/**
 * Creates Phonetic Responsive Lip-Sync Mouth Rig
 */
function createLipSyncMouth(colorHex = 0xBE123C): THREE.Group {
  const mouthGroup = new THREE.Group();

  // Resting curved upper lip
  const upperLipGeo = new THREE.TorusGeometry(0.048, 0.014, 12, 24, Math.PI * 0.85);
  const mouthMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.25 });
  const upperLip = new THREE.Mesh(upperLipGeo, mouthMat);
  upperLip.rotation.x = Math.PI;
  mouthGroup.add(upperLip);

  // Interior oral cavity / teeth hint
  const oralCavityGeo = new THREE.CircleGeometry(0.038, 16);
  const oralCavityMat = new THREE.MeshBasicMaterial({ color: 0x4C0519 });
  const oralCavity = new THREE.Mesh(oralCavityGeo, oralCavityMat);
  oralCavity.position.set(0, -0.01, -0.01);
  oralCavity.scale.set(1, 0.1, 1); // Starts closed
  mouthGroup.add(oralCavity);

  return mouthGroup;
}

/**
 * 1. Classroom 3D Environment (Slate Blackboard, Bookshelf, Warm Brass Lamp)
 */
function createClassroomEnvironment(
  themeMode: 'daylight' | 'evening' | 'celebration',
  _profile: typeof CHARACTER_PROFILES[CharacterId]
): EnvironmentInstance {
  const group = new THREE.Group();
  group.position.set(0, 0, -0.42);

  // Classroom Backdrop Wall with Wainscoting Trim
  const wallGeo = new THREE.BoxGeometry(3.6, 2.5, 0.06);
  const wallMat = new THREE.MeshStandardMaterial({
    color: themeMode === 'evening' ? 0x1E293B : 0xF1F5F9,
    roughness: 0.85,
    metalness: 0.05,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.set(0, 0.45, -0.05);
  group.add(wallMesh);

  // Dark Oak Lower Wainscot Baseboard
  const wainscotGeo = new THREE.BoxGeometry(3.6, 0.55, 0.08);
  const wainscotMat = new THREE.MeshStandardMaterial({
    color: 0x451A03,
    roughness: 0.6,
    metalness: 0.1,
  });
  const wainscot = new THREE.Mesh(wainscotGeo, wainscotMat);
  wainscot.position.set(0, -0.52, -0.04);
  group.add(wainscot);

  // Slate Chalkboard Frame (Dark Oak)
  const boardFrameGeo = new THREE.BoxGeometry(1.95, 1.3, 0.05);
  const boardFrameMat = new THREE.MeshStandardMaterial({
    color: 0x78350F,
    roughness: 0.55,
    metalness: 0.15,
  });
  const boardFrame = new THREE.Mesh(boardFrameGeo, boardFrameMat);
  boardFrame.position.set(0, 0.46, 0.02);
  group.add(boardFrame);

  // Slate Chalkboard Surface (Emerald Green Slate)
  const boardInnerGeo = new THREE.PlaneGeometry(1.82, 1.16);
  const boardInnerMat = new THREE.MeshStandardMaterial({
    color: 0x064E3B,
    roughness: 0.75,
    metalness: 0.05,
  });
  const boardInner = new THREE.Mesh(boardInnerGeo, boardInnerMat);
  boardInner.position.set(0, 0.46, 0.048);
  group.add(boardInner);

  // Chalk Tray along bottom of board
  const chalkTrayGeo = new THREE.BoxGeometry(1.85, 0.035, 0.08);
  const chalkTray = new THREE.Mesh(chalkTrayGeo, boardFrameMat);
  chalkTray.position.set(0, -0.13, 0.07);
  group.add(chalkTray);

  // Chalk Sticks on tray (White, Gold, Sky Blue)
  const chalkColors = [0xFFFFFF, 0xFACC15, 0x38BDF8];
  chalkColors.forEach((color, i) => {
    const chalkGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.07, 10);
    const chalkMat = new THREE.MeshBasicMaterial({ color });
    const chalk = new THREE.Mesh(chalkGeo, chalkMat);
    chalk.rotation.z = Math.PI / 2;
    chalk.position.set(-0.25 + i * 0.1, -0.115, 0.08);
    group.add(chalk);
  });

  // Floating Bookshelf on Left
  const shelfGeo = new THREE.BoxGeometry(0.72, 0.045, 0.24);
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x92400E, roughness: 0.6 });
  const shelf = new THREE.Mesh(shelfGeo, shelfMat);
  shelf.position.set(-1.05, 0.38, 0.02);
  group.add(shelf);

  // Colorful Hardbound Volumes on shelf
  const bookColors = [0x991B1B, 0x1E3A8A, 0x065F46, 0xD97706];
  const bookHeights = [0.24, 0.28, 0.22, 0.26];
  bookColors.forEach((color, idx) => {
    const bookGeo = new THREE.BoxGeometry(0.055, bookHeights[idx], 0.16);
    const bookMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const book = new THREE.Mesh(bookGeo, bookMat);
    book.position.set(-1.24 + idx * 0.075, 0.4 + bookHeights[idx] / 2, 0.02);
    if (idx === 3) book.rotation.z = 0.16;
    group.add(book);
  });

  // Vintage Brass Lamp on Right with Warm Illumination
  const lampPoleGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.35, 12);
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xF59E0B,
    roughness: 0.25,
    metalness: 0.85,
  });
  const lampPole = new THREE.Mesh(lampPoleGeo, brassMat);
  lampPole.position.set(1.05, 0.42, 0.02);
  group.add(lampPole);

  const lampShadeGeo = new THREE.ConeGeometry(0.12, 0.1, 16, 1, true);
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: 0x065F46,
    roughness: 0.3,
    metalness: 0.4,
  });
  const lampShade = new THREE.Mesh(lampShadeGeo, lampShadeMat);
  lampShade.position.set(1.05, 0.58, 0.04);
  lampShade.rotation.x = 0.3;
  group.add(lampShade);

  const warmLampLight = new THREE.PointLight(0xFDE68A, 0.75, 3.2);
  warmLampLight.position.set(1.05, 0.52, 0.12);
  group.add(warmLampLight);

  const update = (_delta: number, time: number) => {
    warmLampLight.intensity = 0.75 + Math.sin(time * 2.2) * 0.08;
  };

  const dispose = () => {
    warmLampLight.dispose();
  };

  return { group, type: 'classroom', update, dispose };
}

/**
 * 2. Studio 3D Environment (Acoustic Walnut Slats, Halo Ring, Audio VU Console)
 */
function createStudioEnvironment(
  _themeMode: 'daylight' | 'evening' | 'celebration',
  _profile: typeof CHARACTER_PROFILES[CharacterId]
): EnvironmentInstance {
  const group = new THREE.Group();
  group.position.set(0, 0, -0.42);

  // Dark Acoustic Studio Backing Wall
  const backWallGeo = new THREE.BoxGeometry(3.6, 2.5, 0.06);
  const backWallMat = new THREE.MeshStandardMaterial({
    color: 0x0B1120,
    roughness: 0.9,
    metalness: 0.1,
  });
  const backWall = new THREE.Mesh(backWallGeo, backWallMat);
  backWall.position.set(0, 0.45, -0.05);
  group.add(backWall);

  // 9 Vertical Walnut Acoustic Slats
  const slatGeo = new THREE.BoxGeometry(0.065, 2.2, 0.045);
  const slatMat = new THREE.MeshStandardMaterial({
    color: 0x451A03,
    roughness: 0.55,
    metalness: 0.15,
  });
  const slatSpacing = 0.28;
  for (let s = -4; s <= 4; s++) {
    const slat = new THREE.Mesh(slatGeo, slatMat);
    slat.position.set(s * slatSpacing, 0.45, -0.01);
    group.add(slat);
  }

  // Overhead Circular LED Studio Halo Ring
  const haloGeo = new THREE.TorusGeometry(0.92, 0.024, 16, 44);
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x0284C7,
    emissiveIntensity: 0.95,
    roughness: 0.2,
    metalness: 0.8,
  });
  const haloRing = new THREE.Mesh(haloGeo, haloMat);
  haloRing.rotation.x = Math.PI / 2.2;
  haloRing.position.set(0, 1.05, 0.05);
  group.add(haloRing);

  // Audio Rack Console (Right side)
  const consoleGeo = new THREE.BoxGeometry(0.52, 0.46, 0.16);
  const consoleMat = new THREE.MeshStandardMaterial({
    color: 0x1E293B,
    roughness: 0.4,
    metalness: 0.6,
  });
  const consoleMesh = new THREE.Mesh(consoleGeo, consoleMat);
  consoleMesh.position.set(0.92, -0.22, 0.02);
  group.add(consoleMesh);

  // Dual Dynamic VU Meter Columns (5 LED Segments each)
  const vuLeds: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; threshold: number }[] = [];
  const ledColors = [0x10B981, 0x10B981, 0xF59E0B, 0xF59E0B, 0xEF4444];

  for (let col = 0; col < 2; col++) {
    const colX = 0.82 + col * 0.14;
    for (let seg = 0; seg < 5; seg++) {
      const ledGeo = new THREE.BoxGeometry(0.08, 0.024, 0.02);
      const ledMat = new THREE.MeshStandardMaterial({
        color: ledColors[seg],
        emissive: ledColors[seg],
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 0.35,
      });
      const ledMesh = new THREE.Mesh(ledGeo, ledMat);
      ledMesh.position.set(colX, -0.32 + seg * 0.05, 0.11);
      group.add(ledMesh);
      vuLeds.push({ mesh: ledMesh, mat: ledMat, threshold: seg + 1 });
    }
  }

  // Suspended Studio Broadcast Mic on Left
  const micArmGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.48, 10);
  const micArmMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, metalness: 0.9, roughness: 0.2 });
  const micArm = new THREE.Mesh(micArmGeo, micArmMat);
  micArm.position.set(-0.95, 0.7, 0.05);
  micArm.rotation.z = -0.4;
  group.add(micArm);

  const micBodyGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.15, 16);
  const micBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.3 });
  const micBody = new THREE.Mesh(micBodyGeo, micBodyMat);
  micBody.position.set(-0.84, 0.52, 0.08);
  group.add(micBody);

  const update = (_delta: number, time: number, isSpeaking: boolean) => {
    // Dynamic VU meter bounce reacting to speech
    const energyLevel = isSpeaking
      ? 1 + Math.abs(Math.sin(time * 19.5)) * 4.2
      : 1;

    vuLeds.forEach((led) => {
      if (led.threshold <= energyLevel) {
        led.mat.opacity = 1.0;
        led.mat.emissiveIntensity = 1.35;
      } else {
        led.mat.opacity = 0.25;
        led.mat.emissiveIntensity = 0.15;
      }
    });

    // Subtle halo breathing pulse
    haloMat.emissiveIntensity = 0.8 + Math.sin(time * 2.8) * 0.25;
  };

  const dispose = () => {};

  return { group, type: 'studio', update, dispose };
}

/**
 * 3. Café 3D Environment (Terracotta Bistro, Festoon Edison Lights, Marble Table)
 */
function createCafeEnvironment(
  _themeMode: 'daylight' | 'evening' | 'celebration',
  _profile: typeof CHARACTER_PROFILES[CharacterId]
): EnvironmentInstance {
  const group = new THREE.Group();
  group.position.set(0, 0, -0.42);

  // Terracotta Bistro Wall Backdrop
  const wallGeo = new THREE.BoxGeometry(3.6, 2.5, 0.06);
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x7C2D12,
    roughness: 0.88,
    metalness: 0.05,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.set(0, 0.45, -0.05);
  group.add(wallMesh);

  // Arched European Bistro Window (Warm interior cafe light)
  const windowFrameGeo = new THREE.TorusGeometry(0.68, 0.04, 12, 32, Math.PI);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xFEF3C7, roughness: 0.4 });
  const windowFrame = new THREE.Mesh(windowFrameGeo, frameMat);
  windowFrame.position.set(0, 0.65, 0.01);
  group.add(windowFrame);

  const windowGlowGeo = new THREE.CircleGeometry(0.64, 24, 0, Math.PI);
  const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xFDE68A, transparent: true, opacity: 0.45 });
  const windowGlow = new THREE.Mesh(windowGlowGeo, windowGlowMat);
  windowGlow.position.set(0, 0.65, 0);
  group.add(windowGlow);

  // Draped Festoon String Lights across top
  const festoonBulbs: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  const bulbCoords = [
    { x: -1.15, y: 0.95 },
    { x: -0.45, y: 0.82 },
    { x: 0.35, y: 0.84 },
    { x: 1.15, y: 0.96 },
  ];

  bulbCoords.forEach((coord, i) => {
    const bulbGeo = new THREE.SphereGeometry(0.048, 14, 14);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xF59E0B,
      emissive: 0xF59E0B,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(coord.x, coord.y, 0.08);
    group.add(bulb);
    festoonBulbs.push({ mesh: bulb, mat: bulbMat });

    // Mini filament socket
    const socketGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.03, 10);
    const socketMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, metalness: 0.8 });
    const socket = new THREE.Mesh(socketGeo, socketMat);
    socket.position.set(coord.x, coord.y + 0.045, 0.08);
    group.add(socket);
  });

  // Bistro Round Carrara Marble Table (Left Side)
  const tableGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.04, 32);
  const tableMat = new THREE.MeshStandardMaterial({
    color: 0xF8FAFC,
    roughness: 0.2,
    metalness: 0.15,
  });
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.position.set(-0.95, -0.28, 0.08);
  group.add(table);

  // Brass Table Rim
  const tableRimGeo = new THREE.TorusGeometry(0.43, 0.016, 12, 36);
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xF59E0B, metalness: 0.85, roughness: 0.25 });
  const tableRim = new THREE.Mesh(tableRimGeo, brassMat);
  tableRim.rotation.x = Math.PI / 2;
  tableRim.position.set(-0.95, -0.26, 0.08);
  group.add(tableRim);

  // Porcelain Espresso Cup & Saucer
  const saucerGeo = new THREE.CylinderGeometry(0.09, 0.07, 0.014, 20);
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.15 });
  const saucer = new THREE.Mesh(saucerGeo, porcelainMat);
  saucer.position.set(-0.95, -0.25, 0.08);
  group.add(saucer);

  const cupGeo = new THREE.CylinderGeometry(0.048, 0.036, 0.065, 18);
  const cup = new THREE.Mesh(cupGeo, porcelainMat);
  cup.position.set(-0.95, -0.21, 0.08);
  group.add(cup);

  // Dark Crema Coffee Surface
  const coffeeGeo = new THREE.CircleGeometry(0.042, 16);
  const coffeeMat = new THREE.MeshBasicMaterial({ color: 0x451A03 });
  const coffee = new THREE.Mesh(coffeeGeo, coffeeMat);
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.set(-0.95, -0.178, 0.08);
  group.add(coffee);

  const update = (_delta: number, time: number) => {
    festoonBulbs.forEach((bulb, i) => {
      bulb.mat.emissiveIntensity = 0.85 + Math.sin(time * 3.2 + i * 1.5) * 0.18;
    });
  };

  const dispose = () => {};

  return { group, type: 'cafe', update, dispose };
}

/**
 * 4. Challenge Arena 3D Environment (Holographic Hex Floor, Dual Neon Rings, Floating Beacons)
 */
function createChallengeEnvironment(
  _themeMode: 'daylight' | 'evening' | 'celebration',
  _profile: typeof CHARACTER_PROFILES[CharacterId]
): EnvironmentInstance {
  const group = new THREE.Group();
  group.position.set(0, 0, -0.42);

  // Deep Obsidian Space Backdrop
  const spaceGeo = new THREE.BoxGeometry(3.6, 2.5, 0.06);
  const spaceMat = new THREE.MeshStandardMaterial({
    color: 0x020617,
    roughness: 0.9,
    metalness: 0.3,
  });
  const spaceMesh = new THREE.Mesh(spaceGeo, spaceMat);
  spaceMesh.position.set(0, 0.45, -0.05);
  group.add(spaceMesh);

  // Holographic Hexagonal Energy Floor
  const hexFloorGeo = new THREE.CylinderGeometry(1.4, 1.45, 0.03, 6);
  const hexFloorMat = new THREE.MeshStandardMaterial({
    color: 0x0F172A,
    roughness: 0.3,
    metalness: 0.8,
  });
  const hexFloor = new THREE.Mesh(hexFloorGeo, hexFloorMat);
  hexFloor.position.set(0, -0.58, 0.04);
  group.add(hexFloor);

  // Outer Neon Violet Portal Ring
  const outerRingGeo = new THREE.TorusGeometry(1.18, 0.024, 16, 52);
  const violetNeonMat = new THREE.MeshStandardMaterial({
    color: 0x8B5CF6,
    emissive: 0x8B5CF6,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.8,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, violetNeonMat);
  outerRing.position.set(0, 0.42, 0.02);
  group.add(outerRing);

  // Inner Neon Cyan Portal Ring
  const innerRingGeo = new THREE.TorusGeometry(0.96, 0.02, 16, 44);
  const cyanNeonMat = new THREE.MeshStandardMaterial({
    color: 0x06B6D4,
    emissive: 0x06B6D4,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.8,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, cyanNeonMat);
  innerRing.position.set(0, 0.42, 0.05);
  group.add(innerRing);

  // Floating Obsidian Energy Beacons (Left & Right)
  const beaconGeo = new THREE.OctahedronGeometry(0.095, 0);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x7C3AED,
    emissive: 0x8B5CF6,
    emissiveIntensity: 1.1,
    roughness: 0.15,
    metalness: 0.85,
  });

  const leftBeacon = new THREE.Mesh(beaconGeo, beaconMat);
  leftBeacon.position.set(-1.12, 0.35, 0.06);
  group.add(leftBeacon);

  const rightBeacon = new THREE.Mesh(beaconGeo, beaconMat.clone());
  rightBeacon.position.set(1.12, 0.35, 0.06);
  group.add(rightBeacon);

  const update = (delta: number, time: number, isSpeaking: boolean) => {
    outerRing.rotation.z += delta * 0.45;
    innerRing.rotation.z -= delta * 0.55;
    innerRing.rotation.x = Math.sin(time * 1.8) * 0.18;

    leftBeacon.position.y = 0.35 + Math.sin(time * 2.8) * 0.07;
    rightBeacon.position.y = 0.35 + Math.sin(time * 2.8 + 1.6) * 0.07;
    leftBeacon.rotation.y += delta * 1.5;
    rightBeacon.rotation.y -= delta * 1.5;

    const pulseMult = isSpeaking ? 1.85 : 1.0;
    violetNeonMat.emissiveIntensity = (1.2 + Math.sin(time * 3.5) * 0.35) * pulseMult;
    cyanNeonMat.emissiveIntensity = (1.3 + Math.sin(time * 4.2) * 0.35) * pulseMult;
  };

  const dispose = () => {};

  return { group, type: 'challenge', update, dispose };
}

/**
 * 3D Environment Master Dispatcher
 */
export function build3DEnvironment(
  type: EnvironmentType = 'auto',
  characterId: CharacterId = 'maya',
  themeMode: 'daylight' | 'evening' | 'celebration' = 'daylight',
  profile: typeof CHARACTER_PROFILES[CharacterId]
): EnvironmentInstance {
  let resolved: 'classroom' | 'studio' | 'cafe' | 'challenge' = 'classroom';

  if (type === 'auto') {
    switch (characterId) {
      case 'maya':
        resolved = 'classroom';
        break;
      case 'leo':
        resolved = 'studio';
        break;
      case 'elena':
        resolved = 'cafe';
        break;
      case 'kael':
        resolved = 'challenge';
        break;
      case 'pip':
      default:
        resolved = 'studio';
        break;
    }
  } else {
    resolved = type;
  }

  switch (resolved) {
    case 'classroom':
      return createClassroomEnvironment(themeMode, profile);
    case 'studio':
      return createStudioEnvironment(themeMode, profile);
    case 'cafe':
      return createCafeEnvironment(themeMode, profile);
    case 'challenge':
      return createChallengeEnvironment(themeMode, profile);
  }
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Master Rig Builder dispatching to individual characters
 */
function buildCharacterRig(
  scene: THREE.Scene,
  characterId: CharacterId,
  profile: typeof CHARACTER_PROFILES[CharacterId],
  root: THREE.Group,
  pedestal: THREE.Group,
  particles: THREE.Points,
  environment?: EnvironmentInstance
): RigInstance {
  const characterGroup = new THREE.Group();
  root.add(characterGroup);

  let rig: RigInstance;
  if (characterId === 'maya') {
    rig = buildMayaRig(scene, profile, root, characterGroup, pedestal, particles);
  } else if (characterId === 'leo') {
    rig = buildLeoRig(scene, profile, root, characterGroup, pedestal, particles);
  } else if (characterId === 'elena') {
    rig = buildElenaRig(scene, profile, root, characterGroup, pedestal, particles);
  } else if (characterId === 'kael') {
    rig = buildKaelRig(scene, profile, root, characterGroup, pedestal, particles);
  } else {
    rig = buildPipRig(scene, profile, root, characterGroup, pedestal, particles);
  }

  // Enable real-time volumetric soft shadows across all character anatomy and grounding stage
  enableShadows(characterGroup);
  enableShadows(pedestal);

  if (environment) {
    rig.environmentGroup = environment.group;
    const baseUpdate = rig.update;
    rig.update = (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => {
      baseUpdate(delta, time, isSpeaking, mood);
      environment.update(delta, time, isSpeaking);
    };
    const baseDispose = rig.dispose;
    rig.dispose = () => {
      baseDispose();
      environment.dispose();
    };
  }

  return rig;
}

// ============================================================================
// Shared Natural Blink & Particle Stepper
// ============================================================================
function stepParticles(particles: THREE.Points, delta: number): void {
  const pos = particles.geometry.attributes.position.array as Float32Array;
  for (let i = 1; i < pos.length; i += 3) {
    pos[i] += delta * 0.22;
    if (pos[i] > 1.4) pos[i] = -0.4;
  }
  particles.geometry.attributes.position.needsUpdate = true;
  particles.rotation.y += delta * 0.12;
}

function stepSpeechMouth(mouthRig: THREE.Group, time: number, isSpeaking: boolean, restY = -0.115): void {
  if (isSpeaking) {
    const f1 = Math.sin(time * 22) * 0.5 + 0.5;
    const f2 = Math.sin(time * 13 + 0.7) * 0.5 + 0.5;
    const open = f1 * 0.65 + f2 * 0.35;
    mouthRig.scale.set(1 + (f2 - 0.5) * 0.26, 1 + open * 1.45, 1);
    mouthRig.position.y = restY - open * 0.014;
  } else {
    mouthRig.scale.set(1, 1, 1);
    mouthRig.position.y = restY;
  }
}

// ============================================================================
// 1. MAYA (TEACHER & GRAMMAR GUIDE) - SCULPTED STYLIZED 3D RIG
// ============================================================================
function buildMayaRig(
  scene: THREE.Scene,
  profile: typeof CHARACTER_PROFILES['maya'],
  root: THREE.Group,
  characterGroup: THREE.Group,
  pedestal: THREE.Group,
  particles: THREE.Points
): RigInstance {
  const toonGrad = getToonGradientTexture(6);
  const skinColor = 0xFAD2B4;

  const skinMat = new THREE.MeshToonMaterial({ color: skinColor, gradientMap: toonGrad });
  const hairMat = new THREE.MeshToonMaterial({ color: 0x4A2518, gradientMap: toonGrad });
  const blazerMat = new THREE.MeshToonMaterial({
    color: new THREE.Color(profile.accentColor),
    gradientMap: toonGrad,
  });
  const shirtMat = new THREE.MeshToonMaterial({ color: 0xFFFFFF, gradientMap: toonGrad });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xF59E0B,
    roughness: 0.22,
    metalness: 0.85,
  });
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xFDE047,
    emissive: 0xF59E0B,
    emissiveIntensity: 0.75,
    roughness: 0.18,
    metalness: 0.45,
  });

  // Sculpted Tailored Emerald Blazer Torso + Waist Peplum
  const torsoMesh = new THREE.Mesh(createSculptedTorsoGeometry(0.30, 0.21, 0.60, 0.27), blazerMat);
  torsoMesh.position.y = -0.11;
  characterGroup.add(torsoMesh);

  // V-Neck Crisp White Blouse Insert & Tailored Lapels
  const blouseV = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.20, 4), shirtMat);
  blouseV.rotation.x = Math.PI;
  blouseV.rotation.y = Math.PI / 4;
  blouseV.scale.set(1.0, 1.0, 0.45);
  blouseV.position.set(0, 0.11, 0.16);
  characterGroup.add(blouseV);

  [-1, 1].forEach((side) => {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.22, 0.024), goldTrimMat);
    lapel.position.set(side * 0.095, 0.06, 0.185);
    lapel.rotation.z = side * 0.28;
    lapel.rotation.x = -0.18;
    characterGroup.add(lapel);
  });

  // Grounded Lower Coat Skirt & Subtle Waist Sash
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 10, 28), goldTrimMat);
  belt.scale.set(1, 0.72, 1);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, -0.25, 0);
  characterGroup.add(belt);

  // Sculpted Neck
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.105, 0.16, 20), skinMat);
  neckMesh.position.set(0, 0.24, 0);
  characterGroup.add(neckMesh);

  // Sculpted Anatomical Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.50, 0);
  characterGroup.add(headGroup);

  const headMesh = new THREE.Mesh(createSculptedHeadGeometry(0.295, 1.08), skinMat);
  headGroup.add(headMesh);
  attachFacialAnatomy(headGroup, skinMat, 0xFB7185, 0.92);

  // Delicate Gold Pearl Earrings
  [-1, 1].forEach((side) => {
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 14), shirtMat);
    pearl.position.set(side * 0.298, -0.062, -0.01);
    headGroup.add(pearl);
  });

  // Layered Crown Hair + Swept Curtain Bangs + Elevated Chignon Bun
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.314, 30, 28, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCrown.scale.set(1.03, 1.12, 1.04);
  hairCrown.position.set(0, 0.04, -0.035);
  hairCrown.rotation.x = -0.32;
  headGroup.add(hairCrown);

  // Swept Side-Parted Bangs framing forehead cleanly above eyebrows
  headGroup.add(
    createHairLock(
      [
        [0.03, 0.32, 0.12],
        [-0.12, 0.285, 0.215],
        [-0.23, 0.19, 0.19],
        [-0.29, 0.04, 0.08],
      ],
      0.048,
      hairMat
    )
  );
  headGroup.add(
    createHairLock(
      [
        [0.03, 0.32, 0.12],
        [0.14, 0.275, 0.21],
        [0.24, 0.175, 0.18],
        [0.29, 0.03, 0.07],
      ],
      0.046,
      hairMat
    )
  );
  // Side temple tresses
  headGroup.add(
    createHairLock(
      [
        [-0.26, 0.14, -0.02],
        [-0.29, 0.00, -0.08],
        [-0.24, -0.14, -0.14],
      ],
      0.056,
      hairMat
    )
  );
  headGroup.add(
    createHairLock(
      [
        [0.26, 0.14, -0.02],
        [0.29, 0.00, -0.08],
        [0.24, -0.14, -0.14],
      ],
      0.056,
      hairMat
    )
  );

  const hairBun = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 24), hairMat);
  hairBun.scale.set(1.05, 0.92, 1.0);
  hairBun.position.set(0, 0.35, -0.13);
  headGroup.add(hairBun);

  const hairpin = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 12, 24), goldTrimMat);
  hairpin.position.set(0, 0.32, -0.12);
  hairpin.rotation.x = Math.PI / 2 - 0.25;
  headGroup.add(hairpin);

  // Sculpted Emerald Eyes + Lashes + Brows + Mouth
  const leftEye = createSculptedEye(0x059669, skinColor, true, true);
  leftEye.eyeGroup.position.set(-0.105, 0.042, 0.258);
  leftEye.eyeGroup.rotation.y = -0.14;
  headGroup.add(leftEye.eyeGroup);

  const rightEye = createSculptedEye(0x059669, skinColor, false, true);
  rightEye.eyeGroup.position.set(0.105, 0.042, 0.258);
  rightEye.eyeGroup.rotation.y = 0.14;
  headGroup.add(rightEye.eyeGroup);

  const leftBrow = createCurvedEyebrow(0x2D160E, true, 0.009);
  leftBrow.position.set(-0.105, 0.125, 0.275);
  headGroup.add(leftBrow);

  const rightBrow = createCurvedEyebrow(0x2D160E, false, 0.009);
  rightBrow.position.set(0.105, 0.125, 0.275);
  headGroup.add(rightBrow);

  const mouthRig = createSculptedMouthRig(0xBE123C);
  mouthRig.position.set(0, -0.115, 0.272);
  headGroup.add(mouthRig);

  // Articulated Arms & Hands
  const leftArm = createArticulatedArm('left', blazerMat, skinMat, shirtMat);
  characterGroup.add(leftArm.shoulderPivot);
  const leftArmGroup = leftArm.shoulderPivot;

  // Teaching Wand mounted in Maya's left hand
  const wandGroup = new THREE.Group();
  wandGroup.position.set(0.0, 0.04, 0.03);
  leftArm.handAnchor.add(wandGroup);

  const wandRod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.011, 0.52, 16), goldTrimMat);
  wandRod.position.set(-0.06, 0.22, 0.08);
  wandRod.rotation.z = 0.24;
  wandRod.rotation.x = 0.18;
  wandGroup.add(wandRod);

  const starGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), starMat);
  starGem.position.set(-0.12, 0.48, 0.13);
  wandGroup.add(starGem);

  const wandRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.011, 12, 24), goldTrimMat);
  wandRing.position.copy(starGem.position);
  wandGroup.add(wandRing);

  const rightArm = createArticulatedArm('right', blazerMat, skinMat, shirtMat);
  characterGroup.add(rightArm.shoulderPivot);
  const rightArmGroup = rightArm.shoulderPivot;

  let blinkTimer = 0;
  let isBlinking = false;

  const update = (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => {
    const breath = Math.sin(time * 2.1) * 0.018;
    characterGroup.position.y = breath;
    headGroup.position.y = 0.50 + breath * 0.3;

    headGroup.rotation.y = Math.sin(time * 1.1) * 0.08;
    headGroup.rotation.z = Math.sin(time * 0.8) * 0.035;

    starGem.rotation.y += delta * 2.2;
    starGem.rotation.x += delta * 1.1;
    wandRing.rotation.x += delta * 1.6;
    wandRing.rotation.y += delta * 2.0;

    blinkTimer += delta;
    if (!isBlinking && blinkTimer > 2.8 + Math.random() * 2.2) {
      isBlinking = true;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = true;
      rightEye.eyelidMesh.visible = true;
    } else if (isBlinking && blinkTimer > 0.12) {
      isBlinking = false;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = false;
      rightEye.eyelidMesh.visible = false;
    }

    stepSpeechMouth(mouthRig, time, isSpeaking, -0.115);

    if (mood === 'celebrate' || mood === 'correct') {
      rightArmGroup.rotation.z = 0.55 + Math.sin(time * 5.5) * 0.22;
      rightArmGroup.rotation.x = -0.35;
      leftArmGroup.rotation.z = -0.32 + Math.sin(time * 5.5) * 0.15;
      characterGroup.position.y = breath + Math.abs(Math.sin(time * 4)) * 0.09;
      leftBrow.position.y = 0.14;
      rightBrow.position.y = 0.14;
    } else if (mood === 'thinking') {
      headGroup.rotation.z = 0.14;
      leftBrow.rotation.z = -0.12;
      rightBrow.rotation.z = 0.22;
      rightArmGroup.rotation.z = 0.25;
      rightArmGroup.rotation.x = -0.5;
    } else {
      rightArmGroup.rotation.z = Math.sin(time * 1.4) * 0.05;
      rightArmGroup.rotation.x = Math.sin(time * 1.1) * 0.04;
      leftArmGroup.rotation.z = -Math.sin(time * 1.4) * 0.04;
      leftBrow.position.y = 0.125;
      rightBrow.position.y = 0.125;
      leftBrow.rotation.z = 0;
      rightBrow.rotation.z = 0;
    }

    stepParticles(particles, delta);
  };

  const dispose = () => scene.clear();

  return {
    root,
    characterGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    mouthMesh: mouthRig as unknown as THREE.Mesh,
    leftEyeMesh: leftEye.eyeGroup as unknown as THREE.Mesh,
    rightEyeMesh: rightEye.eyeGroup as unknown as THREE.Mesh,
    leftEyebrow: leftBrow,
    rightEyebrow: rightBrow,
    eyelids: [leftEye.eyelidMesh, rightEye.eyelidMesh],
    accessoryMesh: wandGroup,
    particles,
    pedestal,
    update,
    dispose,
  };
}

// ============================================================================
// 2. LEO (PRONUNCIATION COACH) - SCULPTED STYLIZED 3D RIG
// ============================================================================
function buildLeoRig(
  scene: THREE.Scene,
  profile: typeof CHARACTER_PROFILES['leo'],
  root: THREE.Group,
  characterGroup: THREE.Group,
  pedestal: THREE.Group,
  particles: THREE.Points
): RigInstance {
  const toonGrad = getToonGradientTexture(6);
  const skinColor = 0xEAB796;

  const skinMat = new THREE.MeshToonMaterial({ color: skinColor, gradientMap: toonGrad });
  const jacketMat = new THREE.MeshToonMaterial({
    color: new THREE.Color(profile.accentColor),
    gradientMap: toonGrad,
  });
  const hoodTrimMat = new THREE.MeshToonMaterial({ color: 0xFFFFFF, gradientMap: toonGrad });
  const hairMat = new THREE.MeshToonMaterial({ color: 0x1E293B, gradientMap: toonGrad });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x0F172A,
    roughness: 0.25,
    metalness: 0.78,
  });
  const cyanLedMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x0284C7,
    emissiveIntensity: 0.9,
    roughness: 0.18,
  });

  // Sculpted Athletic Track Jacket
  const torsoMesh = new THREE.Mesh(createSculptedTorsoGeometry(0.32, 0.23, 0.60, 0.28), jacketMat);
  torsoMesh.position.y = -0.11;
  characterGroup.add(torsoMesh);

  // Sporty Raised Collar & Crisp Drawstrings
  const collarHood = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.044, 12, 24), jacketMat);
  collarHood.rotation.x = Math.PI / 2 - 0.15;
  collarHood.position.set(0, 0.18, -0.02);
  characterGroup.add(collarHood);

  const zipperLine = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.44, 0.024), cyanLedMat);
  zipperLine.position.set(0, -0.06, 0.19);
  characterGroup.add(zipperLine);

  [-1, 1].forEach((side) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 10), hoodTrimMat);
    cord.position.set(side * 0.055, 0.08, 0.195);
    characterGroup.add(cord);
  });

  // Neck
  const leoNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.112, 0.16, 20), skinMat);
  leoNeck.position.set(0, 0.24, 0);
  characterGroup.add(leoNeck);

  // Sculpted Athletic Male Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.50, 0);
  characterGroup.add(headGroup);

  const headMesh = new THREE.Mesh(createSculptedHeadGeometry(0.30, 0.85), skinMat);
  headGroup.add(headMesh);
  attachFacialAnatomy(headGroup, skinMat, 0xF43F5E, 1.02);

  // Textured Swept Quiff Hairstyle
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.314, 28, 26, 0, Math.PI * 2, 0, Math.PI * 0.50),
    hairMat
  );
  hairCrown.scale.set(1.03, 1.12, 1.03);
  hairCrown.position.set(0, 0.055, -0.045);
  hairCrown.rotation.x = -0.34;
  headGroup.add(hairCrown);

  // Swept Modern Quiff Locks
  [
    [-0.12, 0.048],
    [-0.04, 0.056],
    [0.05, 0.058],
    [0.13, 0.048],
  ].forEach(([xOff, rad], idx) => {
    headGroup.add(
      createHairLock(
        [
          [xOff * 0.7, 0.30, 0.05],
          [xOff, 0.35 + idx * 0.006, 0.16],
          [xOff * 1.1, 0.28, 0.235],
        ],
        rad,
        hairMat
      )
    );
  });

  // Padded Studio Headphones + Boom Mic
  const bandMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.335, 0.036, 16, 32, Math.PI),
    darkMetalMat
  );
  bandMesh.position.set(0, 0.06, 0);
  headGroup.add(bandMesh);

  [-1, 1].forEach((side) => {
    const pad = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.028, 14, 24), darkMetalMat);
    pad.rotation.y = Math.PI / 2;
    pad.position.set(side * 0.315, 0.02, -0.01);
    headGroup.add(pad);

    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.05, 22), darkMetalMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.342, 0.02, -0.01);
    headGroup.add(cup);

    const eqRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 10, 22), cyanLedMat);
    eqRing.rotation.y = Math.PI / 2;
    eqRing.position.set(side * 0.368, 0.02, -0.01);
    headGroup.add(eqRing);
  });

  const boomCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.00, 0.02),
    new THREE.Vector3(-0.30, -0.09, 0.18),
    new THREE.Vector3(-0.14, -0.14, 0.29),
  ]);
  const boomArm = new THREE.Mesh(new THREE.TubeGeometry(boomCurve, 16, 0.010, 8, false), darkMetalMat);
  headGroup.add(boomArm);

  const micTip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 14), cyanLedMat);
  micTip.position.set(-0.13, -0.14, 0.295);
  headGroup.add(micTip);

  // Expressive Eyes, Brows & Phonetic Mouth
  const leftEye = createSculptedEye(0x0284C7, skinColor, true, false);
  leftEye.eyeGroup.position.set(-0.105, 0.042, 0.258);
  leftEye.eyeGroup.rotation.y = -0.14;
  headGroup.add(leftEye.eyeGroup);

  const rightEye = createSculptedEye(0x0284C7, skinColor, false, false);
  rightEye.eyeGroup.position.set(0.105, 0.042, 0.258);
  rightEye.eyeGroup.rotation.y = 0.14;
  headGroup.add(rightEye.eyeGroup);

  const leftBrow = createCurvedEyebrow(0x0F172A, true, 0.012);
  leftBrow.position.set(-0.105, 0.125, 0.275);
  headGroup.add(leftBrow);

  const rightBrow = createCurvedEyebrow(0x0F172A, false, 0.012);
  rightBrow.position.set(0.105, 0.125, 0.275);
  headGroup.add(rightBrow);

  const mouthRig = createSculptedMouthRig(0x9F1239);
  mouthRig.position.set(0, -0.115, 0.272);
  headGroup.add(mouthRig);

  // Soundwave Aura Rings
  const auraRings: THREE.Mesh[] = [];
  const auraMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x38BDF8,
    emissiveIntensity: 0.8,
    transparent: true,
    opacity: 0.35,
  });
  for (let r = 0; r < 3; r++) {
    const ringGeo = new THREE.TorusGeometry(0.42 + r * 0.14, 0.016, 12, 32);
    const ringMesh = new THREE.Mesh(ringGeo, auraMat.clone());
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.set(0, 0.05, 0);
    ringMesh.visible = false;
    headGroup.add(ringMesh);
    auraRings.push(ringMesh);
  }

  // Articulated Arms & Hands
  const leftArm = createArticulatedArm('left', jacketMat, skinMat, hoodTrimMat);
  characterGroup.add(leftArm.shoulderPivot);
  const leftArmGroup = leftArm.shoulderPivot;

  const rightArm = createArticulatedArm('right', jacketMat, skinMat, hoodTrimMat);
  characterGroup.add(rightArm.shoulderPivot);
  const rightArmGroup = rightArm.shoulderPivot;

  let blinkTimer = 0;
  let isBlinking = false;

  const update = (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => {
    const breath = Math.sin(time * 2.3) * 0.020;
    characterGroup.position.y = breath;
    headGroup.rotation.y = Math.sin(time * 1.3) * 0.08;

    blinkTimer += delta;
    if (!isBlinking && blinkTimer > 3.1 + Math.random() * 2) {
      isBlinking = true;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = true;
      rightEye.eyelidMesh.visible = true;
    } else if (isBlinking && blinkTimer > 0.11) {
      isBlinking = false;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = false;
      rightEye.eyelidMesh.visible = false;
    }

    stepSpeechMouth(mouthRig, time, isSpeaking, -0.115);

    if (isSpeaking) {
      const speechVal = Math.sin(time * 26) * 0.5 + 0.5;
      micTip.scale.setScalar(1 + speechVal * 0.25);
      auraRings.forEach((ring, idx) => {
        ring.visible = true;
        const progress = (time * 3 + idx * 0.33) % 1;
        ring.scale.setScalar(0.9 + progress * 0.65);
        (ring.material as THREE.MeshStandardMaterial).opacity = (1 - progress) * 0.45;
      });
    } else {
      auraRings.forEach((ring) => (ring.visible = false));
      micTip.scale.set(1, 1, 1);
    }

    if (mood === 'celebrate' || mood === 'correct') {
      rightArmGroup.rotation.z = 0.6 + Math.sin(time * 5) * 0.2;
      leftArmGroup.rotation.z = -0.6 - Math.sin(time * 5) * 0.2;
    } else {
      rightArmGroup.rotation.z = Math.sin(time * 1.5) * 0.05;
      leftArmGroup.rotation.z = -Math.sin(time * 1.5) * 0.05;
    }

    stepParticles(particles, delta);
  };

  const dispose = () => scene.clear();

  return {
    root,
    characterGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    mouthMesh: mouthRig as unknown as THREE.Mesh,
    leftEyeMesh: leftEye.eyeGroup as unknown as THREE.Mesh,
    rightEyeMesh: rightEye.eyeGroup as unknown as THREE.Mesh,
    leftEyebrow: leftBrow,
    rightEyebrow: rightBrow,
    eyelids: [leftEye.eyelidMesh, rightEye.eyelidMesh],
    auraRings,
    particles,
    pedestal,
    update,
    dispose,
  };
}

// ============================================================================
// 3. ELENA (CONVERSATION PARTNER) - SCULPTED STYLIZED 3D RIG
// ============================================================================
function buildElenaRig(
  scene: THREE.Scene,
  profile: typeof CHARACTER_PROFILES['elena'],
  root: THREE.Group,
  characterGroup: THREE.Group,
  pedestal: THREE.Group,
  particles: THREE.Points
): RigInstance {
  const toonGrad = getToonGradientTexture(6);
  const skinColor = 0xF7D2B6;

  const skinMat = new THREE.MeshToonMaterial({ color: skinColor, gradientMap: toonGrad });
  const sweaterMat = new THREE.MeshToonMaterial({
    color: new THREE.Color(profile.accentColor),
    gradientMap: toonGrad,
  });
  const scarfMat = new THREE.MeshToonMaterial({ color: 0xFDE047, gradientMap: toonGrad });
  const hairMat = new THREE.MeshToonMaterial({ color: 0x5C3317, gradientMap: toonGrad });
  const tabletMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.2, metalness: 0.8 });
  const screenGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x0284C7,
    emissiveIntensity: 0.85,
    roughness: 0.15,
  });

  // Sculpted Ribbed Knit Sweater Torso
  const torsoMesh = new THREE.Mesh(createSculptedTorsoGeometry(0.295, 0.21, 0.60, 0.265), sweaterMat);
  torsoMesh.position.y = -0.11;
  characterGroup.add(torsoMesh);

  const elenaNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.105, 0.16, 20), skinMat);
  elenaNeck.position.set(0, 0.24, 0);
  characterGroup.add(elenaNeck);

  // Draped Knit Scarf Ring + Tail (Seated below chin cleanly)
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.052, 16, 28), scarfMat);
  scarfRing.rotation.x = Math.PI / 2 - 0.15;
  scarfRing.position.set(0, 0.16, 0.01);
  characterGroup.add(scarfRing);

  const scarfDrape = createHairLock(
    [
      [0.10, 0.15, 0.14],
      [0.13, 0.02, 0.20],
      [0.11, -0.12, 0.19],
    ],
    0.044,
    scarfMat
  );
  characterGroup.add(scarfDrape);

  // Sculpted Conversational Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.50, 0);
  headGroup.rotation.z = 0.04;
  characterGroup.add(headGroup);

  const headMesh = new THREE.Mesh(createSculptedHeadGeometry(0.295, 1.08), skinMat);
  headGroup.add(headMesh);
  attachFacialAnatomy(headGroup, skinMat, 0xFB7185, 0.92);

  // Flowing Layered Chestnut Hair Crown + Wavy Shoulder Locks
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.314, 30, 26, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hairCrown.scale.set(1.03, 1.12, 1.04);
  hairCrown.position.set(0, 0.04, -0.04);
  hairCrown.rotation.x = -0.35;
  headGroup.add(hairCrown);

  // Wavy Cheek & Shoulder-Framing Hair Waves
  [-1, 1].forEach((side) => {
    headGroup.add(
      createHairLock(
        [
          [side * 0.04, 0.30, 0.14],
          [side * 0.22, 0.22, 0.18],
          [side * 0.31, 0.03, 0.08],
          [side * 0.28, -0.18, 0.02],
          [side * 0.24, -0.34, 0.06],
        ],
        0.056,
        hairMat
      )
    );
    headGroup.add(
      createHairLock(
        [
          [side * 0.18, 0.22, -0.12],
          [side * 0.26, -0.02, -0.18],
          [side * 0.22, -0.26, -0.14],
        ],
        0.064,
        hairMat
      )
    );
  });

  // Warm Hazel-Amber Eyes + Lashes + Arched Brows + Lip-Sync Mouth
  const leftEye = createSculptedEye(0xD97706, skinColor, true, true);
  leftEye.eyeGroup.position.set(-0.105, 0.042, 0.258);
  leftEye.eyeGroup.rotation.y = -0.14;
  headGroup.add(leftEye.eyeGroup);

  const rightEye = createSculptedEye(0xD97706, skinColor, false, true);
  rightEye.eyeGroup.position.set(0.105, 0.042, 0.258);
  rightEye.eyeGroup.rotation.y = 0.14;
  headGroup.add(rightEye.eyeGroup);

  const leftBrow = createCurvedEyebrow(0x3B1D0A, true, 0.009);
  leftBrow.position.set(-0.105, 0.125, 0.275);
  headGroup.add(leftBrow);

  const rightBrow = createCurvedEyebrow(0x3B1D0A, false, 0.009);
  rightBrow.position.set(0.105, 0.125, 0.275);
  headGroup.add(rightBrow);

  const mouthRig = createSculptedMouthRig(0xE11D48);
  mouthRig.position.set(0, -0.115, 0.272);
  headGroup.add(mouthRig);

  // Articulated Arms & Hands
  const leftArm = createArticulatedArm('left', sweaterMat, skinMat);
  characterGroup.add(leftArm.shoulderPivot);
  const leftArmGroup = leftArm.shoulderPivot;

  // Holographic Dialogue Tablet held in Elena's left hand
  const tabletGroup = new THREE.Group();
  tabletGroup.position.set(0.06, 0.06, 0.08);
  tabletGroup.rotation.y = 0.35;
  tabletGroup.rotation.x = -0.35;
  leftArm.handAnchor.add(tabletGroup);

  const tabletBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.02), tabletMat);
  tabletGroup.add(tabletBase);
  const tabletScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.26), screenGlowMat);
  tabletScreen.position.set(0, 0, 0.012);
  tabletGroup.add(tabletScreen);

  const rightArm = createArticulatedArm('right', sweaterMat, skinMat);
  characterGroup.add(rightArm.shoulderPivot);
  const rightArmGroup = rightArm.shoulderPivot;

  let blinkTimer = 0;
  let isBlinking = false;

  const update = (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => {
    const breath = Math.sin(time * 2.1) * 0.018;
    characterGroup.position.y = breath;
    headGroup.rotation.x = Math.sin(time * 1.6) * 0.045;
    headGroup.rotation.y = Math.sin(time * 1.15) * 0.08;

    blinkTimer += delta;
    if (!isBlinking && blinkTimer > 2.9 + Math.random() * 2) {
      isBlinking = true;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = true;
      rightEye.eyelidMesh.visible = true;
    } else if (isBlinking && blinkTimer > 0.12) {
      isBlinking = false;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = false;
      rightEye.eyelidMesh.visible = false;
    }

    stepSpeechMouth(mouthRig, time, isSpeaking, -0.115);

    if (mood === 'celebrate' || mood === 'correct') {
      headGroup.rotation.z = Math.sin(time * 4) * 0.12;
      rightArmGroup.rotation.z = 0.55 + Math.sin(time * 5) * 0.2;
      characterGroup.position.y = breath + Math.abs(Math.sin(time * 4)) * 0.09;
    } else {
      headGroup.rotation.z = 0.04;
      rightArmGroup.rotation.x = Math.sin(time * 2.2) * 0.10;
      rightArmGroup.rotation.z = Math.sin(time * 1.5) * 0.05;
    }

    stepParticles(particles, delta);
  };

  const dispose = () => scene.clear();

  return {
    root,
    characterGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    mouthMesh: mouthRig as unknown as THREE.Mesh,
    leftEyeMesh: leftEye.eyeGroup as unknown as THREE.Mesh,
    rightEyeMesh: rightEye.eyeGroup as unknown as THREE.Mesh,
    leftEyebrow: leftBrow,
    rightEyebrow: rightBrow,
    eyelids: [leftEye.eyelidMesh, rightEye.eyelidMesh],
    accessoryMesh: tabletGroup,
    particles,
    pedestal,
    update,
    dispose,
  };
}

// ============================================================================
// 4. KAEL (SPEED & MASTERY STRATEGIST) - SCULPTED STYLIZED 3D RIG
// ============================================================================
function buildKaelRig(
  scene: THREE.Scene,
  profile: typeof CHARACTER_PROFILES['kael'],
  root: THREE.Group,
  characterGroup: THREE.Group,
  pedestal: THREE.Group,
  particles: THREE.Points
): RigInstance {
  const toonGrad = getToonGradientTexture(6);
  const skinColor = 0xF3C9AC;

  const skinMat = new THREE.MeshToonMaterial({ color: skinColor, gradientMap: toonGrad });
  const armorMat = new THREE.MeshToonMaterial({
    color: new THREE.Color(profile.accentColor),
    gradientMap: toonGrad,
  });
  const darkPlateMat = new THREE.MeshStandardMaterial({
    color: 0x1E1B4B,
    roughness: 0.25,
    metalness: 0.78,
  });
  const hairMat = new THREE.MeshToonMaterial({ color: 0x312E81, gradientMap: toonGrad });
  const hudFrameMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x0EA5E9,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.85,
  });
  const visorLensMat = new THREE.MeshStandardMaterial({
    color: 0x67E8F9,
    emissive: 0x06B6D4,
    emissiveIntensity: 0.6,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    depthWrite: false,
  });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0xC084FC, wireframe: true });

  // Sculpted Futuristic Cyber Jacket + High Structured Collar
  const torsoMesh = new THREE.Mesh(createSculptedTorsoGeometry(0.325, 0.22, 0.60, 0.28), armorMat);
  torsoMesh.position.y = -0.11;
  characterGroup.add(torsoMesh);

  const highCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.145, 0.12, 24, 1, true, Math.PI * 0.25, Math.PI * 1.5),
    darkPlateMat
  );
  highCollar.rotation.y = Math.PI;
  highCollar.position.set(0, 0.21, -0.02);
  characterGroup.add(highCollar);

  const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.068), hudFrameMat);
  chestGem.position.set(0, 0.04, 0.205);
  characterGroup.add(chestGem);

  const kaelNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.11, 0.16, 20), skinMat);
  kaelNeck.position.set(0, 0.24, 0);
  characterGroup.add(kaelNeck);

  // Sculpted Head with Visible Expressive Eyes Behind Translucent AR Glasses
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.50, 0);
  characterGroup.add(headGroup);

  const headMesh = new THREE.Mesh(createSculptedHeadGeometry(0.298, 0.90), skinMat);
  headGroup.add(headMesh);
  attachFacialAnatomy(headGroup, skinMat, 0xA855F7, 1.0);

  // Hair Crown + Dynamic Swept Cyber Locks (Not crude cones!)
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.312, 28, 24, 0, Math.PI * 2, 0, Math.PI * 0.48),
    hairMat
  );
  hairCrown.scale.set(1.03, 1.12, 1.03);
  hairCrown.position.set(0, 0.06, -0.04);
  hairCrown.rotation.x = -0.35;
  headGroup.add(hairCrown);

  [
    [-0.16, 0.045, -0.08],
    [-0.06, 0.056, -0.02],
    [0.05, 0.058, 0.02],
    [0.16, 0.045, 0.08],
  ].forEach(([x, r, tilt]) => {
    headGroup.add(
      createHairLock(
        [
          [x * 0.5, 0.28, -0.06],
          [x, 0.37, 0.08],
          [x + tilt, 0.31, 0.23],
        ],
        r,
        hairMat
      )
    );
  });

  // Expressive Violet Eyes + Arched Brows (Clearly visible!)
  const leftEye = createSculptedEye(0x7C3AED, skinColor, true, false);
  leftEye.eyeGroup.position.set(-0.105, 0.042, 0.258);
  leftEye.eyeGroup.rotation.y = -0.14;
  headGroup.add(leftEye.eyeGroup);

  const rightEye = createSculptedEye(0x7C3AED, skinColor, false, false);
  rightEye.eyeGroup.position.set(0.105, 0.042, 0.258);
  rightEye.eyeGroup.rotation.y = 0.14;
  headGroup.add(rightEye.eyeGroup);

  const leftBrow = createCurvedEyebrow(0x1E1B4B, true, 0.011);
  leftBrow.position.set(-0.105, 0.125, 0.275);
  headGroup.add(leftBrow);

  const rightBrow = createCurvedEyebrow(0x1E1B4B, false, 0.011);
  rightBrow.position.set(0.105, 0.125, 0.275);
  headGroup.add(rightBrow);

  // Sleek Translucent AR Visor Frame (Rest cleanly across bridge, NEVER hiding eyes!)
  const visorLens = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.095, 0.016), visorLensMat);
  visorLens.position.set(0, 0.045, 0.315);
  headGroup.add(visorLens);

  const visorTopRim = new THREE.Mesh(new THREE.BoxGeometry(0.395, 0.014, 0.024), hudFrameMat);
  visorTopRim.position.set(0, 0.094, 0.316);
  headGroup.add(visorTopRim);

  [-1, 1].forEach((side) => {
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.24), hudFrameMat);
    temple.position.set(side * 0.21, 0.06, 0.19);
    headGroup.add(temple);
  });

  // Phonetic Mouth
  const mouthRig = createSculptedMouthRig(0x9D174D);
  mouthRig.position.set(0, -0.115, 0.272);
  headGroup.add(mouthRig);

  // Orbiting Challenge Polyhedra
  const challengePolyhedra = new THREE.Group();
  characterGroup.add(challengePolyhedra);

  const icosahedron = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11), wireMat);
  icosahedron.position.set(-0.48, 0.16, 0.22);
  challengePolyhedra.add(icosahedron);

  const octahedron = new THREE.Mesh(new THREE.OctahedronGeometry(0.10), wireMat);
  octahedron.position.set(0.48, 0.16, 0.22);
  challengePolyhedra.add(octahedron);

  // Articulated Cyber Arms & Hands
  const leftArm = createArticulatedArm('left', armorMat, skinMat, hudFrameMat);
  characterGroup.add(leftArm.shoulderPivot);
  const leftArmGroup = leftArm.shoulderPivot;

  const rightArm = createArticulatedArm('right', armorMat, skinMat, hudFrameMat);
  characterGroup.add(rightArm.shoulderPivot);
  const rightArmGroup = rightArm.shoulderPivot;

  let blinkTimer = 0;
  let isBlinking = false;

  const update = (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => {
    characterGroup.position.y = Math.sin(time * 2.5) * 0.024;
    headGroup.rotation.y = Math.sin(time * 1.2) * 0.07;

    icosahedron.rotation.x += delta * 2.0;
    icosahedron.rotation.y += delta * 1.6;
    octahedron.rotation.y += delta * 2.3;

    hudFrameMat.emissiveIntensity = 0.8 + Math.sin(time * 4.5) * 0.3;

    blinkTimer += delta;
    if (!isBlinking && blinkTimer > 3.2 + Math.random() * 2) {
      isBlinking = true;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = true;
      rightEye.eyelidMesh.visible = true;
    } else if (isBlinking && blinkTimer > 0.11) {
      isBlinking = false;
      blinkTimer = 0;
      leftEye.eyelidMesh.visible = false;
      rightEye.eyelidMesh.visible = false;
    }

    stepSpeechMouth(mouthRig, time, isSpeaking, -0.115);

    if (mood === 'celebrate' || mood === 'correct') {
      leftArmGroup.rotation.z = -0.65 + Math.sin(time * 6) * 0.2;
      rightArmGroup.rotation.z = 0.65 - Math.sin(time * 6) * 0.2;
      characterGroup.position.y += Math.abs(Math.sin(time * 5)) * 0.10;
    } else {
      leftArmGroup.rotation.z = 0;
      rightArmGroup.rotation.z = 0;
    }

    stepParticles(particles, delta);
  };

  const dispose = () => scene.clear();

  return {
    root,
    characterGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    mouthMesh: mouthRig as unknown as THREE.Mesh,
    leftEyeMesh: leftEye.eyeGroup as unknown as THREE.Mesh,
    rightEyeMesh: rightEye.eyeGroup as unknown as THREE.Mesh,
    leftEyebrow: leftBrow,
    rightEyebrow: rightBrow,
    eyelids: [leftEye.eyelidMesh, rightEye.eyelidMesh],
    accessoryMesh: challengePolyhedra,
    particles,
    pedestal,
    update,
    dispose,
  };
}

// ============================================================================
// 5. PIP (COMPANION BOT MASCOT) - SCULPTED STYLIZED 3D ASTRO-CHIBI BOT
// ============================================================================
function buildPipRig(
  scene: THREE.Scene,
  _profile: typeof CHARACTER_PROFILES['pip'],
  root: THREE.Group,
  characterGroup: THREE.Group,
  pedestal: THREE.Group,
  particles: THREE.Points
): RigInstance {
  const toonGrad = getToonGradientTexture(6);
  const enamelMat = new THREE.MeshToonMaterial({ color: 0xF8FAFC, gradientMap: toonGrad });
  const tealTrimMat = new THREE.MeshToonMaterial({ color: 0x10B981, gradientMap: toonGrad });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xCBD5E1,
    roughness: 0.14,
    metalness: 0.85,
  });
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x0B1120,
    roughness: 0.12,
    metalness: 0.5,
  });
  const ledEyeMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x0EA5E9,
    emissiveIntensity: 1.45,
  });
  const blushLedMat = new THREE.MeshBasicMaterial({
    color: 0xFB7185,
    transparent: true,
    opacity: 0.78,
  });
  const starEyeMat = new THREE.MeshStandardMaterial({
    color: 0xFDE047,
    emissive: 0xEAB308,
    emissiveIntensity: 1.7,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0x38BDF8,
    emissive: 0x0EA5E9,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.65,
  });

  // Sculpted Chibi Teardrop Body via LatheGeometry
  const bodyPts = [
    new THREE.Vector2(0.01, -0.32),
    new THREE.Vector2(0.24, -0.30),
    new THREE.Vector2(0.32, -0.15),
    new THREE.Vector2(0.30, 0.05),
    new THREE.Vector2(0.22, 0.18),
    new THREE.Vector2(0.01, 0.20),
  ];
  const bodyGeo = new THREE.LatheGeometry(bodyPts, 32);
  const bodyMesh = new THREE.Mesh(bodyGeo, enamelMat);
  bodyMesh.position.y = 0.06;
  characterGroup.add(bodyMesh);

  // Cute Teal Collar Trim Ring + Glowing Chest Core
  const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 12, 28), tealTrimMat);
  neckRing.rotation.x = Math.PI / 2;
  neckRing.position.set(0, 0.23, 0);
  characterGroup.add(neckRing);

  const chestHeart = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 16), ledEyeMat);
  chestHeart.position.set(0, 0.02, 0.295);
  characterGroup.add(chestHeart);

  // Rounded Helmet Head Group with Big Panoramic Glass Faceplate
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.48, 0);
  characterGroup.add(headGroup);

  const headShellGeo = new THREE.SphereGeometry(0.33, 32, 28);
  headShellGeo.scale(1.08, 0.94, 0.96);
  const headShell = new THREE.Mesh(headShellGeo, enamelMat);
  headGroup.add(headShell);

  // Curved Dark Glass Face Screen
  const visorGeo = new THREE.SphereGeometry(0.312, 28, 24);
  visorGeo.scale(0.92, 0.72, 0.45);
  const visorScreen = new THREE.Mesh(visorGeo, screenMat);
  visorScreen.position.set(0, -0.01, 0.20);
  headGroup.add(visorScreen);

  // Expressive Oval Glowing OLED Eyes + White Highlights + Cheek Blushes
  const normalEyesGroup = new THREE.Group();
  headGroup.add(normalEyesGroup);

  const eyeGeo = new THREE.SphereGeometry(0.055, 18, 18);
  eyeGeo.scale(0.95, 1.32, 0.35);
  const eyeHighlightMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });

  const leftEyeMesh = new THREE.Mesh(eyeGeo, ledEyeMat);
  leftEyeMesh.position.set(-0.115, 0.02, 0.332);
  normalEyesGroup.add(leftEyeMesh);

  const rightEyeMesh = new THREE.Mesh(eyeGeo, ledEyeMat);
  rightEyeMesh.position.set(0.115, 0.02, 0.332);
  normalEyesGroup.add(rightEyeMesh);

  [-0.115, 0.115].forEach((ex) => {
    const glint = new THREE.Mesh(new THREE.CircleGeometry(0.016, 12), eyeHighlightMat);
    glint.position.set(ex + 0.015, 0.048, 0.352);
    normalEyesGroup.add(glint);

    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.028, 14), blushLedMat);
    blush.scale.set(1.4, 0.65, 1);
    blush.position.set(ex * 1.38, -0.055, 0.335);
    normalEyesGroup.add(blush);
  });

  // Star Eyes for Victory Celebrations
  const starEyesGroup = new THREE.Group();
  starEyesGroup.visible = false;
  headGroup.add(starEyesGroup);

  const leftStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.058), starEyeMat);
  leftStar.position.set(-0.115, 0.02, 0.34);
  starEyesGroup.add(leftStar);

  const rightStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.058), starEyeMat);
  rightStar.position.set(0.115, 0.02, 0.34);
  starEyesGroup.add(rightStar);

  // Curved Digital Smile Mouth
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.055, 0.012, 0),
    new THREE.Vector3(0, -0.014, 0.015),
    new THREE.Vector3(0.055, 0.012, 0),
  ]);
  const mouthMesh = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 14, 0.011, 8, false), ledEyeMat);
  mouthMesh.position.set(0, -0.085, 0.335);
  headGroup.add(mouthMesh);

  // Side Headphone Ear-Pods & Antennae
  [-1, 1].forEach((side) => {
    const earPod = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 18), tealTrimMat);
    earPod.scale.set(0.55, 1.0, 0.9);
    earPod.position.set(side * 0.355, 0.0, 0);
    headGroup.add(earPod);
  });

  const antennaRod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.18, 14), chromeMat);
  antennaRod.position.set(0, 0.37, 0);
  headGroup.add(antennaRod);

  const antennaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 18), ledEyeMat);
  antennaOrb.position.set(0, 0.47, 0);
  headGroup.add(antennaOrb);

  // Floating Expressive Stubby Arms + Hands
  const leftArm = createArticulatedArm('left', chromeMat, enamelMat, tealTrimMat);
  leftArm.shoulderPivot.position.set(-0.31, 0.11, 0);
  characterGroup.add(leftArm.shoulderPivot);
  const leftArmGroup = leftArm.shoulderPivot;

  const rightArm = createArticulatedArm('right', chromeMat, enamelMat, tealTrimMat);
  rightArm.shoulderPivot.position.set(0.31, 0.11, 0);
  characterGroup.add(rightArm.shoulderPivot);
  const rightArmGroup = rightArm.shoulderPivot;

  // Anti-Gravity Base Thruster Ring + Glow Cone
  const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 14, 28), chromeMat);
  thrusterRing.rotation.x = Math.PI / 2;
  thrusterRing.position.set(0, -0.26, 0);
  characterGroup.add(thrusterRing);

  const thrusterGlow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 20), thrusterMat);
  thrusterGlow.position.set(0, -0.40, 0);
  characterGroup.add(thrusterGlow);

  let spinAngle = 0;

  const update = (delta: number, time: number, isSpeaking: boolean, mood: CharacterMood) => {
    const hover = Math.sin(time * 2.8) * 0.055;
    characterGroup.position.y = hover + 0.05;

    thrusterGlow.scale.set(
      1 + Math.sin(time * 16) * 0.14,
      1 + Math.sin(time * 20) * 0.18,
      1 + Math.sin(time * 16) * 0.14
    );
    antennaOrb.scale.setScalar(1 + Math.sin(time * 6) * 0.14);
    chestHeart.scale.setScalar(1 + Math.sin(time * 3.5) * 0.16);

    headGroup.rotation.y = Math.sin(time * 1.4) * 0.12;
    headGroup.rotation.z = Math.sin(time * 1.1) * 0.05;

    if (isSpeaking) {
      mouthMesh.scale.x = 1 + (Math.sin(time * 22) * 0.5 + 0.5) * 0.6;
      mouthMesh.scale.y = 1 + (Math.sin(time * 22) * 0.5 + 0.5) * 1.5;
    } else {
      mouthMesh.scale.set(1, 1, 1);
    }

    if (mood === 'celebrate' || mood === 'correct') {
      normalEyesGroup.visible = false;
      starEyesGroup.visible = true;
      leftStar.rotation.z += delta * 4;
      rightStar.rotation.z += delta * 4;
      spinAngle += delta * 5.2;
      characterGroup.rotation.y = spinAngle;
      rightArmGroup.rotation.z = 0.65;
      leftArmGroup.rotation.z = -0.65;
    } else {
      normalEyesGroup.visible = true;
      starEyesGroup.visible = false;
      characterGroup.rotation.y = Math.sin(time * 1.2) * 0.14;
      rightArmGroup.rotation.z = Math.sin(time * 2.2) * 0.08;
      leftArmGroup.rotation.z = -Math.sin(time * 2.2) * 0.08;
    }

    stepParticles(particles, delta);
  };

  const dispose = () => scene.clear();

  return {
    root,
    characterGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    mouthMesh,
    leftEyeMesh,
    rightEyeMesh,
    eyelids: [],
    accessoryMesh: antennaOrb,
    particles,
    pedestal,
    update,
    dispose,
  };
}
