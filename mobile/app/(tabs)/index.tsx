import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
  ActivityIndicator,
  Modal,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Check,
  Lock,
  Star,
  Sparkles,
  Flame,
  BookOpen,
  Trophy,
  BookMarked,
  FileText,
  Headphones,
  Mic,
  Clock,
  Play,
  Languages,
  Volume2,
  X,
} from 'lucide-react-native';
import { COLORS, RADII, SHADOWS, TYPOGRAPHY, LAYOUT } from '../../src/constants/theme';
import { HeaderBar } from '../../src/components/HeaderBar';
import { Button3D } from '../../src/components/Button3D';
import { CharacterView } from '../../src/components/character/CharacterView';
import { WorldEnvironmentType } from '../../src/components/character/models/Environment3DBuilder';
import { WorldMap3D, WorldDestination } from '../../src/components/world/WorldMap3D';
import { CharacterIntroModal } from '../../src/components/character/CharacterIntroModal';
import { KnownLanguagePickerModal } from '../../src/components/KnownLanguagePickerModal';
import { getCharacterQuote } from '../../src/components/character/Character3DRegistry';
import { useAuth } from '../../src/context/AuthContext';
import { ENDPOINTS } from '../../src/constants/api';
import { HapticsService } from '../../src/services/hapticsService';
import { SoundService } from '../../src/services/soundService';
import { CurriculumService } from '../../src/services/curriculumService';
import { LearningPathSkeleton } from '../../src/components/skeletons/LearningPathSkeleton';
import { ALL_LANGUAGE_DEFINITIONS } from '../../src/data/curriculum';
import { getKnownLanguageMeta, t, COMMON_CONCEPT_TRANSLATIONS } from '../../src/utils/i18n';

