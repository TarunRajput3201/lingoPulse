import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Check, Globe2, Languages, Search, X } from 'lucide-react-native';
import { COLORS, RADII, SHADOWS, TYPOGRAPHY, LAYOUT } from '../../src/constants/theme';
import { Button3D } from '../../src/components/Button3D';
import { CharacterView } from '../../src/components/character/CharacterView';
import { useAuth } from '../../src/context/AuthContext';
import { HapticsService } from '../../src/services/hapticsService';
import { StorageService } from '../../src/services/storageService';
import {
  KNOWN_LANGUAGES,
  getKnownLanguageMeta,
  t,
} from '../../src/utils/i18n';

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, completeOnboarding } = useAuth();

  const [step, setStep] = useState(1);
  const [knownLanguage, setKnownLanguage] = useState<string>(
    user?.nativeLanguage || 'en'
  );
  const [knownSearch, setKnownSearch] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('fr');
  const [learningLevel, setLearningLevel] = useState('beginner');
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(10);
  const [submitting, setSubmitting] = useState(false);

  const languages = [
    { code: 'fr', name: 'French', nativeName: 'Français', flag: '🇫🇷' },
    { code: 'es', name: 'Spanish', nativeName: 'Español', flag: '🇪🇸' },
    { code: 'de', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪' },
    { code: 'it', name: 'Italian', nativeName: 'Italiano', flag: '🇮🇹' },
    { code: 'ja', name: 'Japanese', nativeName: '日本語', flag: '🇯🇵' },
    { code: 'zh', name: 'Chinese', nativeName: '中文', flag: '🇨🇳' },
    { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧' },
    { code: 'ko', name: 'Korean', nativeName: '한국어', flag: '🇰🇷' },
    { code: 'pt', name: 'Portuguese', nativeName: 'Português', flag: '🇧🇷' },
    { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
    { code: 'ar', name: 'Arabic', nativeName: 'العربية', flag: '🇸🇦' },
    { code: 'ru', name: 'Russian', nativeName: 'Русский', flag: '🇷🇺' },
  ];

  const levels = [
    { id: 'beginner', title: 'Absolute Beginner', desc: 'Starting from scratch with core words & greetings' },
    { id: 'elementary', title: 'A2 Elementary', desc: 'Can introduce myself & use everyday phrases' },
    { id: 'intermediate', title: 'B1 Intermediate', desc: 'Can hold casual conversations comfortably' },
  ];

  const goals = [
    { minutes: 5, label: 'Casual', desc: '5 min / day • Light habit' },
    { minutes: 10, label: 'Regular', desc: '10 min / day • Recommended' },
    { minutes: 15, label: 'Serious', desc: '15 min / day • Rapid progress' },
    { minutes: 20, label: 'Intense', desc: '20 min / day • Total immersion' },
  ];

  const filteredKnownLanguages = useMemo(() => {
    const q = knownSearch.trim().toLowerCase();
    if (!q) return KNOWN_LANGUAGES.slice(0, 12);
    return KNOWN_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [knownSearch]);

  const knownMeta = getKnownLanguageMeta(knownLanguage);
  const selectedLang = languages.find((l) => l.code === targetLanguage) || languages[0];

  const handleSelectKnownLanguage = (code: string) => {
    HapticsService.lightTap();
    setKnownLanguage(code);
    // Avoid default target == known language
    if (targetLanguage === code) {
      setTargetLanguage(code === 'en' ? 'fr' : 'en');
    }
  };

  const handleNext = async () => {
    HapticsService.lightTap();
    if (step < 4) {
      setStep(step + 1);
    } else {
      setSubmitting(true);
      try {
        await StorageService.setItem('lingopulse_active_known_lang', knownLanguage);
        await StorageService.setItem('lingopulse_active_target_lang', targetLanguage);
        await StorageService.setItem(
          'lingopulse_active_course_code',
          `${targetLanguage}-${knownLanguage}`
        );
        await completeOnboarding({
          nativeLanguage: knownLanguage,
          targetLanguage,
          learningLevel,
          dailyGoalMinutes,
        });
        HapticsService.success();
        router.replace('/(tabs)');
      } catch (e) {
        console.error('[Onboarding] Error:', e);
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleBack = () => {
    HapticsService.lightTap();
    if (step > 1) {
      setStep(step - 1);
    }
  };

  return (
    <View style={styles.container}>
      {/* Progress Header */}
      <View style={[styles.header, { paddingTop: Math.max(50, insets.top + 12) }]}>
        <View style={styles.headerInner}>
          {step > 1 ? (
            <Pressable
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              style={styles.backBtn}
            >
              <ArrowLeft size={20} color={COLORS.charcoal} strokeWidth={2.5} />
            </Pressable>
          ) : null}
          <View style={styles.progressBarBackground}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${(step / 4) * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.stepCounterText}>Step {step} of 4</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 140 }]}>
        {/* STEP 1: Known / Native Language */}
        {step === 1 && (
          <View style={styles.stepContainer}>
            <View style={styles.titleRow}>
              <View style={styles.globeBadge}>
                <Languages size={24} color={COLORS.secondaryDark} />
              </View>
              <Text style={styles.screenHeading}>
                {t(knownLanguage, 'onboarding.knownTitle')}
              </Text>
              <Text style={styles.screenSubheading}>
                {t(knownLanguage, 'onboarding.knownSubtitle')}
              </Text>
            </View>

            <View style={styles.searchBar}>
              <Search size={16} color={COLORS.grayText} />
              <TextInput
                value={knownSearch}
                onChangeText={setKnownSearch}
                placeholder="Search any of 38 known languages..."
                placeholderTextColor={COLORS.grayLight}
                style={styles.searchInput}
                autoCorrect={false}
              />
              {knownSearch ? (
                <Pressable onPress={() => setKnownSearch('')} hitSlop={8}>
                  <X size={15} color={COLORS.grayText} />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.languageGrid}>
              {filteredKnownLanguages.map((lang) => {
                const isSelected = knownLanguage === lang.code;
                return (
                  <Pressable
                    key={`known-${lang.code}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`Known language: ${lang.name}`}
                    onPress={() => handleSelectKnownLanguage(lang.code)}
                    style={[
                      styles.gridCard,
                      isSelected && styles.gridCardSelected,
                    ]}
                  >
                    <Text style={styles.flagEmoji}>{lang.flag}</Text>
                    <Text style={[styles.gridCardTitle, isSelected && styles.gridCardTitleSelected]}>
                      {lang.name}
                    </Text>
                    <Text style={styles.gridCardNative}>{lang.nativeName}</Text>

                    {isSelected ? (
                      <View style={styles.selectedCheckBadge}>
                        <Check size={14} color={COLORS.white} strokeWidth={3} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.mayaBanner}>
              <CharacterView
                character="maya"
                mood="idle"
                size={84}
                roundMask={false}
                showStage={true}
                interactive={true}
                targetLanguage={targetLanguage}
              />
              <View style={styles.mayaSpeechBubble}>
                <Text style={styles.mayaSpeechTitle}>
                  {knownMeta.flag} {knownMeta.name} ({knownMeta.nativeName})
                </Text>
                <Text style={styles.mayaSpeechText}>
                  {t(knownLanguage, 'onboarding.knownSubtitle')}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* STEP 2: Target Language to Learn */}
        {step === 2 && (
          <View style={styles.stepContainer}>
            <View style={styles.titleRow}>
              <View style={styles.globeBadge}>
                <Globe2 size={24} color={COLORS.secondaryDark} />
              </View>
              <Text style={styles.screenHeading}>
                {t(knownLanguage, 'onboarding.targetTitle')}
              </Text>
              <Text style={styles.screenSubheading}>
                {t(knownLanguage, 'onboarding.targetSubtitle', {
                  knownLang: knownMeta.nativeName,
                })}
              </Text>
            </View>

            <View style={styles.languageGrid}>
              {languages.map((lang) => {
                const isSelected = targetLanguage === lang.code;
                const isSameAsKnown = knownLanguage === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      HapticsService.lightTap();
                      setTargetLanguage(lang.code);
                    }}
                    style={[
                      styles.gridCard,
                      isSelected && styles.gridCardSelected,
                    ]}
                  >
                    <Text style={styles.flagEmoji}>{lang.flag}</Text>
                    <Text style={[styles.gridCardTitle, isSelected && styles.gridCardTitleSelected]}>
                      {lang.name}
                    </Text>
                    <Text style={styles.gridCardNative}>
                      {isSameAsKnown ? 'Already Known (Refresher)' : lang.nativeName}
                    </Text>

                    {isSelected ? (
                      <View style={styles.selectedCheckBadge}>
                        <Check size={14} color={COLORS.white} strokeWidth={3} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.mayaBanner}>
              <CharacterView
                character="maya"
                mood="celebrate"
                size={84}
                roundMask={false}
                showStage={true}
                interactive={true}
                targetLanguage={targetLanguage}
              />
              <View style={styles.mayaSpeechBubble}>
                <Text style={styles.mayaSpeechTitle}>
                  {knownMeta.flag} → {selectedLang.flag}
                </Text>
                <Text style={styles.mayaSpeechText}>
                  {t(knownLanguage, 'courses.learnFrom', {
                    target: selectedLang.name,
                    known: knownMeta.nativeName,
                  })}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* STEP 3: Level */}
        {step === 3 && (
          <View style={styles.stepContainer}>
            <View style={{ alignItems: 'center', marginBottom: 16 }}>
              <CharacterView
                character="pip"
                mood="idle"
                size={96}
                roundMask={false}
                showStage={true}
                interactive={true}
                message="How much do you already know?"
              />
            </View>
            <Text style={styles.screenHeading}>
              {t(knownLanguage, 'onboarding.levelTitle')}
            </Text>

            <View style={styles.cardsList}>
              {levels.map((lvl) => {
                const isSelected = learningLevel === lvl.id;
                return (
                  <Pressable
                    key={lvl.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      HapticsService.lightTap();
                      setLearningLevel(lvl.id);
                    }}
                    style={[
                      styles.choiceCard,
                      isSelected && styles.choiceCardSelected,
                    ]}
                  >
                    <View style={styles.cardInfo}>
                      <Text style={[styles.cardTitle, isSelected && styles.cardTitleSelected]}>
                        {lvl.title}
                      </Text>
                      <Text style={styles.cardDesc}>{lvl.desc}</Text>
                    </View>
                    {isSelected ? (
                      <View style={styles.checkBadge}>
                        <Check size={16} color={COLORS.white} strokeWidth={3} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* STEP 4: Daily Goal */}
        {step === 4 && (
          <View style={styles.stepContainer}>
            <View style={{ alignItems: 'center', marginBottom: 16 }}>
              <CharacterView
                character="pip"
                mood="celebrate"
                size={96}
                roundMask={false}
                showStage={true}
                interactive={true}
                message="Set a daily goal that fits your routine!"
              />
            </View>
            <Text style={styles.screenHeading}>
              {t(knownLanguage, 'onboarding.goalTitle')}
            </Text>

            <View style={styles.cardsList}>
              {goals.map((g) => {
                const isSelected = dailyGoalMinutes === g.minutes;
                return (
                  <Pressable
                    key={g.minutes}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      HapticsService.lightTap();
                      setDailyGoalMinutes(g.minutes);
                    }}
                    style={[
                      styles.choiceCard,
                      isSelected && styles.choiceCardSelected,
                    ]}
                  >
                    <View style={styles.cardInfo}>
                      <Text style={[styles.cardTitle, isSelected && styles.cardTitleSelected]}>
                        {g.label} ({g.minutes} min)
                      </Text>
                      <Text style={styles.cardDesc}>{g.desc}</Text>
                    </View>
                    {isSelected ? (
                      <View style={styles.checkBadge}>
                        <Check size={16} color={COLORS.white} strokeWidth={3} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Floating Bottom Sticky Bar */}
      <View
        style={[
          styles.footerBar,
          { paddingBottom: Math.max(16, insets.bottom + 12) },
        ]}
      >
        <View style={styles.footerInner}>
          <Button3D
            title={
              step === 1
                ? t(knownLanguage, 'onboarding.continue')
                : step === 2
                ? t(knownLanguage, 'onboarding.startLearning')
                : step === 4
                ? submitting
                  ? 'Creating Adventure...'
                  : t(knownLanguage, 'onboarding.complete')
                : t(knownLanguage, 'onboarding.nextStep')
            }
            variant="primary"
            onPress={handleNext}
            disabled={submitting}
            fullWidth
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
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
  stepCounterText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.grayText,
  },
  content: {
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  stepContainer: {
    width: '100%',
  },
  titleRow: {
    alignItems: 'center',
    marginBottom: 16,
  },
  globeBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  screenHeading: {
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.charcoal,
    textAlign: 'center',
  },
  screenSubheading: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.grayText,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 19,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1.5,
    borderColor: COLORS.grayBorder,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.charcoal,
  },
  languageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  gridCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 16,
    paddingHorizontal: 8,
    alignItems: 'center',
    position: 'relative',
    ...SHADOWS.card3D,
  },
  gridCardSelected: {
    backgroundColor: '#F0F9FF',
    borderColor: COLORS.secondaryDark,
    borderBottomColor: '#0284C7',
    borderBottomWidth: 5,
  },
  flagEmoji: {
    fontSize: 34,
    marginBottom: 6,
  },
  gridCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.charcoal,
    textAlign: 'center',
  },
  gridCardTitleSelected: {
    color: COLORS.secondaryDark,
    fontWeight: '900',
  },
  gridCardNative: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.grayText,
    marginTop: 2,
    textAlign: 'center',
  },
  selectedCheckBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.secondaryDark,
    borderWidth: 1.5,
    borderColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mayaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 26,
    padding: 16,
    gap: 14,
    marginTop: 10,
    ...SHADOWS.card3D,
  },
  mayaSpeechBubble: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  mayaSpeechTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.charcoal,
  },
  mayaSpeechText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  cardsList: {
    gap: 12,
    marginTop: 16,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 12,
    ...SHADOWS.card3D,
  },
  choiceCardSelected: {
    backgroundColor: '#F0FDF4',
    borderColor: COLORS.primaryDark,
    borderBottomColor: '#15803D',
    borderBottomWidth: 5,
  },
  cardInfo: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.charcoal,
  },
  cardTitleSelected: {
    color: COLORS.primaryDark,
  },
  cardDesc: {
    fontSize: 13,
    color: COLORS.grayText,
    marginTop: 4,
  },
  checkBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 2,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 20,
    paddingTop: 12,
    ...SHADOWS.float,
  },
  footerInner: {
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
});
