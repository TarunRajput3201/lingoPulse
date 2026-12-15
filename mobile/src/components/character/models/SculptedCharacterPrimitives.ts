import * as THREE from 'three';

/**
 * Pure Uint8Array DataTexture utilities & sculpted anatomical geometries.
 * Automatically uses pure multi-layer geometry + PBR MeshStandardMaterial on native expo-gl
 * (avoiding WebGL2 texStorage2D / NPOT DataTexture driver crashes) while preserving
 * radial DataTexture irises & 6-band toon shading on WebGL browsers.
 */

const isBrowserWebGL =
  typeof document !== 'undefined' &&
  typeof (globalThis as any).nativeCallSyncHook === 'undefined' &&
  typeof (globalThis as any).__EXGLContexts === 'undefined';

const toonGradientCache = new Map<number, THREE.DataTexture>();
const irisTextureCache = new Map<number, THREE.DataTexture>();

export function getToonGradientTexture(bands = 6): THREE.DataTexture {
  if (toonGradientCache.has(bands)) {
    return toonGradientCache.get(bands)!;
  }
  const data = new Uint8Array(bands * 4);
  for (let i = 0; i < bands; i++) {
    // Keep shadow bands warm & bright (172..255) so facial contours never render muddy grey
    const shade = Math.round(172 + (i / (bands - 1)) * 83);
    data[i * 4] = shade;
    data[i * 4 + 1] = Math.round(shade * 0.99);
    data[i * 4 + 2] = Math.round(shade * 0.98);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, bands, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  toonGradientCache.set(bands, tex);
  return tex;
}

/**
 * Creates crisp stylized character material:
 * - Web: 6-band MeshToonMaterial cel shading
 * - Native (expo-gl): warm PBR MeshStandardMaterial with zero DataTexture uploads
 */
export function createStylizedMaterial(
  color: THREE.ColorRepresentation,
  options: { roughness?: number; metalness?: number; emissiveIntensity?: number } = {}
): THREE.Material {
  if (isBrowserWebGL) {
    return new THREE.MeshToonMaterial({
      color,
      gradientMap: getToonGradientTexture(6),
    });
  }
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.45,
    metalness: options.metalness ?? 0.04,
    emissive: color,
    emissiveIntensity: options.emissiveIntensity ?? 0.08,
  });
}

/**
 * Recursively disposes geometries and materials without touching shared WebGL caches.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    const obj = child as THREE.Mesh;
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    const mat = (obj as any).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m?.dispose?.());
    } else if (mat && typeof mat.dispose === 'function') {
      mat.dispose();
    }
  });
}

export function createIrisDataTexture(irisHex: number): THREE.DataTexture {
  if (irisTextureCache.has(irisHex)) {
    return irisTextureCache.get(irisHex)!;
  }
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const c = new THREE.Color(irisHex);
  const rBase = Math.round(c.r * 255);
  const gBase = Math.round(c.g * 255);
  const bBase = Math.round(c.b * 255);

  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half + 0.5) / half;
      const dy = (y - half + 0.5) / half;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const ray = 0.86 + 0.14 * Math.sin(angle * 18);

      let r = rBase;
      let g = gBase;
      let b = bBase;

      if (dist < 0.42) {
        // Deep pupil core
        r = 12;
        g = 18;
        b = 32;
      } else if (dist > 0.84) {
        // Dark limbal outer iris ring
        r = Math.round(rBase * 0.35);
        g = Math.round(gBase * 0.35);
        b = Math.round(bBase * 0.35);
      } else {
        // Radial gradient + bright lower crescent glow
        const lum = (0.75 + 0.35 * (1 - Math.abs(dist - 0.62) * 2)) * ray;
        const lowerHighlight = dy > 0.15 ? 1.25 : 0.92;
        r = Math.min(255, Math.round(rBase * lum * lowerHighlight));
        g = Math.min(255, Math.round(gBase * lum * lowerHighlight));
        b = Math.min(255, Math.round(bBase * lum * lowerHighlight));
      }

      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  irisTextureCache.set(irisHex, tex);
  return tex;
}

/**
 * Anatomically sculpted stylized head topology:
 * tapered chin & jawline, warm cheekbone fullness, and gentle orbital hollows.
 */
