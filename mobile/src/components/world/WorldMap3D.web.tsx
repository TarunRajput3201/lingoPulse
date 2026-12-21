import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MapPin, Lock, Check, Sparkles, Compass } from 'lucide-react-native';
import { disposeObject3D } from '../character/models/SculptedCharacterPrimitives';
import { COLORS } from '../../constants/theme';

export interface WorldDestination {
  id: string;
  name: string;
  startUnit: number;
  endUnit: number;
  themeColor: number;
  hexColor: string;
  status: 'completed' | 'active' | 'unlocked' | 'locked';
  completedLessons: number;
  totalLessons: number;
}

export interface WorldMap3DProps {
  width: number;
  height?: number;
  destinations: WorldDestination[];
  selectedDestinationId?: string;
  onSelectDestination: (dest: WorldDestination) => void;
  onEnterDestination?: (dest: WorldDestination) => void;
}

const DEST_POSITIONS: [number, number, number][] = [
  [-6.5, 0, 2.2],
  [-3.9, 0, -1.5],
  [-1.2, 0, 1.8],
  [1.5, 0, -1.6],
  [4.1, 0, 1.6],
  [6.8, 0, -1.4],
];

function buildDestinationLandmark(index: number, colorHex: number, status: WorldDestination['status']): THREE.Group {
  const group = new THREE.Group();
  const isLocked = status === 'locked';
  const baseColor = isLocked ? 0x64748b : colorHex;
  const mat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45, metalness: 0.2 });
  const roofMat = new THREE.MeshStandardMaterial({
    color: status === 'completed' ? 0xf59e0b : isLocked ? 0x475569 : 0xffffff,
    roughness: 0.35,
  });

  // Island pedestal
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(1.12, 1.25, 0.32, 24),
    new THREE.MeshStandardMaterial({ color: isLocked ? 0x475569 : 0x22c55e, roughness: 0.75 })
  );
  island.position.y = 0.16;
  island.receiveShadow = true;
  island.castShadow = true;
  group.add(island);

  // Distinct 3D architecture per world destination
  if (index === 0) {
    // Beginner Village cottage
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.8), mat);
    body.position.y = 0.67;
    body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.55, 4), roofMat);
    roof.position.y = 1.28;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(body, roof);
  } else if (index === 1) {
    // Vocabulary District twin market stalls
    const hall = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 0.75), mat);
    hall.position.y = 0.74;
    hall.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
    dome.position.y = 1.17;
    group.add(hall, dome);
  } else if (index === 2) {
    // Conversation Café rotunda
    const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.8, 16), mat);
    rotunda.position.y = 0.72;
    rotunda.castShadow = true;
    const awning = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.36, 16), roofMat);
    awning.position.y = 1.28;
    group.add(rotunda, awning);
  } else if (index === 3) {
    // Grammar Academy clocktower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.35, 0.68), mat);
    tower.position.y = 0.99;
    tower.castShadow = true;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.55, 4), roofMat);
    spire.position.y = 1.92;
    spire.rotation.y = Math.PI / 4;
    group.add(tower, spire);
  } else if (index === 4) {
    // Pronunciation Studio broadcast dome + rings
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.65, 0.7, 18), mat);
    base.position.y = 0.67;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 10), roofMat);
    mast.position.y = 1.42;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 10, 24), roofMat);
    halo.position.y = 1.45;
    halo.rotation.x = Math.PI / 3;
    group.add(base, mast, halo);
  } else {
    // Travel & Mastery grand arch + monument
    for (const s of [-0.42, 0.42]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 0.25), mat);
      col.position.set(s, 0.92, 0);
      col.castShadow = true;
      group.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.34), roofMat);
    lintel.position.y = 1.62;
    group.add(lintel);
  }

  // Active / Completed / Locked 3D floating indicator
  if (status === 'active') {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.28, 0.05, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.75 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.35;
    ring.name = 'ActivePulseRing';
    group.add(ring);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.65 })
    );
    beacon.position.y = 2.35;
    beacon.name = 'FloatingBeacon';
    group.add(beacon);
  } else if (status === 'completed') {
    const trophy = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.5 })
    );
    trophy.position.y = 2.25;
    trophy.name = 'FloatingBeacon';
    group.add(trophy);
  }

  return group;
}