export default function HomeScreen() {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const { user, token, isLoading, setKnownLanguage } = useAuth();
  const [heroEnv, setHeroEnv] = useState<WorldEnvironmentType>('classroom');
  const [selectedDestId, setSelectedDestId] = useState<string>('village');
  const flatListRef = useRef<FlatList>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => {
        setIsScreenFocused(false);
      };
    }, [])
  );
  const [courseData, setCourseData] = useState<any>(null);
  const [units, setUnits] = useState<any[]>([]);
  const [currentLessonId, setCurrentLessonId] = useState<string | null>(null);
  const [selectedLessonModal, setSelectedLessonModal] = useState<any | null>(null);
  const [showKnownModal, setShowKnownModal] = useState(false);
  const [guidebookUnit, setGuidebookUnit] = useState<any | null>(null);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  const lastRemoteSyncRef = useRef<number>(0);

  // If learner is not logged in, redirect to login
  useEffect(() => {
    if (!isLoading && !token) {
      router.replace('/(auth)/login');
    }
  }, [token, isLoading]);

  // Watchdog timer: Guarantee HomeScreen skeleton never hangs indefinitely
  useEffect(() => {
    const watchdog = setTimeout(() => {
      setLoading(false);
    }, 1000);
    return () => clearTimeout(watchdog);
  }, []);

  const loadLearningPath = async (forceRemote: boolean = false) => {
    try {
      // 1. Instant load from local static curriculum shaped by known + target language
      const localData = await CurriculumService.getLearningPath(
        undefined,
        user?.targetLanguage,
        user?.nativeLanguage
      );
      setCourseData(localData.course);
      setUnits(localData.units);

      let foundCurrent: string | null = null;
      for (const u of localData.units) {
        for (const l of u.lessons) {
          if (l.isCurrent) {
            foundCurrent = l.id;
            break;
          }
        }
        if (foundCurrent) break;
      }
      if (!foundCurrent && localData.units?.[0]?.lessons?.[0]) {
        foundCurrent = localData.units[0].lessons[0].id;
      }
      setCurrentLessonId(foundCurrent);
      setLoading(false);

      // 2. Non-blocking throttled remote refresh (only once per 60s or on manual refresh)
      const shouldSyncRemote = forceRemote || (Date.now() - lastRemoteSyncRef.current > 60000);
      if (token && !token.startsWith('local-') && shouldSyncRemote) {
        lastRemoteSyncRef.current = Date.now();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);

        try {
          const courseRes = await fetch(ENDPOINTS.COURSES, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          });
          if (courseRes.ok) {
            const courseJson = await courseRes.json();
            const allCourses = courseJson.courses || [];
            const userTarget = (user?.targetLanguage || 'es').toLowerCase();
            const matchedCourse = allCourses.find((c: any) => {
              return (
                c.toLanguage?.toLowerCase() === userTarget ||
                c.code?.toLowerCase().startsWith(userTarget) ||
                c.title?.toLowerCase().includes(userTarget)
              );
            });

            if (matchedCourse) {
              const pathRes = await fetch(ENDPOINTS.COURSE_PATH(matchedCourse._id), {
                headers: { Authorization: `Bearer ${token}` },
                signal: controller.signal,
              });
              if (pathRes.ok) {
                const pathJson = await pathRes.json();
                if (pathJson.units?.length && pathJson.course?.toLanguage?.toLowerCase() === userTarget) {
                  setCourseData(pathJson.course);
                  setUnits(pathJson.units);
                }
              }
            }
          }
        } catch {
          // Cloud sync deferred - local curriculum already active
        } finally {
          clearTimeout(timeoutId);
        }
      }
    } catch (e) {
      console.warn('[HomeScreen] Using offline curriculum:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadLearningPath();
  }, [token, user?.targetLanguage, user?.nativeLanguage]);

  useFocusEffect(
    React.useCallback(() => {
      loadLearningPath();
    }, [user?.targetLanguage, user?.nativeLanguage, token])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadLearningPath(true);
  };

  const handleLessonNodePress = (lesson: any, unit: any) => {
    if (!lesson.isUnlocked && !lesson.isCompleted) {
      HapticsService.error();
      setLockedNotice(`Complete the previous step in Unit ${unit.unitNumber} with 50%+ score to unlock "${lesson.title}".`);
      setTimeout(() => setLockedNotice(null), 3200);
      return;
    }
    setLockedNotice(null);
    HapticsService.lightTap();
    setSelectedLessonModal({ ...lesson, unitTitle: unit.title, unitNumber: unit.unitNumber });
  };

  const handleSkillPress = (preferredStep: number) => {
    HapticsService.lightTap();
    if (!activeUnit) return;
    const matched =
      activeUnit.lessons?.find((l: any) => l.lessonNumber === preferredStep && (l.isUnlocked || l.isCompleted)) ||
      activeLesson;
    if (matched) {
      handleLessonNodePress(matched, activeUnit);
    }
  };

  const isStartingLessonRef = useRef(false);

  const handleStartLesson = (lessonId: string) => {
    if (isStartingLessonRef.current) return;
    isStartingLessonRef.current = true;
    const targetId = selectedLessonModal?.staticId || lessonId;
    SoundService.stopSpeaking().catch(() => {});
    setSelectedLessonModal(null);
    // Allow Android Dialog + CharacterIntroModal GLView surface to detach cleanly before pushing LessonScreen
    setTimeout(() => {
      isStartingLessonRef.current = false;
      router.push(`/lesson/${targetId}`);
    }, 150);
  };

  // Find next actionable lesson
  const allLessons = units.flatMap((u) => u.lessons || []);
  const activeLesson =
    allLessons.find((l) => l.id === currentLessonId) ||
    allLessons.find((l) => l.isUnlocked && !l.isCompleted) ||
    allLessons[0];
  const activeUnit = units.find((u) => u.lessons?.some((l: any) => l.id === activeLesson?.id)) || units[0];

  const worldDestinations: WorldDestination[] = useMemo(() => {
    const specs = [
      { id: 'village', name: 'Beginner Village', startUnit: 1, endUnit: 8, themeColor: 0x10b981, hexColor: '#10B981', env: 'classroom' as WorldEnvironmentType },
      { id: 'vocab', name: 'Vocabulary District', startUnit: 9, endUnit: 16, themeColor: 0x3b82f6, hexColor: '#3B82F6', env: 'city' as WorldEnvironmentType },
      { id: 'cafe', name: 'Conversation Café', startUnit: 17, endUnit: 24, themeColor: 0xf43f5e, hexColor: '#F43F5E', env: 'cafe' as WorldEnvironmentType },
      { id: 'grammar', name: 'Grammar Academy', startUnit: 25, endUnit: 32, themeColor: 0x8b5cf6, hexColor: '#8B5CF6', env: 'classroom' as WorldEnvironmentType },
      { id: 'studio', name: 'Pronunciation Studio', startUnit: 33, endUnit: 40, themeColor: 0x0ea5e9, hexColor: '#0EA5E9', env: 'studio' as WorldEnvironmentType },
      { id: 'travel', name: 'Travel & Mastery', startUnit: 41, endUnit: 50, themeColor: 0xf59e0b, hexColor: '#F59E0B', env: 'airport' as WorldEnvironmentType },
    ];
    return specs.map((sp) => {
      const slice = units.filter((u) => u.unitNumber >= sp.startUnit && u.unitNumber <= sp.endUnit);
      const lessons = slice.flatMap((u) => u.lessons || []);
      const completedLessons = lessons.filter((l: any) => l.isCompleted).length;
      const totalLessons = lessons.length || 40;
      const hasCurrent = lessons.some((l: any) => l.isCurrent);
      const hasUnlocked = lessons.some((l: any) => l.isUnlocked);
      const status: WorldDestination['status'] =
        lessons.length > 0 && completedLessons === lessons.length
          ? 'completed'
          : hasCurrent
          ? 'active'
          : hasUnlocked
          ? 'unlocked'
          : 'locked';
      return { ...sp, status, completedLessons, totalLessons };
    });
  }, [units]);

  if (loading) {
    return <LearningPathSkeleton />;
  }

  const targetLang = user?.targetLanguage || 'es';
  const knownLang = user?.nativeLanguage || 'en';
  const knownMeta = getKnownLanguageMeta(knownLang);
  const targetLangMeta = getKnownLanguageMeta(targetLang);
  const languageName = targetLangMeta.name || 'Language';

  const completedCount = allLessons.filter((l) => l.isCompleted).length;
  const totalCount = allLessons.length || 250;
  const courseProgressPercent = Math.min(100, Math.round((completedCount / totalCount) * 100));

  const renderHeader = () => (
    <>
      {/* 1. Interactive 3D Hero Companion & Environment Stage */}
      <View style={styles.learnerBanner}>
        <View style={styles.heroStageBox}>
          <View style={styles.heroStageTopRow}>
            <View style={styles.heroOrbitPill}>
              <Sparkles size={12} color={COLORS.secondaryDark} />
              <Text style={styles.heroOrbitText}>Interactive 3D • Drag 360°</Text>
            </View>
            <View style={styles.streakBadgeRow}>
              <Flame size={15} color={COLORS.orange} fill={COLORS.orange} />
              <Text style={styles.streakBadgeText}>
                {user?.currentStreak ?? 1} Day Streak
              </Text>
            </View>
          </View>

          <CharacterView
            character="maya"
            mood="idle"
            width={Math.min(screenWidth - 64, 420)}
            height={205}
            showStage={true}
            environmentType={heroEnv}
            cameraPreset="fullBody"
            enableOrbit={true}
            roundMask={false}
            interactive={true}
            targetLanguage={targetLang}
            paused={!isScreenFocused}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.envChipsRow}
          >
            {(
              [
                { id: 'classroom', label: 'Classroom' },
                { id: 'studio', label: 'Studio' },
                { id: 'cafe', label: 'Café' },
                { id: 'city', label: 'City' },
                { id: 'airport', label: 'Airport' },
                { id: 'challenge', label: 'Arena' },
              ] as { id: WorldEnvironmentType; label: string }[]
            ).map((env) => {
              const active = heroEnv === env.id;
              return (
                <Pressable
                  key={env.id}
                  onPress={() => {
                    HapticsService.lightTap();
                    setHeroEnv(env.id);
                  }}
                  style={[styles.envChip, active && styles.envChipActive]}
                >
                  <Text style={[styles.envChipText, active && styles.envChipTextActive]}>
                    {env.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.heroInfoFooter}>
          <Text style={styles.learnerTitle}>
            {t(knownLang, 'home.welcome', { name: user?.displayName || 'Learner' })} ✨
          </Text>
          <Text style={styles.learnerSubtitle} numberOfLines={2}>
            {getCharacterQuote('maya', 'intro', targetLang)}
          </Text>
        </View>
      </View>

      {/* Known Language -> Learning Language Interactive Pair Bar */}
      <View style={styles.langPairBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Select known language"
          onPress={() => {
            HapticsService.lightTap();
            setShowKnownModal(true);
          }}
          style={styles.langPairBtn}
        >
          <Languages size={15} color={COLORS.secondaryDark} />
          <Text style={styles.langPairText}>
            {t(knownLang, 'home.iSpeak')}: {knownMeta.flag} {knownMeta.name} ▾
          </Text>
        </Pressable>

        <Text style={styles.langPairArrow}>→</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch course language"
          onPress={() => {
            HapticsService.lightTap();
            router.push('/(tabs)/courses');
          }}
          style={[styles.langPairBtn, { backgroundColor: '#F0FDF4', borderColor: '#86EFAC' }]}
        >
          <Text style={[styles.langPairText, { color: COLORS.primaryDark }]}>
            {t(knownLang, 'home.learning')}: {targetLangMeta.flag} {targetLangMeta.name} ▾
          </Text>
        </Pressable>
      </View>

      {lockedNotice ? (
        <View style={styles.lockedToast}>
          <Lock size={15} color={COLORS.accentDark} />
          <Text style={styles.lockedToastText}>{lockedNotice}</Text>
        </View>
      ) : null}

      {/* Interactive 3D Learning World Map */}
      <WorldMap3D
        width={Math.min(screenWidth - 32, 680)}
        height={285}
        destinations={worldDestinations}
        selectedDestinationId={selectedDestId}
        onSelectDestination={(dest) => {
          HapticsService.lightTap();
          setSelectedDestId(dest.id);
          const envByDest: Record<string, WorldEnvironmentType> = {
            village: 'classroom',
            vocab: 'city',
            cafe: 'cafe',
            grammar: 'classroom',
            studio: 'studio',
            travel: 'airport',
          };
          if (envByDest[dest.id]) setHeroEnv(envByDest[dest.id]);
        }}
        onEnterDestination={(dest) => {
          HapticsService.lightTap();
          const idx = units.findIndex((u) => u.unitNumber >= dest.startUnit);
          if (idx >= 0) {
            try {
              flatListRef.current?.scrollToIndex({ index: idx, animated: true });
            } catch {
              // ignore out-of-range scroll
            }
          }
        }}
      />

      {/* 2. Level Progress Card (Real Computed Progress) */}
      <View style={styles.levelCard}>
        <View style={styles.levelCardHeader}>
          <View style={styles.levelIconWrapper}>
            <Trophy size={20} color={COLORS.gold} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.levelLabel}>{t(knownLang, 'home.yourLevel')}</Text>
            <Text style={styles.levelValue}>
              {user?.learningLevel === 'intermediate'
                ? 'B1 Intermediate'
                : user?.learningLevel === 'elementary'
                ? 'A2 Elementary'
                : 'A1 Beginner'}{' '}
              • {completedCount}/{totalCount} lessons
            </Text>
          </View>
          <Text style={styles.levelPercentText}>{courseProgressPercent}%</Text>
        </View>

        <View style={styles.levelBarBackground}>
          <View style={[styles.levelBarFill, { width: `${Math.max(4, courseProgressPercent)}%` }]} />
        </View>
      </View>

      {/* 3. Interactive Your Skills Row */}
      <View style={styles.skillsSection}>
        <Text style={styles.sectionHeaderTitle}>{t(knownLang, 'home.yourSkills')}</Text>
        <View style={styles.skillsRow}>
          <Pressable
            onPress={() => handleSkillPress(1)}
            accessibilityRole="button"
            accessibilityLabel="Practice Vocabulary"
            style={styles.skillItem}
          >
            <View style={[styles.skillIconCircle, { backgroundColor: '#FFEDD5', borderColor: '#FDBA74', borderBottomColor: '#EA580C' }]}>
              <BookMarked size={22} color="#EA580C" />
            </View>
            <Text style={styles.skillLabel}>{t(knownLang, 'home.skillVocab')}</Text>
          </Pressable>

          <Pressable
            onPress={() => handleSkillPress(4)}
            accessibilityRole="button"
            accessibilityLabel="Practice Grammar"
            style={styles.skillItem}
          >
            <View style={[styles.skillIconCircle, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC', borderBottomColor: '#16A34A' }]}>
              <FileText size={22} color="#16A34A" />
            </View>
            <Text style={styles.skillLabel}>{t(knownLang, 'home.skillGrammar')}</Text>
          </Pressable>

          <Pressable
            onPress={() => handleSkillPress(2)}
            accessibilityRole="button"
            accessibilityLabel="Practice Listening"
            style={styles.skillItem}
          >
            <View style={[styles.skillIconCircle, { backgroundColor: '#E0F2FE', borderColor: '#7DD3FC', borderBottomColor: '#0284C7' }]}>
              <Headphones size={22} color="#0284C7" />
            </View>
            <Text style={styles.skillLabel}>{t(knownLang, 'home.skillListening')}</Text>
          </Pressable>

          <Pressable
            onPress={() => handleSkillPress(3)}
            accessibilityRole="button"
            accessibilityLabel="Practice Speaking"
            style={styles.skillItem}
          >
            <View style={[styles.skillIconCircle, { backgroundColor: '#FFE4E6', borderColor: '#FDA4AF', borderBottomColor: '#E11D48' }]}>
              <Mic size={22} color="#E11D48" />
            </View>
            <Text style={styles.skillLabel}>{t(knownLang, 'home.skillSpeaking')}</Text>
          </Pressable>
        </View>
      </View>

      {/* 4. Next Lesson Banner */}
      {activeLesson && (
        <View style={styles.nextLessonBanner}>
          <View style={styles.nextLessonThumbnail}>
            <Text style={{ fontSize: 32 }}>{courseData?.flagIcon || targetLangMeta.flag}</Text>
          </View>

          <View style={styles.nextLessonInfo}>
            <Text style={styles.nextLessonTag}>{t(knownLang, 'home.nextLesson')}</Text>
            <Text style={styles.nextLessonTitle} numberOfLines={1}>
              {activeLesson.title}
            </Text>
            <View style={styles.durationRow}>
              <Clock size={14} color={COLORS.grayText} />
              <Text style={styles.durationText}>5 min • +{activeLesson.xpReward || 15} XP</Text>
            </View>
          </View>

          <Pressable
            onPress={() => handleLessonNodePress(activeLesson, activeUnit)}
            style={styles.nextLessonButton}
            accessibilityRole="button"
            accessibilityLabel="Start next lesson"
          >
            <Text style={styles.nextLessonButtonText}>{t(knownLang, 'home.startBtn')}</Text>
          </Pressable>
        </View>
      )}
    </>
  );

  const WORLD_DISTRICTS = [
    'Beginner Village',
    'Vocabulary District',
    'Conversation Town',
    'Grammar Academy',
    'Pronunciation Studio',
    'Travel & Mastery Destination',
  ];

  const renderUnitItem = ({ item: unit, index: unitIdx }: { item: any; index: number }) => {
    const districtName = WORLD_DISTRICTS[Math.min(WORLD_DISTRICTS.length - 1, Math.floor((unit.unitNumber - 1) / 8))];
    return (
    <View key={unit.id} style={styles.unitContainer}>
      {/* World District & Unit Header Banner */}
      <View
        style={[
          styles.unitBanner,
          {
            backgroundColor: unit.themeColor || (unitIdx === 0 ? COLORS.primary : COLORS.secondary),
            borderColor: unitIdx === 0 ? COLORS.primaryDark : COLORS.secondaryDark,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <View style={styles.sectionBadge}>
            <Text style={styles.sectionBadgeText}>
              {districtName.toUpperCase()} • SECTION {Math.ceil(unit.unitNumber / 10)} ({unit.unitNumber <= 10 ? 'A1' : unit.unitNumber <= 20 ? 'A2' : unit.unitNumber <= 30 ? 'B1' : unit.unitNumber <= 40 ? 'B2' : 'C1'}) • UNIT {unit.unitNumber}
            </Text>
          </View>
          <Text style={styles.unitBannerTitle}>{unit.title}</Text>
          <Text style={styles.unitBannerDesc}>{unit.description}</Text>
        </View>

        <Pressable
          onPress={() => {
            HapticsService.lightTap();
            setGuidebookUnit(unit);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Open Unit ${unit.unitNumber} guidebook`}
          style={styles.guidebookButton}
        >
          <BookOpen size={20} color={COLORS.white} />
        </Pressable>
      </View>

      {/* Stepping-Stone Path */}
      <View style={styles.pathWrapper}>
        {(unit.lessons || []).map((lesson: any, lessonIdx: number) => {
          const offsets = [0, 46, 0, -46];
          const offsetX = offsets[lessonIdx % offsets.length];
          const isLastNode = lessonIdx === (unit.lessons || []).length - 1;

          return (
            <View
              key={lesson.id}
              style={[
                styles.nodeWrapper,
                { transform: [{ translateX: offsetX }] },
              ]}
            >
              {!isLastNode && (
                <View
                  style={[
                    styles.pathConnector,
                    lesson.isCompleted && styles.pathConnectorCompleted,
                  ]}
                />
              )}
              {lesson.isCurrent && (
                <View style={styles.startBadgeWrapper}>
                  <View style={styles.startBadge}>
                    <Text style={styles.startBadgeText}>START</Text>
                  </View>
                  <View style={styles.startBadgeArrow} />
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${lesson.title}, ${
                  lesson.isCompleted
                    ? 'Completed'
                    : lesson.isUnlocked
                    ? 'Available'
                    : 'Locked'
                }`}
                onPress={() => handleLessonNodePress(lesson, unit)}
                style={[
                  styles.lessonNode,
                  lesson.isCompleted && styles.lessonNodeCompleted,
                  lesson.isCurrent && styles.lessonNodeCurrent,
                  !lesson.isUnlocked && !lesson.isCompleted && styles.lessonNodeLocked,
                ]}
              >
                {/* Top Specular Sheen for 3D depth */}
                <View style={styles.stoneSheen} />
                {lesson.isCompleted ? (
                  <Check size={32} color={COLORS.white} strokeWidth={3.5} />
                ) : !lesson.isUnlocked ? (
                  <Lock size={28} color={COLORS.grayBorderDark} />
                ) : (
                  <Star size={34} color={COLORS.white} fill={COLORS.white} />
                )}
              </Pressable>

              {/* Best Score Badge / Repeat Indicator */}
              {lesson.bestScore > 0 ? (
                <View
                  style={[
                    styles.nodeScoreBadge,
                    lesson.isCompleted ? styles.nodeScoreBadgePass : styles.nodeScoreBadgeRepeat,
                  ]}
                >
                  {lesson.isCompleted ? (
                    <Trophy size={10} color="#854D0E" />
                  ) : null}
                  <Text
                    style={[
                      styles.nodeScoreBadgeText,
                      lesson.isCompleted ? styles.nodeScoreBadgePassText : styles.nodeScoreBadgeRepeatText,
                    ]}
                  >
                    {lesson.isCompleted ? `${lesson.bestScore}%` : `Repeat (${lesson.bestScore}%)`}
                  </Text>
                </View>
              ) : null}

              {/* Ground contact shadow under each 3D stepping stone island */}
              <View style={styles.stoneGroundShadow} />
            </View>
          );
        })}

        {/* Milestone Trophy Node at Unit Completion */}
        <View style={styles.unitMilestoneNode}>
          <View
            style={[
              styles.milestoneCircle,
              unit.lessons?.every((l: any) => l.isCompleted)
                ? styles.milestoneCompleted
                : styles.milestonePending,
            ]}
          >
            <Trophy
              size={28}
              color={unit.lessons?.every((l: any) => l.isCompleted) ? COLORS.white : COLORS.grayText}
            />
          </View>
          <Text style={styles.milestoneText}>
            {unit.lessons?.every((l: any) => l.isCompleted)
              ? 'Unit Mastered! 🏆'
              : `Complete Unit ${unit.unitNumber}`}
          </Text>
        </View>
      </View>
    </View>
    );
  };

  return (
    <View style={styles.container}>
      <HeaderBar />

      <FlatList
        ref={flatListRef}
        data={units}
        onScrollToIndexFailed={() => {}}
        keyExtractor={(item) => item.id || `unit-${item.unitNumber}`}
        renderItem={renderUnitItem}
        ListHeaderComponent={renderHeader}
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={styles.scrollContent}
        initialNumToRender={5}
        maxToRenderPerBatch={5}
        windowSize={7}
        removeClippedSubviews={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
          />
        }
      />

      {/* Maya 3D Character Pre-Lesson Intro Modal */}
      <CharacterIntroModal
        visible={Boolean(selectedLessonModal)}
        onClose={() => setSelectedLessonModal(null)}
        onStart={() => selectedLessonModal && handleStartLesson(selectedLessonModal.id)}
        lesson={selectedLessonModal}
        targetLanguage={targetLang}
        languageName={languageName}
      />

      {/* Known Language Selector Modal */}
      <KnownLanguagePickerModal
        visible={showKnownModal}
        currentKnownLang={knownLang}
        onSelect={(code) => {
          setKnownLanguage(code);
        }}
        onClose={() => setShowKnownModal(false)}
      />

      {/* Interactive Unit Guidebook Modal */}
      <Modal
        visible={Boolean(guidebookUnit)}
        transparent
        animationType="fade"
        onRequestClose={() => setGuidebookUnit(null)}
      >
        <View style={styles.guideOverlay}>
          <View style={styles.guideSheet}>
            <View style={styles.guideHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.guideBadge}>
                  UNIT {guidebookUnit?.unitNumber || 1} GUIDEBOOK
                </Text>
                <Text style={styles.guideTitle}>{guidebookUnit?.title || 'Unit Phrases'}</Text>
              </View>
              <Pressable
                onPress={() => setGuidebookUnit(null)}
                accessibilityRole="button"
                accessibilityLabel="Close guidebook"
                style={styles.guideCloseBtn}
              >
                <X size={20} color={COLORS.grayText} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 10 }}>
              {(() => {
                const langDef = ALL_LANGUAGE_DEFINITIONS[targetLang.toLowerCase()];
                const knownDef = ALL_LANGUAGE_DEFINITIONS[knownLang.toLowerCase()];
                const items = langDef?.units?.[guidebookUnit?.unitNumber || 1] || [];
                const culturalTip = langDef?.culturalTips?.[guidebookUnit?.unitNumber || 1];

                return (
                  <>
                    {culturalTip ? (
                      <View style={styles.guideTipCard}>
                        <Sparkles size={16} color={COLORS.goldDark} />
                        <Text style={styles.guideTipText}>{culturalTip}</Text>
                      </View>
                    ) : null}

                    {items.map((item, idx) => {
                      const conceptKey = (targetLang === 'en' ? item.target : item.english).toLowerCase().replace(/[?!.]/g, '').trim();
                      const knownMatch = knownDef?.units?.[guidebookUnit?.unitNumber || 1]?.find(
                        (k) => (knownLang === 'en' ? k.target : k.english).toLowerCase().replace(/[?!.]/g, '').trim() === conceptKey
                      );
                      const knownMeaning =
                        knownLang === 'en'
                          ? targetLang === 'en'
                            ? item.target
                            : item.english
                          : knownMatch?.target ||
                            COMMON_CONCEPT_TRANSLATIONS[knownLang]?.[conceptKey] ||
                            item.english;

                      return (
                        <Pressable
                          key={`gb-${idx}`}
                          onPress={() => SoundService.speak(item.target, { lang: targetLang }).catch(() => {})}
                          style={styles.guideWordRow}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.guideTargetWord}>{item.target}</Text>
                            {item.phonetic ? (
                              <Text style={styles.guidePhonetic}>[{item.phonetic}]</Text>
                            ) : null}
                            <Text style={styles.guideKnownWord}>
                              {knownMeta.flag} {knownMeaning}
                            </Text>
                          </View>
                          <View style={styles.guideSpeakBtn}>
                            <Volume2 size={18} color={COLORS.secondaryDark} />
                          </View>
                        </Pressable>
                      );
                    })}
                  </>
                );
              })()}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.grayText,
  },
  scrollContent: {
    paddingBottom: 80,
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  learnerBanner: {
    flexDirection: 'column',
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 14,
    padding: 14,
    borderRadius: 24,
    ...SHADOWS.card3D,
  },
  heroStageBox: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  heroStageTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    marginBottom: 4,
  },
  heroOrbitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroOrbitText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.secondaryDark,
  },
  envChipsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 6,
    paddingTop: 6,
  },
  envChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  envChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  envChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.charcoal,
  },
  envChipTextActive: {
    color: COLORS.white,
  },
  heroInfoFooter: {
    marginTop: 12,
    paddingHorizontal: 4,
  },
  pathConnector: {
    position: 'absolute',
    bottom: -24,
    width: 6,
    height: 28,
    borderRadius: 3,
    backgroundColor: '#E2E8F0',
    zIndex: -1,
  },
  pathConnectorCompleted: {
    backgroundColor: COLORS.primary,
  },
  learnerBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  learnerTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.charcoal,
  },
  learnerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.grayText,
    marginTop: 2,
  },
  streakBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#FCD34D',
    borderBottomWidth: 3,
    borderBottomColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  streakBadgeText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#D97706',
  },
  levelCard: {
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 24,
    ...SHADOWS.card3D,
  },
  levelCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  levelIconWrapper: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    borderBottomWidth: 3,
    borderBottomColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.grayText,
    textTransform: 'uppercase',
  },
  levelValue: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.charcoal,
  },
  levelPercentText: {
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.gold,
  },
  levelBarBackground: {
    height: 14,
    backgroundColor: '#E2E8F0',
    borderRadius: RADII.pill,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  levelBarFill: {
    height: '100%',
    backgroundColor: COLORS.gold,
    borderRadius: RADII.pill,
    borderTopWidth: 2,
    borderTopColor: 'rgba(255, 255, 255, 0.45)',
  },
  skillsSection: {
    marginHorizontal: 16,
    marginTop: 16,
  },
  sectionHeaderTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.charcoal,
    marginBottom: 10,
  },
  skillsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderRadius: 24,
    paddingVertical: 16,
    paddingHorizontal: 12,
    ...SHADOWS.card3D,
  },
  skillItem: {
    alignItems: 'center',
    flex: 1,
  },
  skillIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
  },
  skillLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.charcoal,
  },
  nextLessonBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 8,
    padding: 14,
    borderRadius: 24,
    ...SHADOWS.card3D,
  },
  nextLessonThumbnail: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderBottomWidth: 3,
    borderBottomColor: '#CBD5E1',
  },
  nextLessonInfo: {
    flex: 1,
    marginLeft: 12,
  },
  nextLessonTag: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
    textTransform: 'uppercase',
  },
  nextLessonTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.charcoal,
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  durationText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.grayText,
  },
  nextLessonButton: {
    backgroundColor: '#8B5CF6',
    borderWidth: 1.5,
    borderColor: '#A78BFA',
    borderBottomWidth: 4,
    borderBottomColor: '#6D28D9',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 18,
    ...SHADOWS.float,
  },
  nextLessonButtonText: {
    color: COLORS.white,
    fontWeight: '900',
    fontSize: 13,
  },
  unitContainer: {
    marginTop: 14,
    marginHorizontal: 16,
  },
  unitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    borderRadius: 26,
    borderWidth: 2,
    borderBottomWidth: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
  sectionBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  sectionBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.white,
    letterSpacing: 0.5,
  },
  unitBannerTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.white,
    letterSpacing: -0.3,
  },
  unitBannerDesc: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 3,
    fontWeight: '600',
  },
  guidebookButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(0, 0, 0, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  pathWrapper: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 20,
  },
  nodeWrapper: {
    alignItems: 'center',
    position: 'relative',
  },
  startBadgeWrapper: {
    position: 'absolute',
    top: -38,
    alignItems: 'center',
    zIndex: 10,
  },
  startBadge: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    ...SHADOWS.card3D,
  },
  startBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.primaryDark,
    letterSpacing: 0.8,
  },
  startBadgeArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#E2E8F0',
    marginTop: -1,
  },
  lessonNode: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: COLORS.primary,
    borderWidth: 3,
    borderColor: COLORS.primaryLight,
    borderBottomWidth: 7,
    borderBottomColor: COLORS.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 6,
  },
  lessonNodeCompleted: {
    backgroundColor: COLORS.gold,
    borderColor: '#FDE68A',
    borderBottomColor: COLORS.goldDark,
  },
  lessonNodeCurrent: {
    transform: [{ scale: 1.06 }],
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 8,
  },
  lessonNodeLocked: {
    backgroundColor: '#E2E8F0',
    borderColor: '#CBD5E1',
    borderBottomWidth: 6,
    borderBottomColor: '#94A3B8',
  },
  stoneGroundShadow: {
    width: 64,
    height: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.12)',
    marginTop: 4,
    alignSelf: 'center',
  },
  stoneSheen: {
    position: 'absolute',
    top: 5,
    width: 48,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  nodeScoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    marginTop: 6,
    borderWidth: 1,
    alignSelf: 'center',
    zIndex: 10,
  },
  nodeScoreBadgePass: {
    backgroundColor: '#FEF9C3',
    borderColor: '#FACC15',
  },
  nodeScoreBadgeRepeat: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
  },
  nodeScoreBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  nodeScoreBadgePassText: {
    color: '#854D0E',
  },
  nodeScoreBadgeRepeatText: {
    color: '#B45309',
  },
  unitMilestoneNode: {
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  milestoneCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  milestoneCompleted: {
    backgroundColor: COLORS.gold,
    borderColor: '#FEF08A',
    borderBottomColor: COLORS.goldDark,
    ...SHADOWS.float,
  },
  milestonePending: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
    borderBottomColor: '#CBD5E1',
  },
  milestoneText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.charcoal,
    marginTop: 8,
  },
  langPairBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 12,
    gap: 8,
  },
  langPairBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#93C5FD',
  },
  langPairText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.secondaryDark,
  },
  langPairArrow: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.grayText,
  },
  lockedToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
  },
  lockedToastText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.accentDark,
  },
  guideOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  guideSheet: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: COLORS.white,
    borderRadius: 24,
    padding: 18,
    borderWidth: 2,
    borderColor: COLORS.grayBorder,
  },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  guideBadge: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.primaryDark,
    letterSpacing: 0.6,
  },
  guideTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.charcoal,
    marginTop: 2,
  },
  guideCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTipCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEFCE8',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#FDE047',
  },
  guideTipText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.charcoal,
    lineHeight: 18,
  },
  guideWordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    borderColor: COLORS.grayBorder,
  },
  guideTargetWord: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.charcoal,
  },
  guidePhonetic: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.secondaryDark,
    marginTop: 1,
  },
  guideKnownWord: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.grayText,
    marginTop: 3,
  },
  guideSpeakBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.secondaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
});