export function createSculptedHeadGeometry(radius = 0.30, jawSlimness = 1.0): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 44, 36);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / radius; // -1 (chin base) to +1 (crown)
    const nx = x / radius;
    const nz = z / radius;

    // Gentle vertical head proportion
    y *= 1.12;

    // Jaw & Chin Taper (lower half slims horizontally toward chin)
    if (ny < -0.05) {
      const t = Math.min(1, (-ny - 0.05) / 0.95);
      const jawFactor = 1 - t * 0.28 * jawSlimness;
      x *= jawFactor;
      if (nz > 0) {
        // Soft forward chin definition
        z += radius * 0.06 * Math.pow(t, 1.3) * Math.max(0, 1 - Math.abs(nx) * 1.6);
      }
      // Slight under-chin tuck in back
      if (nz < 0) {
        z *= 1 - t * 0.18;
      }
    }

    // Cheekbone fullness (warm mid-face lift)
    if (ny > -0.35 && ny < 0.15 && nz > 0.25) {
      const cheekBell = Math.exp(-Math.pow((ny + 0.12) / 0.22, 2)) * Math.exp(-Math.pow((Math.abs(nx) - 0.45) / 0.28, 2));
      z += radius * 0.055 * cheekBell;
      x += Math.sign(nx) * radius * 0.03 * cheekBell;
    }

    // Gentle orbital socket recess so eyes nest cleanly without harsh shadows
    if (ny > -0.05 && ny < 0.30 && nz > 0.55) {
      const leftSocket = Math.exp(-Math.pow((nx + 0.35) / 0.24, 2) - Math.pow((ny - 0.12) / 0.20, 2));
      const rightSocket = Math.exp(-Math.pow((nx - 0.35) / 0.24, 2) - Math.pow((ny - 0.12) / 0.20, 2));
      const recess = Math.max(leftSocket, rightSocket);
      z -= radius * 0.018 * recess;
    }

    // Back of cranium rounded fullness
    if (nz < -0.2 && ny > 0) {
      z -= radius * 0.045 * Math.sin(Math.min(1, ny) * Math.PI * 0.7);
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Tailored anatomical upper-torso LatheGeometry (waist -> ribcage -> rounded shoulders -> collar neck).
 */
export function createSculptedTorsoGeometry(
  shoulderWidth = 0.31,
  waistWidth = 0.21,
  height = 0.60,
  chestCurve = 0.27
): THREE.BufferGeometry {
  const halfH = height / 2;
  const pts = [
    new THREE.Vector2(0.01, -halfH - 0.02),
    new THREE.Vector2(waistWidth * 1.06, -halfH),
    new THREE.Vector2(waistWidth, -halfH * 0.55),
    new THREE.Vector2(waistWidth * 1.02, -halfH * 0.18),
    new THREE.Vector2(chestCurve, halfH * 0.22),
    new THREE.Vector2(shoulderWidth, halfH * 0.58),
    new THREE.Vector2(shoulderWidth * 0.88, halfH * 0.82),
    new THREE.Vector2(0.145, halfH * 0.96),
    new THREE.Vector2(0.11, halfH),
    new THREE.Vector2(0.01, halfH * 0.96),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  // Subtle Z flattening for realistic torso front-to-back depth
  geo.scale(1.0, 1.0, 0.72);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds sculpted nose + ears + soft cheek blushes mounted neatly on the head.
 */
export function attachFacialAnatomy(
  headGroup: THREE.Group,
  skinMat: THREE.Material,
  blushHex = 0xF472B6,
  noseScale = 1.0
): void {
  // 1. Sculpted Nose Bridge & Tip
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, 0.005, 0.285);

  const bridgeGeo = new THREE.CapsuleGeometry(0.016 * noseScale, 0.042 * noseScale, 8, 12);
  const bridge = new THREE.Mesh(bridgeGeo, skinMat);
  bridge.rotation.x = -0.35;
  bridge.position.set(0, 0.012, 0.004);
  noseGroup.add(bridge);

  const tipGeo = new THREE.SphereGeometry(0.024 * noseScale, 16, 16);
  const tip = new THREE.Mesh(tipGeo, skinMat);
  tip.scale.set(1.1, 0.85, 1.05);
  tip.position.set(0, -0.012, 0.016);
  noseGroup.add(tip);
  headGroup.add(noseGroup);

  // 2. Sculpted Left & Right Ears
  const earGeo = new THREE.SphereGeometry(0.056, 16, 16);
  earGeo.scale(0.42, 1.18, 0.68);
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: 0xE29578,
    roughness: 0.65,
  });

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.295, -0.01, -0.02);
    ear.rotation.y = side * -0.25;
    ear.rotation.z = side * -0.08;
    headGroup.add(ear);

    const earHollow = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 12), earInnerMat);
    earHollow.scale.set(0.3, 0.9, 0.5);
    earHollow.position.set(side * 0.298, -0.01, -0.01);
    headGroup.add(earHollow);
  });

  // 3. Soft Cheek Rosy Blush Highlight
  const blushMat = new THREE.MeshBasicMaterial({
    color: blushHex,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const blushGeo = new THREE.CircleGeometry(0.048, 20);
  [-1, 1].forEach((side) => {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.25, 0.72, 1);
    blush.position.set(side * 0.155, -0.048, 0.256);
    blush.rotation.y = side * 0.44;
    blush.rotation.x = 0.08;
    headGroup.add(blush);
  });
}

