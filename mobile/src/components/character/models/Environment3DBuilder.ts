import * as THREE from 'three';
import { CharacterId, CHARACTER_PROFILES } from '../Character3DRegistry';
import { ENVIRONMENT_3D } from '../../../constants/theme';
import { disposeObject3D } from './SculptedCharacterPrimitives';

export type WorldEnvironmentType =
  | 'classroom'
  | 'studio'
  | 'cafe'
  | 'airport'
  | 'city'
  | 'challenge'
  | 'auto';

export interface BuiltEnvironment3D {
  group: THREE.Group;
  resolvedType: Exclude<WorldEnvironmentType, 'auto'>;
  update: (elapsedTime: number, isSpeaking: boolean) => void;
  dispose: () => void;
}

export function resolveEnvironmentType(
  characterId: CharacterId,
  requested: WorldEnvironmentType
): Exclude<WorldEnvironmentType, 'auto'> {
  if (requested !== 'auto') return requested;
  switch (characterId) {
    case 'maya':
      return 'classroom';
    case 'leo':
      return 'studio';
    case 'elena':
      return 'cafe';
    case 'kael':
      return 'challenge';
    case 'pip':
    default:
      return 'studio';
  }
}

export function setupStudioLighting(
  scene: THREE.Scene,
  themeMode: 'daylight' | 'evening' | 'celebration',
  enableShadows: boolean
): void {
  const envLighting = ENVIRONMENT_3D[themeMode] || ENVIRONMENT_3D.daylight;

  const keyLight = new THREE.DirectionalLight(envLighting.keyLight.color, envLighting.keyLight.intensity * 1.2);
  keyLight.position.set(2.8, 4.5, 3.2);
  keyLight.castShadow = enableShadows;
  if (enableShadows) {
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 15;
    keyLight.shadow.camera.left = -3;
    keyLight.shadow.camera.right = 3;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.bias = -0.0006;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(envLighting.fillLight.color, envLighting.fillLight.intensity * 0.95);
  fillLight.position.set(-3.0, 2.5, 2.0);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(envLighting.rimLight.color, envLighting.rimLight.intensity * 1.25);
  rimLight.position.set(0.5, 3.2, -3.4);
  scene.add(rimLight);

  const hemiLight = new THREE.HemisphereLight(
    envLighting.skyColor,
    envLighting.groundColor,
    envLighting.ambientLight.intensity * 1.15
  );
  scene.add(hemiLight);
}

export function buildEnvironment3D(
  characterId: CharacterId,
  environmentType: WorldEnvironmentType = 'auto',
  themeMode: 'daylight' | 'evening' | 'celebration' = 'daylight'
): BuiltEnvironment3D {
  const resolvedType = resolveEnvironmentType(characterId, environmentType);
  const profile = CHARACTER_PROFILES[characterId] || CHARACTER_PROFILES.maya;
  const isDark = themeMode === 'evening';
  const group = new THREE.Group();
  group.name = `Environment_${resolvedType}`;

  const floorColors: Record<Exclude<WorldEnvironmentType, 'auto'>, number> = {
    classroom: isDark ? 0x1e293b : 0xe2e8f0,
    studio: isDark ? 0x111827 : 0xdbeafe,
    cafe: isDark ? 0x292524 : 0xfef3c7,
    airport: isDark ? 0x0f172a : 0xe0f2fe,
    city: isDark ? 0x1e293b : 0xf1f5f9,
    challenge: isDark ? 0x1e1b4b : 0xede9fe,
  };

  // Grounded circular floor + subtle outer stage ring so character feet sit firmly on solid geometry
  const floorMat = new THREE.MeshStandardMaterial({
    color: floorColors[resolvedType],
    roughness: 0.78,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.75, 0.14, 48), floorMat);
  floor.position.y = -0.07;
  floor.receiveShadow = true;
  group.add(floor);

  // Subtle accent ring around the character's standing spot
  const ringMat = new THREE.MeshStandardMaterial({
    color: profile.accentColor,
    emissive: profile.accentColor,
    emissiveIntensity: 0.2,
    roughness: 0.4,
    metalness: 0.35,
  });
  const stageRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.022, 12, 48), ringMat);
  stageRing.rotation.x = Math.PI / 2;
  stageRing.position.y = 0.008;
  group.add(stageRing);

  const animatedProps: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: profile.accentColor,
    emissive: profile.accentColor,
    emissiveIntensity: 0.18,
    roughness: 0.35,
  });

  if (resolvedType === 'classroom') {
    // Chalkboard wall behind character + teacher podium on left
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.35, 0.08), woodMat);
    boardFrame.position.set(0, 1.35, -1.55);
    boardFrame.castShadow = true;
    boardFrame.receiveShadow = true;
    group.add(boardFrame);

    const boardFace = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.15, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.85 })
    );
    boardFace.position.set(0, 1.35, -1.54);
    group.add(boardFace);

    // Podium + stacked books on right
    const podium = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.92, 0.45), woodMat);
    podium.position.set(-1.15, 0.46, -0.55);
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    const book1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.06, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 })
    );
    book1.position.set(-1.15, 0.95, -0.55);
    group.add(book1);
  } else if (resolvedType === 'studio') {
    // Acoustic backdrop + twin glowing equalizer pillars
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.9, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    backWall.position.set(0, 0.95, -1.65);
    backWall.receiveShadow = true;
    group.add(backWall);

    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 14), darkMetalMat);
      stand.position.set(side * 1.15, 0.55, -0.85);
      stand.castShadow = true;
      group.add(stand);

      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 18), accentMat);
      orb.position.set(side * 1.15, 1.25, -0.85);
      group.add(orb);
      animatedProps.push({ obj: orb, baseY: 1.25, phase: side });
    }
  } else if (resolvedType === 'cafe') {
    // Bistro round table + warm café backdrop + espresso cup prop
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 24), woodMat);
    tableTop.position.set(1.05, 0.78, -0.45);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    group.add(tableTop);

    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.78, 14), darkMetalMat);
    tableLeg.position.set(1.05, 0.39, -0.45);
    tableLeg.castShadow = true;
    group.add(tableLeg);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.05, 0.11, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 })
    );
    cup.position.set(1.05, 0.86, -0.45);
    group.add(cup);

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.22, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.6 })
    );
    awning.position.set(0, 1.95, -1.35);
    awning.rotation.x = 0.22;
    group.add(awning);

    for (const side of [-1, 1]) {
      const awningPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.95, 12), darkMetalMat);
      awningPost.position.set(side * 1.12, 0.975, -1.35);
      awningPost.castShadow = true;
      group.add(awningPost);
    }
  } else if (resolvedType === 'airport' || resolvedType === 'city') {
    // Departure / street signpost + luggage / lamp
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 12), darkMetalMat);
    post.position.set(-1.1, 0.95, -0.75);
    post.castShadow = true;
    group.add(post);

    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.06), accentMat);
    sign.position.set(-0.85, 1.65, -0.75);
    sign.castShadow = true;
    group.add(sign);

    const suitcase = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.56, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 })
    );
    suitcase.position.set(1.05, 0.28, -0.55);
    suitcase.castShadow = true;
    group.add(suitcase);
  } else {
    // Challenge arena: twin angled light pillars
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.65, 0.18), darkMetalMat);
      pillar.position.set(side * 1.18, 0.82, -0.95);
      pillar.castShadow = true;
      group.add(pillar);

      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
      crystal.position.set(side * 1.18, 1.85, -0.95);
      group.add(crystal);
      animatedProps.push({ obj: crystal, baseY: 1.85, phase: side * 1.5 });
    }
  }

  return {
    group,
    resolvedType,
    update: (elapsedTime: number, isSpeaking: boolean) => {
      stageRing.rotation.z = elapsedTime * (isSpeaking ? 1.2 : 0.3);
      for (const prop of animatedProps) {
        prop.obj.position.y = prop.baseY + Math.sin(elapsedTime * 2.0 + prop.phase) * 0.05;
        prop.obj.rotation.y = elapsedTime * 0.8;
      }
    },
    dispose: () => {
      disposeObject3D(group);
    },
  };
}
