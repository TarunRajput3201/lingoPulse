import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  PanResponder,
  Text,
  ActivityIndicator,
} from 'react-native';
import { GLView, ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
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
 * Native Android & iOS Genuine Hardware-Accelerated Rigged GLB 3D Stage.
 * Powered by Three.js, GLTFLoader, SkeletonUtils, AnimationMixer, and expo-gl.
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

  const [glReady, setGlReady] = useState<boolean>(false);
  const [glFailed, setGlFailed] = useState<boolean>(false);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controllerRef = useRef<CharacterAnimationController | null>(null);
  const envRef = useRef<ReturnType<typeof buildEnvironment3D> | null>(null);
  const charRootRef = useRef<THREE.Object3D | null>(null);

  const animFrameRef = useRef<number | null>(null);
  const renderLoopRef = useRef<(() => void) | null>(null);
  const glAspectRef = useRef<number>(stageWidth / Math.max(1, stageHeight));
  const isSpeakingRef = useRef<boolean>(false);
  const isDestroyedRef = useRef<boolean>(false);
  const swapTokenRef = useRef<number>(0);

  const moodRef = useRef<ExtendedCharacterState>(mood);
  moodRef.current = mood;
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  // 360° spherical camera orbit angles
  const targetAzimuth = useRef<number>(0.15);
  const targetPolar = useRef<number>(1.38);
  const curAzimuth = useRef<number>(0.15);
  const curPolar = useRef<number>(1.38);
  const orbitRadius = cameraPreset === 'portrait' ? 1.98 : 3.15;
  const targetY = cameraPreset === 'portrait' ? 1.28 : 0.92;

  useEffect(() => {
    if (!paused && renderLoopRef.current && animFrameRef.current === null && !isDestroyedRef.current) {
      animFrameRef.current = requestAnimationFrame(renderLoopRef.current);
    }
  }, [paused]);

  const loadActiveSceneContent = useCallback(
    async (
      scene: THREE.Scene,
      nextChar: CharacterId,
      nextTheme: 'daylight' | 'evening' | 'celebration',
      nextStage: boolean,
      nextEnv: WorldEnvironmentType
    ) => {
      const token = ++swapTokenRef.current;

      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      if (envRef.current) {
        scene.remove(envRef.current.group);
        envRef.current.dispose();
        envRef.current = null;
      }
      if (charRootRef.current) {
        scene.remove(charRootRef.current);
        disposeObject3D(charRootRef.current);
        charRootRef.current = null;
      }

      if (nextStage) {
        const builtEnv = buildEnvironment3D(nextChar, nextEnv, nextTheme);
        envRef.current = builtEnv;
        scene.add(builtEnv.group);
      }

      try {
        const instance = await instantiateCharacterGLB(nextChar);
        if (isDestroyedRef.current || token !== swapTokenRef.current) {
          disposeObject3D(instance.root);
          return;
        }
        charRootRef.current = instance.root;
        scene.add(instance.root);
        controllerRef.current = new CharacterAnimationController(instance);
      } catch (err) {
        console.warn('[Realtime3DCharacter.native] GLB load failed:', err);
        if (!isDestroyedRef.current) setGlFailed(true);
      }
    },
    []
  );

  useEffect(() => {
    if (!sceneRef.current || !rendererRef.current || isDestroyedRef.current) return;
    loadActiveSceneContent(sceneRef.current, character, themeMode, showStage, environmentType);
  }, [character, themeMode, showStage, environmentType, loadActiveSceneContent]);

  useEffect(() => {
    const unsubscribe = SoundService.addSpeakingListener((speaking) => {
      isSpeakingRef.current = speaking;
    });
    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    isDestroyedRef.current = false;
    return () => {
      isDestroyedRef.current = true;
      swapTokenRef.current++;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      if (envRef.current) {
        envRef.current.dispose();
        envRef.current = null;
      }
      if (charRootRef.current) {
        disposeObject3D(charRootRef.current);
        charRootRef.current = null;
      }
      if (sceneRef.current) {
        sceneRef.current.clear();
        sceneRef.current = null;
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    };
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => interactive && enableOrbit,
      onMoveShouldSetPanResponder: (_, g) =>
        interactive && enableOrbit && (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4),
      onPanResponderMove: (_, gestureState) => {
        if (!enableOrbit) return;
        targetAzimuth.current = Math.max(-Math.PI, Math.min(Math.PI, gestureState.dx * 0.015));
        targetPolar.current = Math.max(0.55, Math.min(1.52, 1.38 - gestureState.dy * 0.006));
      },
    })
  ).current;

  const handlePress = useCallback(() => {
    if (interactive && onPress) onPress();
  }, [interactive, onPress]);

  const onContextCreate = useCallback(
    async (gl: ExpoWebGLRenderingContext) => {
      if (isDestroyedRef.current) return;

      try {
        const bufferWidth = gl.drawingBufferWidth || stageWidth;
        const bufferHeight = gl.drawingBufferHeight || stageHeight;

        const renderer = new THREE.WebGLRenderer({
          canvas: {
            width: bufferWidth,
            height: bufferHeight,
            style: {},
            addEventListener: () => {},
            removeEventListener: () => {},
            clientHeight: bufferHeight,
            clientWidth: bufferWidth,
          } as any,
          context: gl as any,
          alpha: true,
        });

        renderer.setSize(bufferWidth, bufferHeight, false);
        renderer.setClearColor(0x000000, 0);
        renderer.shadowMap.enabled = false;
        renderer.toneMapping = THREE.NoToneMapping;
        rendererRef.current = renderer;

        const aspect = bufferWidth / Math.max(1, bufferHeight);
        glAspectRef.current = aspect;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 40);
        sceneRef.current = scene;
        cameraRef.current = camera;

        setupStudioLighting(scene, themeMode, false, resolveEnvironmentType(character, environmentType));
        await loadActiveSceneContent(scene, character, themeMode, showStage, environmentType);

        const startMs = Date.now();
        let lastMs = startMs;
        let firstFrameShown = false;

        const isExglContextAlive = () => {
          if (isDestroyedRef.current) return false;
          const ctxMap = (globalThis as any).__EXGLContexts;
          const ctxId = (gl as any)?.contextId;
          if (ctxMap && ctxId !== undefined && ctxId !== null) {
            return Boolean(ctxMap[String(ctxId)]);
          }
          return true;
        };

        const renderLoop = () => {
          if (!isExglContextAlive() || pausedRef.current) {
            animFrameRef.current = null;
            return;
          }

          try {
            const nowMs = Date.now();
            const delta = Math.min((nowMs - lastMs) / 1000, 0.08);
            const elapsedTime = (nowMs - startMs) / 1000;
            lastMs = nowMs;

            curAzimuth.current += (targetAzimuth.current - curAzimuth.current) * 0.12;
            curPolar.current += (targetPolar.current - curPolar.current) * 0.12;

            camera.position.x = orbitRadius * Math.sin(curPolar.current) * Math.sin(curAzimuth.current);
            camera.position.y = targetY + orbitRadius * Math.cos(curPolar.current);
            camera.position.z = orbitRadius * Math.sin(curPolar.current) * Math.cos(curAzimuth.current);
            camera.lookAt(0, targetY, 0);

            if (controllerRef.current && !reducedMotionRef.current) {
              controllerRef.current.update(delta, elapsedTime, isSpeakingRef.current, moodRef.current);
            }
            if (envRef.current && !reducedMotionRef.current) {
              envRef.current.update(elapsedTime, isSpeakingRef.current);
            }

            if (!isExglContextAlive()) {
              animFrameRef.current = null;
              return;
            }
            renderer.render(scene, camera);
            if (!isExglContextAlive()) {
              animFrameRef.current = null;
              return;
            }
            gl.endFrameEXP();

            if (!firstFrameShown) {
              firstFrameShown = true;
              setGlReady(true);
            }

            if (isExglContextAlive() && !pausedRef.current) {
              animFrameRef.current = requestAnimationFrame(renderLoop);
            } else {
              animFrameRef.current = null;
            }
          } catch (frameErr) {
            console.warn('[Realtime3DCharacter.native] Frame error:', frameErr);
            animFrameRef.current = null;
            setGlFailed(true);
          }
        };

        renderLoopRef.current = renderLoop;
        if (!pausedRef.current) {
          animFrameRef.current = requestAnimationFrame(renderLoop);
        }
      } catch (err) {
        console.warn('[Realtime3DCharacter.native] GL init error:', err);
        setGlFailed(true);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stageWidth, stageHeight]
  );

  const profile = CHARACTER_PROFILES[character] || CHARACTER_PROFILES.maya;

  return (
    <View
      style={[styles.container, { width: stageWidth, height: stageHeight }]}
      {...panResponder.panHandlers}
      accessibilityRole="image"
      accessibilityLabel={`Interactive 3D character ${profile.name}`}
    >
      {!glFailed ? (
        <GLView
          key="persistent-native-glview"
          style={{ width: stageWidth, height: stageHeight }}
          onContextCreate={onContextCreate}
        />
      ) : (
        <Pressable onPress={handlePress} style={[styles.fallbackOverlay, { width: stageWidth, height: stageHeight }]}>
          <Text style={styles.fallbackTitle}>{profile.name}</Text>
          <Text style={styles.fallbackSub}>3D Stage Unavailable</Text>
        </Pressable>
      )}

      {!glReady && !glFailed && (
        <View pointerEvents="none" style={styles.loadingOverlay}>
          <ActivityIndicator size="small" color={profile.accentColor} />
        </View>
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
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackOverlay: {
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