/**
 * High-fidelity sculpted 3D Eye with radial DataTexture iris, lashes, brow fold, and dual catchlights.
 */
export function createSculptedEye(
  irisColorHex: number,
  skinColorHex: number,
  isLeft: boolean,
  hasLashes = true
): {
  eyeGroup: THREE.Group;
  scleraMesh: THREE.Mesh;
  irisMesh: THREE.Mesh;
  eyelidMesh: THREE.Mesh;
} {
  const eyeGroup = new THREE.Group();

  // 1. Almond Sclera Globe
  const scleraGeo = new THREE.SphereGeometry(0.064, 24, 24);
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    roughness: 0.12,
    metalness: 0.04,
  });
  const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat);
  scleraMesh.scale.set(1.04, 1.12, 0.56);
  eyeGroup.add(scleraMesh);

  // 2. Crisp Layered Iris & Pupil (DataTexture on Web, pure multi-ring geometry on Native expo-gl)
  const irisGroup = new THREE.Group();
  irisGroup.position.set(0, 0, 0.038);
  eyeGroup.add(irisGroup);

  let irisMesh: THREE.Mesh;
  if (isBrowserWebGL) {
    const irisTex = createIrisDataTexture(irisColorHex);
    const irisMat = new THREE.MeshBasicMaterial({ map: irisTex });
    irisMesh = new THREE.Mesh(new THREE.CircleGeometry(0.042, 28), irisMat);
    irisGroup.add(irisMesh);
  } else {
    const limbalColor = new THREE.Color(irisColorHex).multiplyScalar(0.38);
    const innerColor = new THREE.Color(irisColorHex).lerp(new THREE.Color(0xffffff), 0.22);

    irisMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.042, 24),
      new THREE.MeshBasicMaterial({ color: limbalColor })
    );
    irisGroup.add(irisMesh);

    const midIris = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 24),
      new THREE.MeshBasicMaterial({ color: irisColorHex })
    );
    midIris.position.z = 0.001;
    irisGroup.add(midIris);

    const brightIris = new THREE.Mesh(
      new THREE.CircleGeometry(0.028, 22),
      new THREE.MeshBasicMaterial({ color: innerColor })
    );
    brightIris.position.set(0, -0.002, 0.002);
    irisGroup.add(brightIris);

    const pupil = new THREE.Mesh(
      new THREE.CircleGeometry(0.0175, 20),
      new THREE.MeshBasicMaterial({ color: 0x0c1220 })
    );
    pupil.position.z = 0.003;
    irisGroup.add(pupil);
  }

  // Specular Catchlights
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
  const mainCatch = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 14), catchMat);
  mainCatch.position.set(isLeft ? 0.015 : -0.015, 0.015, 0.004);
  irisGroup.add(mainCatch);

  const secCatch = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 10), catchMat);
  secCatch.position.set(isLeft ? -0.012 : 0.012, -0.013, 0.004);
  irisGroup.add(secCatch);

  // 3. Curved Upper Eyelash Arc (gives realistic eye framing)
  if (hasLashes) {
    const dir = isLeft ? 1 : -1;
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.062 * dir, 0.012, 0.012),
      new THREE.Vector3(-0.028 * dir, 0.056, 0.032),
      new THREE.Vector3(0.025 * dir, 0.058, 0.032),
      new THREE.Vector3(0.066 * dir, 0.022, 0.014),
    ]);
    const lashGeo = new THREE.TubeGeometry(lashCurve, 16, 0.0072, 8, false);
    const lashMat = new THREE.MeshStandardMaterial({ color: 0x1E1B18, roughness: 0.4 });
    const lash = new THREE.Mesh(lashGeo, lashMat);
    eyeGroup.add(lash);
  }

  // 4. Blinking Eyelid Dome
  const eyelidGeo = new THREE.SphereGeometry(0.068, 20, 20, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const eyelidMat = new THREE.MeshStandardMaterial({
    color: skinColorHex,
    roughness: 0.45,
  });
  const eyelidMesh = new THREE.Mesh(eyelidGeo, eyelidMat);
  eyelidMesh.scale.set(1.06, 1.12, 0.62);
  eyelidMesh.rotation.x = -Math.PI / 2;
  eyelidMesh.visible = false;
  eyeGroup.add(eyelidMesh);

  return { eyeGroup, scleraMesh, irisMesh, eyelidMesh };
}

