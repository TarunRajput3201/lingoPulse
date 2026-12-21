import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import { X, Heart, CheckCircle2, AlertCircle, Sparkles, Flame, Trophy, Award } from 'lucide-react-native';
import { COLORS, RADII, SHADOWS, TYPOGRAPHY, LAYOUT } from '../../src/constants/theme';
import { Button3D } from '../../src/components/Button3D';
import { CharacterView } from '../../src/components/character/CharacterView';
import { AdaptiveEngine } from '../../src/services/adaptiveEngine';
import { useAuth } from '../../src/context/AuthContext';
import { ENDPOINTS } from '../../src/constants/api';
import { SoundService } from '../../src/services/soundService';
import { HapticsService } from '../../src/services/hapticsService';
import { CurriculumService } from '../../src/services/curriculumService';
import { StorageService } from '../../src/services/storageService';
import { ProgressiveLearningEngine } from '../../src/services/progressiveLearningEngine';
import { t } from '../../src/utils/i18n';
import {
  getCharacterForQuestion,
  getCharacterQuote,
} from '../../src/components/character/Character3DRegistry';

// Exercise Components
import { MultipleChoiceExercise } from '../../src/components/exercises/MultipleChoiceExercise';
import { TranslationExercise } from '../../src/components/exercises/TranslationExercise';
import { WordOrderExercise } from '../../src/components/exercises/WordOrderExercise';
import { MatchingPairsExercise } from '../../src/components/exercises/MatchingPairsExercise';
import { FillInTheBlankExercise } from '../../src/components/exercises/FillInTheBlankExercise';
import { ListeningExercise } from '../../src/components/exercises/ListeningExercise';
import { TrueFalseExercise } from '../../src/components/exercises/TrueFalseExercise';
import { SpeakingExercise } from '../../src/components/exercises/SpeakingExercise';
import { ImageSelectExercise } from '../../src/components/exercises/ImageSelectExercise';

