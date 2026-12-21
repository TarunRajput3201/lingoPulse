import * as THREE from 'three';
import { CharacterMood } from '../Character3DRegistry';
import { InstantiatedGLBCharacter } from './GLBAssetManager';

export type ExtendedCharacterState =
  | CharacterMood
  | 'walking'
  | 'talking'
  | 'listening'
  | 'nodding'
  | 'pointing'
  | 'explaining'
  | 'celebrating'
  | 'confused'
  | 'surprised'
  | 'sad'
  | 'happy'
  | 'wave'
  | 'correct'
  | 'incorrect'
  | 'intro'
  | 'complete';

const CLIP_CANDIDATES: Record<string, string[]> = {
  idle: ['Idle', 'idle', 'Standing'],
  walking: ['Walking', 'walk', 'Walk'],
  talking: ['Yes', 'agree', 'Idle', 'idle'],
  speaking: ['Yes', 'agree', 'Idle', 'idle'],
  listening: ['Idle', 'idle', 'Standing'],
  nodding: ['Yes', 'agree', 'Idle', 'idle'],
  pointing: ['Wave', 'agree', 'Idle', 'idle'],
  explaining: ['Yes', 'agree', 'Wave', 'Idle', 'idle'],
  celebrating: ['Dance', 'ThumbsUp', 'Jump', 'agree', 'Run', 'run'],
  celebrate: ['Dance', 'ThumbsUp', 'Jump', 'agree', 'Run', 'run'],
  happy: ['ThumbsUp', 'Wave', 'agree', 'Idle', 'idle'],
  encouraging: ['ThumbsUp', 'Wave', 'agree', 'Idle', 'idle'],
  thinking: ['sneak_pose', 'Sitting', 'Idle', 'idle'],
  confused: ['No', 'headShake', 'Idle', 'idle'],
  surprised: ['Jump', 'Standing', 'agree', 'Idle', 'idle'],
  correct: ['ThumbsUp', 'Dance', 'agree', 'Run', 'Idle', 'idle'],
  incorrect: ['No', 'headShake', 'sad_pose', 'Sad', 'Idle', 'idle'],
  wrong: ['No', 'headShake', 'sad_pose', 'Sad', 'Idle', 'idle'],
  sad: ['Sad', 'sad_pose', 'No', 'headShake', 'Idle', 'idle'],
  wave: ['Wave', 'ThumbsUp', 'agree', 'Idle', 'idle'],
  intro: ['Wave', 'ThumbsUp', 'agree', 'Idle', 'idle'],
  complete: ['Dance', 'ThumbsUp', 'Jump', 'agree', 'Run'],
};

const ONE_SHOT_STATES = new Set<string>([
  'wave',
  'intro',
  'nodding',
  'surprised',
  'correct',
  'incorrect',
  'confused',
]);

export class CharacterAnimationController {
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private activeState: string = 'idle';
  private character: InstantiatedGLBCharacter;
  private nextBlinkAt = 2.4;
  private blinkTimer = 0;

  constructor(character: InstantiatedGLBCharacter) {
    this.character = character;
    this.mixer = new THREE.AnimationMixer(character.modelRoot);

    for (const clip of character.animations) {
      const action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
    }

    // Start cleanly in idle
    const initialClip = this.resolveClipName('idle');
    if (initialClip) {
      const action = this.actions.get(initialClip)!;
      action.reset().setEffectiveWeight(1).play();
      this.activeAction = action;
    }
  }

  private resolveClipName(state: string): string | null {
    const candidates = CLIP_CANDIDATES[state] || CLIP_CANDIDATES.idle;
    for (const name of candidates) {
      if (this.actions.has(name)) return name;
    }
    const first = this.actions.keys().next();
    return first.done ? null : first.value;
  }

  public setState(state: ExtendedCharacterState, fadeDuration = 0.28): void {
    if (state === this.activeState) return;
    this.activeState = state;

    const targetClip = this.resolveClipName(state);
    if (!targetClip) return;
    const nextAction = this.actions.get(targetClip);
    if (!nextAction || nextAction === this.activeAction) return;

    nextAction.reset();
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);

    if (ONE_SHOT_STATES.has(state)) {
      nextAction.setLoop(THREE.LoopRepeat, 2);
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
    }