/**
 * Arched curved 3D Eyebrow using CatmullRomCurve3.
 */
export function createCurvedEyebrow(colorHex: number, isLeft: boolean, thickness = 0.010): THREE.Mesh {
  const dir = isLeft ? 1 : -1;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.044 * dir, -0.006, 0),
    new THREE.Vector3(0, 0.012, 0.012),
    new THREE.Vector3(0.045 * dir, -0.004, -0.004),
  ]);
  const geo = new THREE.TubeGeometry(curve, 14, thickness, 8, false);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35 });
  return new THREE.Mesh(geo, mat);
}

/**
 * Sculpted Phonetic Mouth Rig:
 * Cupid's bow upper lip, full lower lip, oral cavity, and subtle ivory teeth arc.
 */
export function createSculptedMouthRig(lipColorHex = 0xBE123C): THREE.Group {
  const mouthGroup = new THREE.Group();

  const lipMat = new THREE.MeshStandardMaterial({
    color: lipColorHex,
    roughness: 0.30,
    metalness: 0.03,
  });

  // Gentle Warm Smile Upper Lip (upturned corners, natural resting silhouette)
  const upperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.048, 0.008, -0.008),
    new THREE.Vector3(-0.018, 0.003, 0.006),
    new THREE.Vector3(0, 0.001, 0.008),
    new THREE.Vector3(0.018, 0.003, 0.006),
    new THREE.Vector3(0.048, 0.008, -0.008),
  ]);
  const upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperCurve, 18, 0.0062, 8, false), lipMat);
  mouthGroup.add(upperLip);

  // Soft Lower Smile Lip Arc
  const lowerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.044, 0.006, -0.006),
    new THREE.Vector3(-0.018, -0.007, 0.005),
    new THREE.Vector3(0, -0.009, 0.006),
    new THREE.Vector3(0.018, -0.007, 0.005),
    new THREE.Vector3(0.044, 0.006, -0.006),
  ]);
  const lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 18, 0.0065, 8, false), lipMat);
  mouthGroup.add(lowerLip);

  // Subtle recessed oral cavity (becomes visible cleanly when scale.y expands during speech)
  const cavityGeo = new THREE.SphereGeometry(0.026, 14, 10);
  cavityGeo.scale(1.2, 0.28, 0.25);
  const cavityMat = new THREE.MeshBasicMaterial({ color: 0x4C0519 });
  const cavity = new THREE.Mesh(cavityGeo, cavityMat);
  cavity.position.set(0, -0.002, -0.004);
  mouthGroup.add(cavity);

  return mouthGroup;
}

