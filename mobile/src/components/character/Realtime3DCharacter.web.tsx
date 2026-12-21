import React, { useRef, useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, Text, Pressable } from 'react-native';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CharacterId, CharacterMood, CHARACTER_PROFILES } from './Character3DRegistry';
import { instantiateCharacterGLB } from './models/GLBAssetManager';
import { CharacterAnimationController, ExtendedCharacterState } from './models/CharacterAnimationController';
import { buildEnvironment3D, resolveEnvironmentType, setupStudioLighting, WorldEnvironmentType } from './models/Environment3DBuilder';
import { disposeObject3D } from './models/SculptedCharacterPrimitives';
import { SoundService } from '../../services/soundService';

export interface Realtime3DCharacterProps {
  character?: CharacterId;
  mood?: CharacterMood | ExtendedCharacterState;
  size?: number;
  width?: number;
  height?: number;
  interactive?: boolean;
  onPress?: () => void;
  themeMode?: 'daylight' | 'evening' | 'celebration';
  showStage?: boolean;
  environmentType?: WorldEnvironmentType;
  paused?: boolean;
  cameraPreset?: 'portrait' | 'fullBody' | 'threeQuarter';
  enableOrbit?: boolean;
  reducedMotion?: boolean;
}

/**
 * Web Platform Genuine Rigged GLB 3D Character Stage.
 * Uses Three.js WebGLRenderer, GLTFLoader SkinnedMesh characters,
 * AnimationMixer crossFadeTo blending, 3D Environments, and 360° OrbitControls.
 */