    nextAction.play();
    if (this.activeAction) {
      this.activeAction.crossFadeTo(nextAction, fadeDuration, true);
    }
    this.activeAction = nextAction;
  }

  public getAvailableClipNames(): string[] {
    return Array.from(this.actions.keys());
  }

  public update(delta: number, elapsedTime: number, isSpeaking: boolean, state: ExtendedCharacterState): void {
    const targetState: ExtendedCharacterState = isSpeaking && state === 'idle' ? 'talking' : state;
    if (targetState !== this.activeState) {
      this.setState(targetState);
    }

    this.mixer.update(delta);

    const { facial } = this.character;

    // 1. Morph-target facial expressions (RobotExpressive.glb: Angry, Surprised, Sad)
    if (facial.isMorphDriven) {
      for (const mesh of facial.morphMeshes) {
        const dict = mesh.morphTargetDictionary;
        const inf = mesh.morphTargetInfluences;
        if (!dict || !inf) continue;

        const targetSurprised =
          targetState === 'surprised' || targetState === 'celebrate' || targetState === 'celebrating' || targetState === 'complete'
            ? 0.75
            : targetState === 'thinking' || targetState === 'listening'
            ? 0.25
            : isSpeaking
            ? 0.15 + Math.abs(Math.sin(elapsedTime * 11)) * 0.28
            : 0;
        const targetSad = targetState === 'incorrect' || targetState === 'wrong' || targetState === 'sad' ? 0.85 : 0;
        const targetAngry = targetState === 'confused' ? 0.35 : 0;

        if (dict.Surprised !== undefined) {
          inf[dict.Surprised] = THREE.MathUtils.lerp(inf[dict.Surprised], targetSurprised, 0.2);
        }
        if (dict.Sad !== undefined) {
          inf[dict.Sad] = THREE.MathUtils.lerp(inf[dict.Sad], targetSad, 0.2);
        }
        if (dict.Angry !== undefined) {
          inf[dict.Angry] = THREE.MathUtils.lerp(inf[dict.Angry], targetAngry, 0.2);
        }
      }
    }

    // 2. Bone-parented facial eyes/brows/mouth rig (Xbot & Soldier)
    if (!facial.isMorphDriven) {
      this.blinkTimer += delta;
      let blinkClosed = 0.05;
      if (this.blinkTimer >= this.nextBlinkAt) {
        const phase = (this.blinkTimer - this.nextBlinkAt) / 0.16;
        if (phase < 1) {
          blinkClosed = 0.05 + Math.sin(phase * Math.PI) * 0.95;
        } else {
          this.blinkTimer = 0;
          this.nextBlinkAt = 2.2 + (Math.sin(elapsedTime * 3.1) + 1) * 1.1;
        }
      }
      for (const lid of facial.eyelids) {
        lid.scale.y = blinkClosed;
      }

      // Subtle gaze tracking
      for (const pupil of facial.pupils) {
        pupil.position.x = THREE.MathUtils.lerp(
          pupil.position.x,
          (pupil.position.x >= 0 ? 0.032 : -0.032) + Math.sin(elapsedTime * 0.9) * 0.003,
          0.15
        );
      }

      // Eyebrow expression
      const browTilt =
        targetState === 'incorrect' || targetState === 'wrong' || targetState === 'sad' || targetState === 'confused'
          ? 0.22
          : targetState === 'surprised' || targetState === 'celebrating' || targetState === 'celebrate' || targetState === 'correct'
          ? -0.15
          : 0;
      facial.eyebrows.forEach((brow, idx) => {
        const side = idx === 0 ? -1 : 1;
        brow.rotation.z = THREE.MathUtils.lerp(brow.rotation.z, side * browTilt, 0.15);
      });

      // Phoneme-like mouth articulation during speech + smile curve on praise
      if (facial.mouthMesh) {
        let mouthOpen = 0.32;
        if (isSpeaking) {
          const syllable = Math.abs(Math.sin(elapsedTime * 13.5)) * 0.55 + Math.abs(Math.sin(elapsedTime * 7.2)) * 0.35;
          mouthOpen = 0.35 + syllable * 1.25;
        } else if (
          targetState === 'celebrating' ||
          targetState === 'celebrate' ||
          targetState === 'correct' ||
          targetState === 'happy' ||
          targetState === 'encouraging'
        ) {
          mouthOpen = 0.72;
        }
        facial.mouthMesh.scale.x = THREE.MathUtils.lerp(facial.mouthMesh.scale.x, mouthOpen, 0.32);
      }
    }

    // 3. Subtle head-bone emphasis during speech & listening
    if (facial.headBone) {
      if (isSpeaking) {
        facial.headBone.rotation.x += Math.sin(elapsedTime * 6.5) * 0.035;
        facial.headBone.rotation.y += Math.sin(elapsedTime * 3.2) * 0.04;
      } else if (targetState === 'listening') {
        facial.headBone.rotation.z = THREE.MathUtils.lerp(facial.headBone.rotation.z, 0.08, 0.08);
      }
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.character.modelRoot);
    this.actions.clear();
    this.activeAction = null;
  }
}