export const WorldMap3D: React.FC<WorldMap3DProps> = ({
  width,
  height = 290,
  destinations,
  selectedDestinationId,
  onSelectDestination,
  onEnterDestination,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [worldReady, setWorldReady] = useState(false);
  const targetCamLookRef = useRef<THREE.Vector3>(new THREE.Vector3(-3.0, 0.6, 0));
  const targetCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3(-3.0, 5.2, 8.8));
  const onSelectRef = useRef(onSelectDestination);
  onSelectRef.current = onSelectDestination;

  const activeDest =
    destinations.find((d) => d.id === selectedDestinationId) ||
    destinations.find((d) => d.status === 'active') ||
    destinations[0];

  useEffect(() => {
    const idx = destinations.findIndex((d) => d.id === activeDest?.id);
    const pos = DEST_POSITIONS[Math.max(0, idx)] || DEST_POSITIONS[0];
    targetCamLookRef.current.set(pos[0], 0.8, pos[2]);
    targetCamPosRef.current.set(pos[0] * 0.75, 4.8, pos[2] + 7.2);
  }, [activeDest?.id, destinations]);

  useEffect(() => {
    if (typeof window === 'undefined' || !canvasRef.current) return;
    let destroyed = false;
    let animId: number | null = null;

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbae6fd);
    scene.fog = new THREE.FogExp2(0xbae6fd, 0.032);

    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 60);
    camera.position.copy(targetCamPosRef.current);

    const controls = new OrbitControls(camera, canvasRef.current);
    controls.target.copy(targetCamLookRef.current);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.12;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 4.5;
    controls.maxDistance = 16;

    // Studio & Sun lighting
    const sun = new THREE.DirectionalLight(0xfffbeb, 1.5);
    sun.position.set(6, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    scene.add(sun);
    scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x15803d, 0.85));

    // Ocean / Valley Ground Plane
    const valley = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 32),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.1 })
    );
    valley.rotation.x = -Math.PI / 2;
    valley.position.y = -0.05;
    valley.receiveShadow = true;
    scene.add(valley);

    // Connecting 3D Curve Bridge across all 6 destinations
    const curvePoints = DEST_POSITIONS.map((p) => new THREE.Vector3(p[0], 0.18, p[2]));
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const bridgeGeo = new THREE.TubeGeometry(curve, 64, 0.16, 10, false);
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.22,
      roughness: 0.4,
    });
    const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridge.receiveShadow = true;
    scene.add(bridge);

    // Build all 6 interactive 3D destination islands
    const destGroups: { group: THREE.Group; dest: WorldDestination }[] = [];
    destinations.forEach((dest, i) => {
      const pos = DEST_POSITIONS[i] || [i * 2.5, 0, 0];
      const landmark = buildDestinationLandmark(i, dest.themeColor, dest.status);
      landmark.position.set(pos[0], pos[1], pos[2]);
      landmark.userData = { destId: dest.id };
      scene.add(landmark);
      destGroups.push({ group: landmark, dest });
    });

    // Raycaster for direct 3D click selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 8 || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(
        destGroups.map((d) => d.group),
        true
      );
      if (hits.length > 0) {
        let cur: THREE.Object3D | null = hits[0].object;
        while (cur && !cur.userData?.destId) {
          cur = cur.parent;
        }
        const hitDest = destinations.find((d) => d.id === cur?.userData?.destId);
        if (hitDest) onSelectRef.current(hitDest);
      }
    };

    const canvasEl = canvasRef.current;
    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('pointerup', onPointerUp);

    const startMs = Date.now();
    const animate = () => {
      if (destroyed) return;
      const t = (Date.now() - startMs) / 1000;

      // Smooth camera fly-to target destination
      controls.target.lerp(targetCamLookRef.current, 0.06);
      controls.update();

      for (const { group } of destGroups) {
        const beacon = group.getObjectByName('FloatingBeacon');
        if (beacon) {
          beacon.rotation.y = t * 1.6;
          beacon.position.y = 2.28 + Math.sin(t * 2.5) * 0.14;
        }
        const pulse = group.getObjectByName('ActivePulseRing');
        if (pulse) {
          const s = 1 + Math.sin(t * 3) * 0.08;
          pulse.scale.set(s, s, 1);
        }
      }

      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    };

    setWorldReady(true);
    animate();

    return () => {
      destroyed = true;
      if (animId !== null) cancelAnimationFrame(animId);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      destGroups.forEach((d) => disposeObject3D(d.group));
      disposeObject3D(valley);
      disposeObject3D(bridge);
      scene.clear();
      renderer.dispose();
    };
  }, [width, height, destinations]);

  return (
    <View style={[styles.wrapper, { width }]}>
      <View style={styles.topBar}>
        <View style={styles.badge}>
          <Compass size={13} color={COLORS.secondaryDark} />
          <Text style={styles.badgeText}>3D Learning World • Tap Island or Drag</Text>
        </View>
        {activeDest && (
          <Text style={styles.unitRangeText}>
            Units {activeDest.startUnit}–{activeDest.endUnit}
          </Text>
        )}
      </View>

      <View style={[styles.canvasBox, { width, height }]}>
        <canvas
          ref={canvasRef}
          data-testid="world-map-3d-canvas"
          data-ready={worldReady ? 'true' : 'false'}
          data-destinations={destinations.length}
          style={{
            width,
            height,
            display: 'block',
            cursor: 'grab',
            touchAction: 'none',
            borderRadius: 18,
          }}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.destRow}>
        {destinations.map((dest) => {
          const selected = dest.id === activeDest?.id;
          return (
            <Pressable
              key={dest.id}
              onPress={() => onSelectDestination(dest)}
              style={[
                styles.destChip,
                selected && { backgroundColor: dest.hexColor, borderColor: dest.hexColor },
              ]}
            >
              {dest.status === 'completed' ? (
                <Check size={12} color={selected ? '#FFFFFF' : '#16A34A'} />
              ) : dest.status === 'locked' ? (
                <Lock size={12} color={selected ? '#FFFFFF' : '#64748B'} />
              ) : (
                <MapPin size={12} color={selected ? '#FFFFFF' : dest.hexColor} />
              )}
              <Text style={[styles.destChipText, selected && { color: '#FFFFFF' }]}>
                {dest.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {activeDest && onEnterDestination && (
        <Pressable
          onPress={() => onEnterDestination(activeDest)}
          style={[styles.enterBtn, { backgroundColor: activeDest.hexColor }]}
        >
          <Sparkles size={15} color="#FFFFFF" />
          <Text style={styles.enterBtnText}>
            {activeDest.status === 'locked'
              ? `Preview ${activeDest.name} (Units ${activeDest.startUnit}–${activeDest.endUnit})`
              : `Jump to ${activeDest.name} • Unit ${activeDest.startUnit} →`}
          </Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.secondaryDark,
  },
  unitRangeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
  },
  canvasBox: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#BAE6FD',
  },
  destRow: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: 10,
    paddingBottom: 6,
  },
  destChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  destChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1E293B',
  },
  enterBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
  },
  enterBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
});