export const Realtime3DCharacter: React.FC<Realtime3DCharacterProps> = ({
  character = 'maya',
  mood = 'idle',
  size = 240,
  width,
  height,
  interactive = true,
  onPress,
  themeMode = 'daylight',
  showStage = true,
  environmentType = 'auto',
  paused = false,
  cameraPreset = 'fullBody',
  enableOrbit = true,
  reducedMotion = false,
}) => {
  const stageWidth = width ?? size;
  const stageHeight = height ?? size;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controllerRef = useRef<CharacterAnimationController | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const moodRef = useRef<ExtendedCharacterState>(mood);
  moodRef.current = mood;
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const [webGLFailed, setWebGLFailed] = useState<boolean>(false);
  const [rigMeta, setRigMeta] = useState<{ bones: number; clips: number; ready: boolean }>({
    bones: 0,
    clips: 0,
    ready: false,
  });

  useEffect(() => {
    const unsubscribe = SoundService.addSpeakingListener((speaking) => {
      isSpeakingRef.current = speaking;
    });
    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !canvasRef.current) return;

    let destroyed = false;
    let animFrame: number | null = null;
    let renderer: THREE.WebGLRenderer;
    let controls: OrbitControls | null = null;
    let controller: CharacterAnimationController | null = null;
    let env3d: ReturnType<typeof buildEnvironment3D> | null = null;
    let charRoot: THREE.Object3D | null = null;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvasRef.current,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(stageWidth, stageHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      rendererRef.current = renderer;
    } catch (err) {
      console.warn('[Realtime3DCharacter.web] WebGL initialization failed:', err);
      setWebGLFailed(true);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, stageWidth / Math.max(1, stageHeight), 0.1, 40);

    if (cameraPreset === 'portrait') {
      camera.position.set(0.15, 1.38, 1.95);
    } else if (cameraPreset === 'threeQuarter') {
      camera.position.set(1.15, 1.35, 2.75);
    } else {
      camera.position.set(0.25, 1.25, 3.15);
    }

    setupStudioLighting(scene, themeMode, true, resolveEnvironmentType(character, environmentType));

    if (showStage) {
      env3d = buildEnvironment3D(character, environmentType, themeMode);
      scene.add(env3d.group);
    }

    if (enableOrbit && interactive) {
      controls = new OrbitControls(camera, canvasRef.current);
      controls.target.set(0, cameraPreset === 'portrait' ? 1.28 : 0.92, 0);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 1.5;
      controls.maxDistance = 5.2;
      controls.maxPolarAngle = Math.PI / 2 - 0.03;
      controls.minPolarAngle = 0.25;
      controls.minAzimuthAngle = -Math.PI * 0.55;
      controls.maxAzimuthAngle = Math.PI * 0.55;
      controls.update();
    } else {
      camera.lookAt(0, cameraPreset === 'portrait' ? 1.28 : 0.92, 0);
    }

    setRigMeta({ bones: 0, clips: 0, ready: false });

    instantiateCharacterGLB(character)
      .then((instance) => {
        if (destroyed) {
          disposeObject3D(instance.root);
          return;
        }
        charRoot = instance.root;
        scene.add(instance.root);
        controller = new CharacterAnimationController(instance);
        controllerRef.current = controller;
        setRigMeta({
          bones: instance.bonesCount,
          clips: instance.animations.length,
          ready: true,
        });
      })
      .catch((err) => {
        console.warn('[Realtime3DCharacter.web] GLB load failed:', err);
        if (!destroyed) setWebGLFailed(true);
      });

    const startMs = Date.now();
    let lastMs = startMs;

    const renderLoop = () => {
      if (destroyed) return;
      const nowMs = Date.now();
      const delta = Math.min((nowMs - lastMs) / 1000, 0.08);
      const elapsedTime = (nowMs - startMs) / 1000;
      lastMs = nowMs;

      if (!pausedRef.current) {
        if (controller && !reducedMotionRef.current) {
          controller.update(delta, elapsedTime, isSpeakingRef.current, moodRef.current);
        }
        if (env3d && !reducedMotionRef.current) {
          env3d.update(elapsedTime, isSpeakingRef.current);
        }
        if (controls) {
          controls.update();
        }
        renderer.render(scene, camera);
      }

      animFrame = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    return () => {
      destroyed = true;
      if (animFrame !== null) cancelAnimationFrame(animFrame);
      if (controls) controls.dispose();
      if (controller) controller.dispose();
      if (env3d) env3d.dispose();
      if (charRoot) disposeObject3D(charRoot);
      scene.clear();
      renderer.dispose();
      rendererRef.current = null;
      controllerRef.current = null;
    };
  }, [character, themeMode, stageWidth, stageHeight, showStage, environmentType, cameraPreset, enableOrbit, interactive]);

  const handlePress = useCallback(() => {
    if (interactive && onPress) onPress();
  }, [interactive, onPress]);

  const profile = CHARACTER_PROFILES[character] || CHARACTER_PROFILES.maya;

  return (
    <View
      style={[styles.container, { width: stageWidth, height: stageHeight }]}
      accessibilityRole="image"
      accessibilityLabel={`Interactive 3D character ${profile.name} (${rigMeta.bones} bones, ${rigMeta.clips} clips)`}
    >
      {!webGLFailed ? (
        <canvas
          ref={canvasRef}
          onClick={handlePress}
          data-testid="realtime-3d-canvas"
          data-character={character}
          data-bones={rigMeta.bones}
          data-clips={rigMeta.clips}
          data-ready={rigMeta.ready ? 'true' : 'false'}
          style={{
            width: stageWidth,
            height: stageHeight,
            display: 'block',
            cursor: enableOrbit && interactive ? 'grab' : interactive ? 'pointer' : 'default',
            touchAction: 'none',
          }}
        />
      ) : (
        <Pressable onPress={handlePress} style={[styles.fallbackBox, { width: stageWidth, height: stageHeight }]}>
          <Text style={styles.fallbackTitle}>{profile.name}</Text>
          <Text style={styles.fallbackSub}>3D WebGL Unavailable</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  fallbackBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 16,
  },
  fallbackTitle: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 16,
  },
  fallbackSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 4,
  },
});
