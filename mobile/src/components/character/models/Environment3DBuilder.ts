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
  enableShadows: boolean,
  environmentType: Exclude<WorldEnvironmentType, 'auto'> = 'classroom'
): void {
  const envLighting = ENVIRONMENT_3D[themeMode] || ENVIRONMENT_3D.daylight;

  const skyPalette: Record<Exclude<WorldEnvironmentType, 'auto'>, number> = {
    classroom: themeMode === 'evening' ? 0x0f172a : 0xdbeafe,
    studio: themeMode === 'evening' ? 0x090d16 : 0x1e293b,
    cafe: themeMode === 'evening' ? 0x1c1917 : 0xfef3c7,
    airport: themeMode === 'evening' ? 0x0f172a : 0xe0f2fe,
    city: themeMode === 'evening' ? 0x0f172a : 0xbae6fd,
    challenge: themeMode === 'evening' ? 0x1e1b4b : 0x312e81,
  };
  const bgHex = skyPalette[environmentType] || 0xdbeafe;
  scene.background = new THREE.Color(bgHex);
  scene.fog = new THREE.FogExp2(bgHex, 0.055);

  const keyLight = new THREE.DirectionalLight(envLighting.keyLight.color, envLighting.keyLight.intensity * 1.45);
  keyLight.position.set(3.2, 5.2, 3.8);
  keyLight.castShadow = enableShadows;
  if (enableShadows) {
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.bias = -0.0006;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(envLighting.fillLight.color, envLighting.fillLight.intensity * 1.15);
  fillLight.position.set(-3.4, 2.8, 2.4);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(envLighting.rimLight.color, envLighting.rimLight.intensity * 1.4);
  rimLight.position.set(0.4, 3.4, -3.6);
  scene.add(rimLight);

  const hemiLight = new THREE.HemisphereLight(
    envLighting.skyColor,
    envLighting.groundColor,
    envLighting.ambientLight.intensity * 1.35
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

  const groundColors: Record<Exclude<WorldEnvironmentType, 'auto'>, number> = {
    classroom: isDark ? 0x1e293b : 0xcbd5e1,
    studio: isDark ? 0x0f172a : 0x1e293b,
    cafe: isDark ? 0x292524 : 0xfde68a,
    airport: isDark ? 0x0f172a : 0xbae6fd,
    city: isDark ? 0x1e293b : 0x94a3b8,
    challenge: isDark ? 0x1e1b4b : 0x312e81,
  };

  // Full horizon terrain floor so the character exists inside a continuous 3D world
  const horizonFloor = new THREE.Mesh(
    new THREE.CircleGeometry(18, 48),
    new THREE.MeshStandardMaterial({
      color: groundColors[resolvedType],
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  horizonFloor.rotation.x = -Math.PI / 2;
  horizonFloor.position.y = -0.02;
  horizonFloor.receiveShadow = true;
  group.add(horizonFloor);

  // Raised circular architectural stage deck under character
  const stageDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 1.85, 0.06, 40),
    new THREE.MeshStandardMaterial({
      color: resolvedType === 'studio' || resolvedType === 'challenge' ? 0x334155 : 0xf8fafc,
      roughness: 0.55,
      metalness: 0.12,
    })
  );
  stageDeck.position.y = -0.025;
  stageDeck.receiveShadow = true;
  group.add(stageDeck);

  // Subtle glowing accent ring around the character's standing spot
  const ringMat = new THREE.MeshStandardMaterial({
    color: profile.accentColor,
    emissive: profile.accentColor,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.4,
  });
  const stageRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.022, 12, 48), ringMat);
  stageRing.rotation.x = Math.PI / 2;
  stageRing.position.y = 0.01;
  group.add(stageRing);

  const animatedProps: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: profile.accentColor,
    emissive: profile.accentColor,
    emissiveIntensity: 0.28,
    roughness: 0.35,
  });

  if (resolvedType === 'classroom') {
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.35, 0.08), woodMat);
    boardFrame.position.set(0, 1.35, -1.65);
    boardFrame.castShadow = true;
    boardFrame.receiveShadow = true;
    group.add(boardFrame);

    const boardFace = new THREE.Mesh(
      new THREE.BoxGeometry(2.28, 1.15, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.85 })
    );
    boardFace.position.set(0, 1.35, -1.64);
    group.add(boardFace);

    const podium = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.92, 0.45), woodMat);
    podium.position.set(-1.15, 0.46, -0.55);
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    const book1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.06, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
    );
    book1.position.set(-1.15, 0.95, -0.55);
    book1.castShadow = true;
    group.add(book1);

    // Bookshelf on right for depth
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.45, 0.32), woodMat);
    shelf.position.set(1.25, 0.725, -1.05);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    group.add(shelf);
  } else if (resolvedType === 'studio') {
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 2.0, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    backWall.position.set(0, 1.0, -1.75);
    backWall.receiveShadow = true;
    group.add(backWall);

    for (const side of [-1, 1]) {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.15, 14), darkMetalMat);
      stand.position.set(side * 1.18, 0.575, -0.85);
      stand.castShadow = true;
      group.add(stand);

      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 18), accentMat);
      orb.position.set(side * 1.18, 1.32, -0.85);
      group.add(orb);
      animatedProps.push({ obj: orb, baseY: 1.32, phase: side });
    }
  } else if (resolvedType === 'cafe') {
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 24), woodMat);
    tableTop.position.set(1.08, 0.78, -0.45);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    group.add(tableTop);

    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.78, 14), darkMetalMat);
    tableLeg.position.set(1.08, 0.39, -0.45);
    tableLeg.castShadow = true;
    group.add(tableLeg);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.05, 0.11, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 })
    );
    cup.position.set(1.08, 0.86, -0.45);
    group.add(cup);

    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.22, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.55 })
    );
    awning.position.set(0, 1.95, -1.4);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    group.add(awning);

    for (const side of [-1, 1]) {
      const awningPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.95, 12), darkMetalMat);
      awningPost.position.set(side * 1.12, 0.975, -1.4);
      awningPost.castShadow = true;
      group.add(awningPost);
    }
  } else if (resolvedType === 'airport' || resolvedType === 'city') {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 12), darkMetalMat);
    post.position.set(-1.12, 0.95, -0.75);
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

    // Stylized 3D tree on right for outdoor depth
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 10), woodMat);
    trunk.position.set(1.35, 0.45, -1.25);
    trunk.castShadow = true;
    const foliage = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.75 })
    );
    foliage.position.set(1.35, 1.15, -1.25);
    foliage.castShadow = true;
    group.add(trunk, foliage);
  } else {
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.65, 0.2), darkMetalMat);
      pillar.position.set(side * 1.18, 0.82, -0.95);
      pillar.castShadow = true;
      group.add(pillar);

      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), accentMat);
      crystal.position.set(side * 1.18, 1.88, -0.95);
      group.add(crystal);
      animatedProps.push({ obj: crystal, baseY: 1.88, phase: side * 1.5 });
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