/**
 * Helper to create curved sculpted hair lock ribbons along CatmullRomCurve3.
 */
export function createHairLock(
  points: [number, number, number][],
  radius: number,
  mat: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, 18, radius, 10, false);
  return new THREE.Mesh(geo, mat);
}

/**
 * Builds articulated upper-arm -> elbow -> forearm -> sculpted palm + thumb!
 */
export function createArticulatedArm(
  side: 'left' | 'right',
  sleeveMat: THREE.Material,
  skinMat: THREE.Material,
  cuffMat?: THREE.Material
): {
  shoulderPivot: THREE.Group;
  handAnchor: THREE.Group;
} {
  const dir = side === 'left' ? -1 : 1;
  const shoulderPivot = new THREE.Group();
  shoulderPivot.position.set(dir * 0.255, 0.115, 0);

  // Smooth Rounded Shoulder Blending Joint
  const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 16), sleeveMat);
  shoulderCap.scale.set(0.88, 0.88, 0.85);
  shoulderPivot.add(shoulderCap);

  // Upper Arm
  const upperGeo = new THREE.CylinderGeometry(0.064, 0.056, 0.23, 18);
  const upper = new THREE.Mesh(upperGeo, sleeveMat);
  upper.position.set(dir * 0.035, -0.105, 0.01);
  upper.rotation.z = dir * -0.16;
  shoulderPivot.add(upper);

  // Forearm angled comfortably forward
  const foreGeo = new THREE.CylinderGeometry(0.054, 0.045, 0.21, 18);
  const forearm = new THREE.Mesh(foreGeo, sleeveMat);
  forearm.position.set(dir * 0.058, -0.25, 0.075);
  forearm.rotation.x = -0.54;
  forearm.rotation.z = dir * -0.06;
  shoulderPivot.add(forearm);

  // Optional Wrist Cuff Trim
  if (cuffMat) {
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.012, 10, 20), cuffMat);
    cuff.rotation.x = Math.PI / 2 - 0.58;
    cuff.position.set(dir * 0.062, -0.34, 0.145);
    shoulderPivot.add(cuff);
  }

  // Hand & Thumb Anchor
  const handAnchor = new THREE.Group();
  handAnchor.position.set(dir * 0.065, -0.37, 0.175);
  shoulderPivot.add(handAnchor);

  const palmGeo = new THREE.SphereGeometry(0.052, 16, 16);
  palmGeo.scale(0.85, 1.08, 0.68);
  const palm = new THREE.Mesh(palmGeo, skinMat);
  handAnchor.add(palm);

  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.026, 6, 10), skinMat);
  thumb.position.set(-dir * 0.036, 0.015, 0.022);
  thumb.rotation.z = dir * 0.55;
  handAnchor.add(thumb);

  return { shoulderPivot, handAnchor };
}
