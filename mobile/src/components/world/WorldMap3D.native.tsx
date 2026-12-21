import React, { useRef, useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, PanResponder } from 'react-native';
import { GLView, ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
import { MapPin, Lock, Check, Sparkles, Compass } from 'lucide-react-native';
import { disposeObject3D } from '../character/models/SculptedCharacterPrimitives';
import { COLORS } from '../../constants/theme';
import type { WorldDestination, WorldMap3DProps } from './WorldMap3D.web';

export type { WorldDestination, WorldMap3DProps };

const DEST_POSITIONS: [number, number, number][] = [
  [-6.5, 0, 2.2],
  [-3.9, 0, -1.5],
  [-1.2, 0, 1.8],
  [1.5, 0, -1.6],
  [4.1, 0, 1.6],
  [6.8, 0, -1.4],
];

export const WorldMap3D: React.FC<WorldMap3DProps> = ({
  width,
  height = 290,
  destinations,
  selectedDestinationId,
  onSelectDestination,
  onEnterDestination,
}) => {
  const [glReady, setGlReady] = useState(false);
  const isDestroyedRef = useRef(false);
  const animRef = useRef<number | null>(null);
  const targetLookRef = useRef(new THREE.Vector3(-3.0, 0.8, 0));
  const panOffsetX = useRef(0);

  const activeDest =
    destinations.find((d) => d.id === selectedDestinationId) ||
    destinations.find((d) => d.status === 'active') ||
    destinations[0];

  useEffect(() => {
    const idx = destinations.findIndex((d) => d.id === activeDest?.id);
    const pos = DEST_POSITIONS[Math.max(0, idx)] || DEST_POSITIONS[0];
    targetLookRef.current.set(pos[0], 0.8, pos[2]);
    panOffsetX.current = 0;
  }, [activeDest?.id, destinations]);

  useEffect(() => {
    isDestroyedRef.current = false;
    return () => {
      isDestroyedRef.current = true;
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => {
        panOffsetX.current = Math.max(-6, Math.min(6, -g.dx * 0.025));
      },
    })
  ).current;

  const onContextCreate = useCallback(
    async (gl: ExpoWebGLRenderingContext) => {
      if (isDestroyedRef.current) return;
      const w = gl.drawingBufferWidth || width;
      const h = gl.drawingBufferHeight || height;

      const renderer = new THREE.WebGLRenderer({
        canvas: { width: w, height: h, style: {}, addEventListener: () => {}, removeEventListener: () => {} } as any,
        context: gl as any,
      });
      renderer.setSize(w, h, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xbae6fd);
      scene.fog = new THREE.FogExp2(0xbae6fd, 0.032);

      const camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.1, 60);
      scene.add(new THREE.DirectionalLight(0xfffbeb, 1.4).translateX(6).translateY(12).translateZ(8));
      scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x15803d, 0.9));

      const valley = new THREE.Mesh(
        new THREE.PlaneGeometry(50, 32),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 })
      );
      valley.rotation.x = -Math.PI / 2;
      valley.position.y = -0.05;
      scene.add(valley);

      const curve = new THREE.CatmullRomCurve3(DEST_POSITIONS.map((p) => new THREE.Vector3(p[0], 0.18, p[2])));
      const bridge = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 48, 0.16, 8, false),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.25 })
      );
      scene.add(bridge);

      const landmarks: THREE.Group[] = [];
      destinations.forEach((dest, i) => {
        const g = new THREE.Group();
        const pos = DEST_POSITIONS[i] || [i * 2.5, 0, 0];
        const isLocked = dest.status === 'locked';
        const island = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.22, 0.32, 20),
          new THREE.MeshStandardMaterial({ color: isLocked ? 0x475569 : 0x22c55e })
        );
        island.position.y = 0.16;
        const tower = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.95 + (i % 3) * 0.25, 0.85),
          new THREE.MeshStandardMaterial({ color: isLocked ? 0x64748b : dest.themeColor })
        );
        tower.position.y = 0.78;
        g.add(island, tower);
        g.position.set(pos[0], pos[1], pos[2]);
        scene.add(g);
        landmarks.push(g);
      });

      const curLook = targetLookRef.current.clone();
      const renderLoop = () => {
        if (isDestroyedRef.current) return;
        const desiredLook = new THREE.Vector3(
          targetLookRef.current.x + panOffsetX.current,
          0.8,
          targetLookRef.current.z
        );
        curLook.lerp(desiredLook, 0.08);
        camera.position.set(curLook.x * 0.8, 4.9, curLook.z + 7.4);
        camera.lookAt(curLook);
        renderer.render(scene, camera);
        gl.endFrameEXP();
        setGlReady(true);
        animRef.current = requestAnimationFrame(renderLoop);
      };
      animRef.current = requestAnimationFrame(renderLoop);

      return () => {
        landmarks.forEach((l) => disposeObject3D(l));
        disposeObject3D(valley);
        disposeObject3D(bridge);
        scene.clear();
        renderer.dispose();
      };
    },
    [width, height, destinations]
  );

  return (
    <View style={[styles.wrapper, { width }]}>
      <View style={styles.topBar}>
        <View style={styles.badge}>
          <Compass size={13} color={COLORS.secondaryDark} />
          <Text style={styles.badgeText}>3D Learning World • Drag to Explore</Text>
        </View>
        {activeDest && (
          <Text style={styles.unitRangeText}>
            Units {activeDest.startUnit}–{activeDest.endUnit}
          </Text>
        )}
      </View>

      <View style={[styles.canvasBox, { width, height }]} {...panResponder.panHandlers}>
        <GLView style={{ width, height }} onContextCreate={onContextCreate} />
        {!glReady && <View style={StyleSheet.absoluteFill} />}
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
              <Text style={[styles.destChipText, selected && { color: '#FFFFFF' }]}>{dest.name}</Text>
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
            Jump to {activeDest.name} • Unit {activeDest.startUnit} →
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