class ExerciseErrorBoundary extends React.Component<
  { children: React.ReactNode; onSkip: () => void },
  { hasError: boolean }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any) {
    console.warn('[ExerciseErrorBoundary] Caught render error:', error);
  }

  componentDidUpdate(prevProps: any) {
    if (this.state.hasError && prevProps.children !== this.props.children) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={{ padding: 28, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: COLORS.charcoal, marginBottom: 8, textAlign: 'center' }}>
            Interactive Exercise Ready
          </Text>
          <Text style={{ fontSize: 14, color: COLORS.grayText, textAlign: 'center', marginBottom: 20, lineHeight: 20 }}>
            Tap below to proceed smoothly to the next question.
          </Text>
          <Pressable
            onPress={this.props.onSkip}
            style={{
              paddingVertical: 14,
              paddingHorizontal: 28,
              backgroundColor: COLORS.primary,
              borderRadius: 16,
              borderBottomWidth: 4,
              borderBottomColor: COLORS.primaryDark,
            }}
          >
            <Text style={{ color: COLORS.white, fontWeight: '800', fontSize: 16 }}>Continue →</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function LessonScreen() {
  const params = useLocalSearchParams();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const id = typeof rawId === 'string' ? rawId : String(rawId || '');

  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { user, token, refreshUser, updateUserLocally } = useAuth();

  const [course, setCourse] = useState<any>(null);
  const [lesson, setLesson] = useState<any>(null);
  const [exercises, setExercises] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);

  // User input states for different exercise types
  const [mcSelectedId, setMcSelectedId] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [tfSelectedVal, setTfSelectedVal] = useState<boolean | null>(null);
  const [spokenCaptured, setSpokenCaptured] = useState('');
  const [matchedPairs, setMatchedPairs] = useState<any>(null);

  // Lesson lifecycle & feedback state
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    status: 'none' | 'correct' | 'incorrect';
    correctAnswer?: string;
    explanation?: string;
    pedagogicalTip?: string;
    hasAccentWarning?: boolean;
  }>({ status: 'none' });

  const [attempts, setAttempts] = useState<any[]>([]);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showOutOfHeartsModal, setShowOutOfHeartsModal] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [completionResult, setCompletionResult] = useState<any>(null);
  const [consecutiveCombo, setConsecutiveCombo] = useState(0);

  const isMounted = useRef(true);
  const isCheckingRef = useRef(false);
  const isContinuingRef = useRef(false);
  const timersRef = useRef<NodeJS.Timeout[]>([]);
  const startTimeRef = useRef<number>(Date.now());
  const hasPlayedCompletionAudioRef = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    hasPlayedCompletionAudioRef.current = false;
    SoundService.preloadSounds().catch(() => {});
    return () => {
      isMounted.current = false;
      isCheckingRef.current = false;
      isContinuingRef.current = false;
      timersRef.current.forEach((t) => clearTimeout(t));
      timersRef.current = [];
      SoundService.stopAll().catch(() => {});
    };
  }, [id]);

  // Load lesson and exercises with robust fallback
  useEffect(() => {
    if (!id) return;
    AdaptiveEngine.resetLesson();

    const isGuestUser = user?.role === 'guest' || Boolean(user?.isGuest);
    if ((user?.hearts ?? (isGuestUser ? 10 : 100)) <= 0) {
      setLoading(false);
      setShowOutOfHeartsModal(true);
      return;
    }

    const watchdogTimer = setTimeout(() => {
      if (isMounted.current) {
        setLoading(false);
      }
    }, 1500);

    // 1. Instant load from local static curriculum with target + known language context
    CurriculumService.getLesson(id as string, user?.targetLanguage, user?.nativeLanguage)
      .then((localData) => {
        if (!isMounted.current) return;
        clearTimeout(watchdogTimer);
        if (localData && localData.exercises?.length) {
          setCourse(localData.course);
          setLesson(localData.lesson);
          setExercises(localData.exercises || []);
          setLoading(false);
          startTimeRef.current = Date.now();

          // Strict Language Guard
          if (
            localData.course?.toLanguage &&
            user?.targetLanguage &&
            localData.course.toLanguage !== user.targetLanguage
          ) {
            updateUserLocally((prev) =>
              prev ? { ...prev, targetLanguage: localData.course.toLanguage } : null
            );
            StorageService.setItem(
              'lingopulse_active_target_lang',
              localData.course.toLanguage
            ).catch(() => {});
          }
        } else {
          // Fallback: Resolve from active target + known language path
          CurriculumService.getLearningPath(undefined, user?.targetLanguage, user?.nativeLanguage)
            .then((pathData) => {
              if (!isMounted.current) return;
              if (pathData && pathData.course?.units?.[0]?.lessons?.[0]) {
                const fallbackLesson = pathData.course.units[0].lessons[0];
                setCourse(pathData.course);
                setLesson(fallbackLesson);
                setExercises(fallbackLesson.exercises || []);
              }
            })
            .catch(() => {})
            .finally(() => {
              if (isMounted.current) setLoading(false);
            });
        }
      })
      .catch((err) => {
        console.warn('[LessonScreen] Local lesson load error:', err);
        if (isMounted.current) setLoading(false);
      });

    // 2. Optional remote refresh if connected to live server (1.5s timeout)
    if (token && !token.startsWith('local-')) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1500);
      const url = ENDPOINTS.LESSON(id as string);
      fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!isMounted.current) return;
          if (data && data.lesson && data.exercises?.length) {
            setLesson(data.lesson);
            setExercises(data.exercises);
            setLoading(false);
          }
        })
        .catch(() => {})
        .finally(() => clearTimeout(timeoutId));
    }
  }, [id, user?.targetLanguage, user?.nativeLanguage]);

  // Robust target language resolution from active course, lesson ID prefix, or user profile
  const activeTargetLanguage = useMemo(() => {
    if (course?.toLanguage) return course.toLanguage.toLowerCase();
    if (typeof id === 'string') {
      const match = id.match(/lesson-([a-z]{2})-/i);
      if (match && match[1]) return match[1].toLowerCase();
    }
    if (user?.targetLanguage) return user.targetLanguage.toLowerCase();
    return 'fr';
  }, [course?.toLanguage, id, user?.targetLanguage]);

  const unitNumber =
    lesson?.unitNumber ||
    (lesson?.unitId && parseInt(String(lesson.unitId).replace(/[^0-9]/g, ''), 10)) ||
    1;
  const stepNumber = lesson?.lessonNumber || 1;
  const stepPedagogy = ProgressiveLearningEngine.getStepPedagogy(unitNumber, stepNumber);

  const currentExercise = exercises[currentIndex];

  const getCurrentUserAnswer = () => {
    if (!currentExercise) return null;
    switch (currentExercise.type) {
      case 'MULTIPLE_CHOICE':
      case 'LISTENING_COMPREHENSION':
      case 'IMAGE_SELECT':
        return mcSelectedId;
      case 'TRANSLATION':
      case 'FILL_IN_THE_BLANK':
        return typedAnswer;
      case 'WORD_ORDER':
      case 'SENTENCE_CONSTRUCTION':
        return selectedWords;
      case 'MATCHING_PAIRS':
        return matchedPairs;
      case 'TRUE_FALSE':
        return tfSelectedVal;
      case 'SPEAKING_PRONUNCIATION':
        return spokenCaptured;
      default:
        return typedAnswer;
    }
  };

  const isAnswerProvided = () => {
    const ans = getCurrentUserAnswer();
    if (ans === null || ans === undefined || ans === '') return false;
    if (Array.isArray(ans) && ans.length === 0) return false;
    if (typeof ans === 'object' && !Array.isArray(ans) && Object.keys(ans).length === 0) return false;
    return true;
  };

  // Submit single exercise answer
  const handleCheckAnswer = async () => {
    if (isCheckingRef.current || !currentExercise || feedback.status !== 'none' || submitting) return;

    isCheckingRef.current = true;
    setSubmitting(true);
    const userAnswer = getCurrentUserAnswer();
    const durationMs = Date.now() - startTimeRef.current;

    try {
      const localResult = await CurriculumService.submitAnswer(
        id,
        currentExercise.id,
        userAnswer,
        currentExercise
      );

      // Record in adaptive engine
      AdaptiveEngine.recordAttempt(localResult.isCorrect, durationMs);

      setAttempts((prev) => [
        ...prev,
        {
          exerciseId: currentExercise.id,
          isCorrect: localResult.isCorrect,
          userAnswer,
          durationMs,
        },
      ]);

      if (token && !token.startsWith('local-')) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        fetch(ENDPOINTS.SUBMIT_ANSWER, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            exerciseId: currentExercise.id,
            userAnswer,
            durationMs,
          }),
          signal: controller.signal,
        })
          .catch(() => {})
          .finally(() => clearTimeout(timeoutId));
      }

      // Immediately cancel any active speech or audio before playing answer feedback
      SoundService.stopAll().catch(() => {});

      if (localResult.isCorrect) {
        setConsecutiveCombo((prev) => prev + 1);
        SoundService.playCorrect().catch(() => {});
        HapticsService.success().catch(() => {});
        setFeedback({
          status: 'correct',
          explanation: String(localResult.explanation || currentExercise.explanation || 'Nicely done!'),
          pedagogicalTip: (localResult as any).pedagogicalTip ? String((localResult as any).pedagogicalTip) : undefined,
          hasAccentWarning: Boolean((localResult as any).hasAccentWarning),
        });
      } else {
        setConsecutiveCombo(0);
        SoundService.playIncorrect().catch(() => {});
        HapticsService.error().catch(() => {});
        const remaining = typeof localResult.heartsRemaining === 'number'
          ? Math.max(0, localResult.heartsRemaining)
          : Math.max(0, (user?.hearts ?? 100) - 1);
        updateUserLocally((prev) =>
          prev ? { ...prev, hearts: remaining } : null
        );

        let targetSolution =
          currentExercise.data?.acceptableAnswers?.[0] ||
          currentExercise.data?.fullSentence ||
          '';

        if (!targetSolution && Array.isArray(currentExercise.data?.options) && currentExercise.data?.correctOptionId) {
          const correctOpt = currentExercise.data.options.find(
            (o: any) => o && o.id === currentExercise.data.correctOptionId
          );
          if (correctOpt) {
            targetSolution = typeof correctOpt === 'string' ? correctOpt : correctOpt.text;
          }
        }

        if (!targetSolution) {
          targetSolution = currentExercise.explanation || 'Correct form';
        }

        setFeedback({
          status: 'incorrect',
          correctAnswer: typeof targetSolution === 'string' ? targetSolution : JSON.stringify(targetSolution),
          explanation: String(localResult.explanation || currentExercise.explanation || ''),
        });

        if (remaining <= 0) {
          const timerId = setTimeout(() => {
            if (isMounted.current) {
              setShowOutOfHeartsModal(true);
            }
          }, 800);
          timersRef.current.push(timerId);
        }
      }
    } catch (e) {
      console.warn('[LessonScreen] Submit error:', e);
    } finally {
      setSubmitting(false);
      isCheckingRef.current = false;
    }
  };

  const handleContinue = async () => {
    if (isContinuingRef.current) return;
    isContinuingRef.current = true;

    // Immediately stop audio/speech from prior question to prevent bleeding across questions
    SoundService.stopAll().catch(() => {});

    try {
      HapticsService.lightTap();

      setMcSelectedId(null);
      setTypedAnswer('');
      setSelectedWords([]);
      setTfSelectedVal(null);
      setSpokenCaptured('');
      setMatchedPairs(null);
      setFeedback({ status: 'none' });
      startTimeRef.current = Date.now();

      if (currentIndex + 1 < exercises.length) {
        setCurrentIndex(currentIndex + 1);
      } else {
        setLoading(true);
        try {
          const xpEarned = lesson?.xpReward || 20;
          const correctCount = attempts.filter((a) => a.isCorrect).length;
          const total = exercises.length || 1;
          const accuracy = Math.round((correctCount / total) * 100);
          const passed = accuracy >= 50;

          const localCompletion = await CurriculumService.completeLesson(id, xpEarned, accuracy);

          const completionData = {
            passed,
            requiresRepeat: !passed,
            accuracy,
            bestScore: localCompletion.bestScore,
            isNewBest: localCompletion.isNewBest,
            xpEarned: localCompletion.passed ? xpEarned : Math.max(2, Math.round(xpEarned * 0.25)),
            totalXp: localCompletion.totalXp,
            streak: localCompletion.streak,
            heartsRemaining: localCompletion.hearts,
            maxHearts: 100,
            nextHeartInSeconds: localCompletion.nextHeartInSeconds,
          };
          setCompletionResult(completionData);
          setIsCompleted(true);

          // Strictly play completion fanfare once and only when section was passed
          if (!hasPlayedCompletionAudioRef.current) {
            hasPlayedCompletionAudioRef.current = true;
            SoundService.stopAll().catch(() => {});
            if (passed) {
              SoundService.playSectionComplete().catch(() => {});
            } else {
              SoundService.playIncorrect().catch(() => {});
            }
          }

          updateUserLocally((prev) =>
            prev
              ? {
                  ...prev,
                  totalXp: localCompletion.totalXp,
                  currentStreak: localCompletion.streak,
                  hearts: localCompletion.hearts,
                  maxHearts: 100,
                  nextHeartInSeconds: localCompletion.nextHeartInSeconds,
                }
              : null
          );

          if (token && !token.startsWith('local-')) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 4000);
            fetch(ENDPOINTS.COMPLETE_LESSON, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                lessonId: lesson?.id || id,
                accuracy,
                attempts,
                startedAt: new Date(Date.now() - 120000).toISOString(),
                completedAt: new Date().toISOString(),
              }),
              signal: controller.signal,
            })
              .catch(() => {})
              .finally(() => clearTimeout(timeoutId));
          }
        } catch (e) {
          console.warn('[LessonScreen] Completion notice:', e);
        } finally {
          setLoading(false);
        }
      }
    } finally {
      isContinuingRef.current = false;
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Preparing interactive lesson...</Text>
      </View>
    );
  }

  if (exercises.length === 0) {
    return (
      <View style={styles.loadingContainer}>
        <AlertCircle size={48} color={COLORS.orange} />
        <Text style={[styles.loadingText, { marginTop: 14, fontSize: 18, color: COLORS.charcoal }]}>
          Lesson Ready to Practice
        </Text>
        <Text style={{ color: COLORS.grayText, textAlign: 'center', marginTop: 8, marginHorizontal: 32, lineHeight: 22 }}>
          Your progress is safely saved. Tap below to continue your learning journey.
        </Text>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={{
            marginTop: 24,
            paddingVertical: 14,
            paddingHorizontal: 28,
            backgroundColor: COLORS.primary,
            borderRadius: 16,
            borderBottomWidth: 4,
            borderBottomColor: COLORS.primaryDark,
          }}
        >
          <Text style={{ color: COLORS.white, fontWeight: '800', fontSize: 16 }}>Return to Learning Path</Text>
        </Pressable>
      </View>
    );
  }

  const handleRepeatSection = () => {
    setCurrentIndex(0);
    setAttempts([]);
    setFeedback({ status: 'none' });
    setIsCompleted(false);
    setCompletionResult(null);
    setMcSelectedId(null);
    setTypedAnswer('');
    setSelectedWords([]);
    setTfSelectedVal(null);
    setSpokenCaptured('');
    setMatchedPairs(null);
    startTimeRef.current = Date.now();
  };

  // Section Result Screen (Passed >= 50% vs Repeat < 50%)
  if (isCompleted && completionResult) {
    const isPassed = completionResult.passed;

    return (
      <SafeAreaView style={[styles.levelUpContainer, !isPassed && { backgroundColor: '#1E293B' }]}>
        <ScrollView contentContainerStyle={styles.levelUpScroll}>
          {/* Header */}
          <Text style={[styles.levelUpHeading, !isPassed && { color: '#F59E0B' }]}>
            {isPassed ? 'Section Passed! ⭐' : 'Section Needs Practice 💪'}
          </Text>

          {/* Golden / Amber Ribbon Badge */}
          <View style={[styles.goldRibbonBadge, !isPassed && { backgroundColor: '#D97706', borderColor: '#F59E0B', borderBottomColor: '#B45309' }]}>
            <Text style={styles.goldRibbonText}>
              {isPassed ? `Passed • ${completionResult.accuracy}%` : `Score: ${completionResult.accuracy}% (Needs 50%)`}
            </Text>
          </View>

          {/* Best Score Pill */}
          <View style={styles.bestScorePill}>
            <Trophy size={18} color="#FDE047" />
            <Text style={styles.bestScoreText}>
              Best Score: {completionResult.bestScore}%
              {completionResult.isNewBest ? '  🏆 New High Score!' : ''}
            </Text>
          </View>

          {/* Glowing XP Pill */}
          <View style={styles.levelUpXpPill}>
            <Sparkles size={22} color={COLORS.gold} />
            <Text style={styles.levelUpXpText}>+{completionResult.xpEarned || 20} XP</Text>
          </View>

          {/* 3D Character Hero Stage */}
          <View style={styles.pipLevelUpStage}>
            <View style={[styles.victoryAuraRing, !isPassed && { borderColor: 'rgba(245, 158, 11, 0.25)' }]} />
            <CharacterView
              character={isPassed ? 'pip' : 'maya'}
              pose={isPassed ? 'levelUp' : 'helper'}
              width={280}
              height={220}
              roundMask={false}
              showStage={true}
              themeMode={isPassed ? 'celebration' : 'daylight'}
              environmentType="auto"
              cameraPreset="fullBody"
              enableOrbit={true}
              interactive={true}
              targetLanguage={activeTargetLanguage}
            />
            <View style={styles.pedestalPlatform} />
          </View>

          {/* Explanatory Banner for Failed Attempts */}
          {!isPassed && (
            <View style={styles.repeatNoticeBox}>
              <AlertCircle size={20} color="#FBBF24" />
              <Text style={styles.repeatNoticeText}>
                A minimum score of 50% is required to unlock the next section. Repeat this section to master the words!
              </Text>
            </View>
          )}

          {/* Stats Bar */}
          <View style={styles.levelUpStatsRow}>
            <View style={styles.statPill}>
              <Flame size={18} color={COLORS.orange} fill={COLORS.orange} />
              <Text style={styles.statPillText}>{completionResult.streak || 1} Days</Text>
            </View>
            <View style={styles.statPill}>
              <CheckCircle2 size={18} color={isPassed ? COLORS.primary : COLORS.orange} />
              <Text style={styles.statPillText}>{completionResult.accuracy}% Score</Text>
            </View>
          </View>

          {/* Action Buttons */}
          {isPassed ? (
            <Pressable
              onPress={() => router.replace('/(tabs)')}
              style={styles.levelUpContinueButton}
              accessibilityRole="button"
              accessibilityLabel="Continue to next section"
            >
              <Text style={styles.levelUpContinueText}>Continue to Next Section →</Text>
            </Pressable>
          ) : (
            <View style={{ width: '100%', gap: 12 }}>
              <Pressable
                onPress={handleRepeatSection}
                style={[styles.levelUpContinueButton, { backgroundColor: COLORS.primary, borderColor: COLORS.primaryDark }]}
                accessibilityRole="button"
                accessibilityLabel="Repeat this section"
              >
                <Text style={styles.levelUpContinueText}>Repeat Section 🔁</Text>
              </Pressable>
              <Pressable
                onPress={() => router.replace('/(tabs)')}
                style={[styles.levelUpContinueButton, { backgroundColor: 'transparent', borderWidth: 2, borderColor: '#94A3B8' }]}
                accessibilityRole="button"
                accessibilityLabel="Return to learning path"
              >
                <Text style={[styles.levelUpContinueText, { color: '#E2E8F0' }]}>Return to Learning Path</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const progressPercent = ((currentIndex + 1) / (exercises.length || 1)) * 100;
  const currentStep = `${currentIndex + 1}/${exercises.length || 1}`;
  const activeCharacter = getCharacterForQuestion(
    currentIndex,
    exercises.length,
    currentExercise?.type
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Lesson Header: Exit, Segmented Pill (1/10), Hearts */}
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quit lesson"
          onPress={() => setShowExitModal(true)}
          style={styles.exitButton}
        >
          <X size={26} color={COLORS.grayText} />
        </Pressable>

        <View style={styles.progressBarBackground}>
          <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
        </View>

        <View style={styles.stepCounterPill}>
          <Text style={styles.stepCounterPillText}>{currentStep}</Text>
        </View>

        <View style={styles.heartsContainer}>
          <Heart size={20} color={COLORS.accent} fill={COLORS.accent} />
          <Text style={styles.heartsText}>{user?.hearts ?? 100}</Text>
        </View>
      </View>

      {/* Course & Lesson Indicator Banner with Progressive Difficulty Badge */}
      {course && (
        <View style={styles.courseBadgeContainer}>
          <View style={styles.courseBadge}>
            <Text style={styles.courseBadgeFlag}>{course.flagIcon || '🌐'}</Text>
            <Text style={styles.courseBadgeTitle}>{course.title}</Text>
          </View>
          <View
            style={[
              styles.pedagogyPill,
              stepPedagogy.difficulty === 'easy' && styles.pedagogyPillEasy,
              stepPedagogy.difficulty === 'medium' && styles.pedagogyPillMedium,
              stepPedagogy.difficulty === 'hard' && styles.pedagogyPillHard,
            ]}
          >
            <Text
              style={[
                styles.pedagogyPillText,
                stepPedagogy.difficulty === 'easy' && styles.pedagogyTextEasy,
                stepPedagogy.difficulty === 'medium' && styles.pedagogyTextMedium,
                stepPedagogy.difficulty === 'hard' && styles.pedagogyTextHard,
              ]}
            >
              {stepPedagogy.label}
            </Text>
          </View>
        </View>
      )}

      {/* Main Exercise Question Area */}
      <ScrollView
        contentContainerStyle={[
          styles.exerciseScroll,
          { paddingBottom: insets.bottom + 160 },
        ]}
      >
        {/* Active 3D Character Mentor Hero Stage with Role, Environment & Dynamic Reaction */}
        <View style={styles.characterQuestionHeader}>
          <CharacterView
            character={activeCharacter}
            mood={
              feedback.status === 'correct'
                ? 'celebrate'
                : feedback.status === 'incorrect'
                ? 'wrong'
                : 'idle'
            }
            width={Math.min(screenWidth - 40, 420)}
            height={195}
            showStage={true}
            environmentType="auto"
            cameraPreset="fullBody"
            enableOrbit={true}
            interactive={true}
            targetLanguage={activeTargetLanguage}
            message={
              feedback.status === 'correct'
                ? getCharacterQuote(
                    activeCharacter,
                    'correct',
                    activeTargetLanguage
                  )
                : feedback.status === 'incorrect'
                ? getCharacterQuote(
                    activeCharacter,
                    'wrong',
                    activeTargetLanguage
                  )
                : undefined
            }
            messagePosition="top"
            emotionBadge={
              feedback.status === 'correct'
                ? 'star'
                : feedback.status === 'incorrect'
                ? 'lightbulb'
                : undefined
            }
          />
        </View>

        <ExerciseErrorBoundary key={currentExercise?.id || currentIndex} onSkip={handleContinue}>
        {/* IMAGE_SELECT Exercise (Screen 3 in Reference Image) */}
        {(currentExercise?.type === 'IMAGE_SELECT' ||
          currentExercise?.data?.imageKey) && (
          <ImageSelectExercise
            prompt={currentExercise.prompt}
            imageKey={currentExercise.data?.imageKey || 'coffeeCup'}
            options={currentExercise.data?.options || []}
            selectedOptionId={mcSelectedId}
            onSelectOption={setMcSelectedId}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}

        {currentExercise?.type === 'MULTIPLE_CHOICE' &&
          !currentExercise?.data?.imageKey && (
            <MultipleChoiceExercise
              prompt={currentExercise.prompt}
              options={currentExercise.data?.options || []}
              selectedOptionId={mcSelectedId}
              onSelectOption={setMcSelectedId}
              targetLanguage={activeTargetLanguage}
              disabled={feedback.status !== 'none'}
            />
          )}

        {currentExercise?.type === 'TRANSLATION' && (
          <TranslationExercise
            prompt={currentExercise.prompt}
            sourceText={currentExercise.data?.sourcePrompt || currentExercise.data?.phraseToTranslate}
            userAnswer={typedAnswer}
            onChangeAnswer={setTypedAnswer}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}

        {(currentExercise?.type === 'WORD_ORDER' ||
          currentExercise?.type === 'SENTENCE_CONSTRUCTION') && (
          <WordOrderExercise
            prompt={currentExercise.prompt}
            sourcePrompt={currentExercise.data?.sourcePrompt}
            wordBank={
              currentExercise.data?.wordBank ||
              currentExercise.data?.scrambledWords ||
              []
            }
            selectedWords={selectedWords}
            onChangeWords={setSelectedWords}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}

        {currentExercise?.type === 'MATCHING_PAIRS' && (
          <MatchingPairsExercise
            prompt={currentExercise.prompt}
            pairs={currentExercise.data?.pairs || []}
            onCompleteAllPairs={setMatchedPairs}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}

        {currentExercise?.type === 'FILL_IN_THE_BLANK' && (
          <FillInTheBlankExercise
            prompt={currentExercise.prompt}
            sentenceWithBlank={currentExercise.data?.sentenceWithBlank || currentExercise.prompt}
            options={currentExercise.data?.options}
            selectedWord={typedAnswer}
            onSelectWord={setTypedAnswer}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}

        {currentExercise?.type === 'LISTENING_COMPREHENSION' && (
          <ListeningExercise
            prompt={currentExercise.prompt}
            audioUrl={
              currentExercise.audioUrl ||
              currentExercise.data?.audioUrl ||
              SoundService.getTTSAudioUrl(
                currentExercise.data?.transcript || currentExercise.data?.phraseToSpeak || currentExercise.prompt,
                activeTargetLanguage
              )
            }
            textToSpeak={currentExercise.data?.transcript || currentExercise.data?.phraseToSpeak || currentExercise.prompt}
            targetLanguage={activeTargetLanguage}
            options={currentExercise.data?.options || []}
            selectedOptionId={mcSelectedId}
            onSelectOption={setMcSelectedId}
            disabled={feedback.status !== 'none'}
          />
        )}

        {currentExercise?.type === 'TRUE_FALSE' && (
          <TrueFalseExercise
            prompt={currentExercise.prompt}
            statement={currentExercise.data?.statement || currentExercise.prompt}
            selectedValue={tfSelectedVal}
            onSelectValue={setTfSelectedVal}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}

        {/* Speaking Exercise with Maya 3D character (Screen 2 in Reference Image) */}
        {currentExercise?.type === 'SPEAKING_PRONUNCIATION' && (
          <SpeakingExercise
            prompt={currentExercise.prompt}
            phraseToSpeak={currentExercise.data?.phraseToSpeak || currentExercise.prompt}
            phoneticGuide={currentExercise.data?.phoneticGuide}
            referenceAudioUrl={
              currentExercise.audioUrl ||
              currentExercise.data?.audioUrl ||
              SoundService.getTTSAudioUrl(
                currentExercise.data?.phraseToSpeak || currentExercise.prompt,
                activeTargetLanguage
              )
            }
            spokenText={spokenCaptured}
            onSpokenRecorded={setSpokenCaptured}
            targetLanguage={activeTargetLanguage}
            disabled={feedback.status !== 'none'}
          />
        )}
        </ExerciseErrorBoundary>
      </ScrollView>

      {/* Bottom Feedback Drawer / Action Bar (Screen 3 in Reference Image) */}
      <View
        style={[
          styles.footerBar,
          { paddingBottom: Math.max(16, insets.bottom + 12) },
          feedback.status === 'correct' && styles.footerBarCorrect,
          feedback.status === 'incorrect' && styles.footerBarIncorrect,
        ]}
      >
        <View style={styles.footerInner}>
          {feedback.status === 'correct' && (
            <View style={styles.feedbackInfo}>
              <View style={styles.feedbackTitleRow}>
                <CheckCircle2 size={24} color={COLORS.primaryDark} strokeWidth={3} />
                <Text style={styles.feedbackTitleCorrect}>{t(user?.nativeLanguage, 'lesson.excellent')}</Text>
                {consecutiveCombo >= 2 && (
                  <View style={styles.comboBadge}>
                    <Flame size={14} color={COLORS.orange} fill={COLORS.orange} />
                    <Text style={styles.comboBadgeText}>{consecutiveCombo} in a row!</Text>
                  </View>
                )}
              </View>
              <Text style={styles.feedbackSubCorrect}>{t(user?.nativeLanguage, 'lesson.greatJob')}</Text>
              {feedback.explanation ? (
                <Text style={styles.feedbackExplanation}>{feedback.explanation}</Text>
              ) : null}
              {feedback.hasAccentWarning && feedback.pedagogicalTip ? (
                <Text style={styles.accentWarningText}>{feedback.pedagogicalTip}</Text>
              ) : null}
            </View>
          )}

          {feedback.status === 'incorrect' && (
            <View style={styles.feedbackInfo}>
              <View style={styles.feedbackTitleRow}>
                <AlertCircle size={24} color={COLORS.accentDark} strokeWidth={3} />
                <Text style={styles.feedbackTitleIncorrect}>{t(user?.nativeLanguage, 'lesson.correctSolution')}</Text>
              </View>
              <Text style={styles.feedbackCorrectAnswer}>{feedback.correctAnswer}</Text>
              {feedback.explanation ? (
                <Text style={styles.feedbackExplanation}>{feedback.explanation}</Text>
              ) : null}
            </View>
          )}

          <Button3D
            title={
              feedback.status === 'none'
                ? submitting
                  ? 'Checking...'
                  : t(user?.nativeLanguage, 'lesson.check')
                : t(user?.nativeLanguage, 'lesson.continue')
            }
            variant={feedback.status === 'incorrect' ? 'accent' : 'primary'}
            onPress={feedback.status === 'none' ? handleCheckAnswer : handleContinue}
            disabled={feedback.status === 'none' && (!isAnswerProvided() || submitting)}
            fullWidth
          />
        </View>
      </View>

      {/* Exit Modal */}
      <Modal visible={showExitModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <CharacterView character="pip" pose="helper" size={80} roundMask={true} />
            <Text style={styles.modalTitle}>{t(user?.nativeLanguage, 'lesson.quitTitle')}</Text>
            <Text style={styles.modalDesc}>
              {t(user?.nativeLanguage, 'lesson.quitDesc')}
            </Text>

            <Button3D
              title={t(user?.nativeLanguage, 'lesson.keepLearning')}
              onPress={() => setShowExitModal(false)}
              style={{ width: '100%', marginTop: 12 }}
            />
            <Button3D
              title={t(user?.nativeLanguage, 'lesson.quitSession')}
              variant="outline"
              onPress={() => {
                SoundService.stopAll().catch(() => {});
                setShowExitModal(false);
                router.replace('/(tabs)');
              }}
              style={{ width: '100%', marginTop: 8 }}
            />
          </View>
        </View>
      </Modal>

      {/* Out of Hearts Modal */}
      <Modal visible={showOutOfHeartsModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <CharacterView character="pip" pose="helper" size={90} roundMask={true} />
            <Text style={[styles.modalTitle, { color: COLORS.accentDark }]}>
              {user?.role === 'guest' || user?.isGuest
                ? 'Guest Hearts Exhausted!'
                : 'You Ran Out of Hearts!'}
            </Text>
            <Text style={styles.modalDesc}>
              {user?.role === 'guest' || user?.isGuest
                ? 'You have used all 10 free guest hearts! Create a free account or log in now to unlock 100 hearts with automatic 10-minute regeneration and keep learning.'
                : 'Review your previous mistakes in the Practice Hub to earn hearts back!'}
            </Text>

            {user?.role === 'guest' || user?.isGuest ? (
              <>
                <Button3D
                  title="Create Free Account"
                  variant="primary"
                  onPress={() => {
                    setShowOutOfHeartsModal(false);
                    router.replace('/(auth)/register');
                  }}
                  style={{ width: '100%', marginTop: 14 }}
                />
                <Button3D
                  title="Log In to Existing Account"
                  variant="outline"
                  onPress={() => {
                    setShowOutOfHeartsModal(false);
                    router.replace('/(auth)/login');
                  }}
                  style={{ width: '100%', marginTop: 8 }}
                />
              </>
            ) : (
              <>
                <Button3D
                  title="Practice & Refill Hearts"
                  variant="primary"
                  onPress={() => {
                    setShowOutOfHeartsModal(false);
                    router.replace('/(tabs)/practice');
                  }}
                  style={{ width: '100%', marginTop: 14 }}
                />
                <Button3D
                  title="Return Home"
                  variant="outline"
                  onPress={() => {
                    setShowOutOfHeartsModal(false);
                    router.replace('/(tabs)');
                  }}
                  style={{ width: '100%', marginTop: 8 }}
                />
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.white,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.grayText,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  exitButton: {
    padding: 6,
  },
  progressBarBackground: {
    flex: 1,
    height: 12,
    backgroundColor: '#E2E8F0',
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: RADII.pill,
  },
  stepCounterPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  stepCounterPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.charcoal,
  },
  heartsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heartsText: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.accent,
  },
  courseBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 8,
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  courseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  courseBadgeFlag: {
    fontSize: 14,
  },
  courseBadgeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.charcoal,
  },
  courseBadgeLesson: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.grayText,
    marginLeft: 6,
    flex: 1,
  },
  pedagogyPill: {
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  pedagogyPillEasy: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  pedagogyPillMedium: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  pedagogyPillHard: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  pedagogyPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  pedagogyTextEasy: {
    color: '#15803D',
  },
  pedagogyTextMedium: {
    color: '#B45309',
  },
  pedagogyTextHard: {
    color: '#B91C1C',
  },
  exerciseScroll: {
    paddingHorizontal: 16,
    paddingTop: 12,
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  characterQuestionHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    marginTop: 4,
  },
  footerBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 16,
    backgroundColor: COLORS.white,
    borderTopWidth: 2,
    borderTopColor: '#E2E8F0',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    ...SHADOWS.modal,
  },
  footerInner: {
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  footerBarCorrect: {
    backgroundColor: '#DCFCE7',
    borderTopColor: '#4ADE80',
    borderTopWidth: 3,
  },
  footerBarIncorrect: {
    backgroundColor: '#FEE2E2',
    borderTopColor: '#F87171',
    borderTopWidth: 3,
  },
  feedbackInfo: {
    marginBottom: 10,
  },
  feedbackTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedbackTitleCorrect: {
    fontSize: 19,
    fontWeight: '900',
    color: '#15803D',
  },
  comboBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCD34D',
    marginLeft: 6,
  },
  comboBadgeText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#D97706',
  },
  feedbackSubCorrect: {
    fontSize: 14,
    fontWeight: '700',
    color: '#166534',
    marginTop: 2,
  },
  feedbackTitleIncorrect: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.accentDark,
  },
  feedbackCorrectAnswer: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.accentDark,
    marginTop: 4,
  },
  feedbackExplanation: {
    fontSize: 13,
    color: COLORS.charcoal,
    marginTop: 4,
    fontWeight: '600',
  },
  accentWarningText: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '700',
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    ...SHADOWS.float,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.charcoal,
    marginTop: 12,
    textAlign: 'center',
  },
  modalDesc: {
    fontSize: 14,
    color: COLORS.grayText,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 8,
    lineHeight: 20,
  },

  // Level Up Celebratory Styles (Screen 4 in Reference Image)
  levelUpContainer: {
    flex: 1,
    backgroundColor: '#312E81', // Glowing Royal Indigo / Deep Blue-Purple
  },
  levelUpScroll: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100%',
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  levelUpHeading: {
    fontSize: 34,
    fontWeight: '900',
    color: '#FACC15',
    textAlign: 'center',
    marginBottom: 12,
    letterSpacing: -0.5,
  },
  goldRibbonBadge: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 28,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 14,
    borderWidth: 2,
    borderColor: '#FCD34D',
    borderBottomWidth: 4,
    borderBottomColor: '#D97706',
  },
  goldRibbonText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  levelUpXpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(254, 240, 138, 0.2)',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    borderColor: '#FDE047',
    marginBottom: 20,
  },
  levelUpXpText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FDE047',
  },
  pipLevelUpStage: {
    marginVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  victoryAuraRing: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(250, 204, 21, 0.12)',
    borderWidth: 2,
    borderColor: 'rgba(250, 204, 21, 0.25)',
  },
  pedestalPlatform: {
    width: 150,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#1E1B4B',
    borderWidth: 2,
    borderColor: '#4338CA',
    borderBottomWidth: 5,
    borderBottomColor: '#0F172A',
    marginTop: -8,
  },
  levelUpStatsRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 20,
    marginBottom: 32,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  statPillText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  levelUpContinueButton: {
    width: '100%',
    backgroundColor: '#F59E0B',
    borderBottomWidth: 5,
    borderColor: '#B45309',
    borderRadius: 20,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.float,
  },
  levelUpContinueText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  bestScorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
    borderWidth: 1.5,
    borderColor: '#FACC15',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    marginBottom: 12,
  },
  bestScoreText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FEF08A',
  },
  repeatNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    marginVertical: 12,
    marginHorizontal: 16,
  },
  repeatNoticeText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: '#FDE68A',
    flex: 1,
  },
});
