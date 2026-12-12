import {
  Course,
  Unit,
  Lesson,
  Exercise,
  LanguageDefinition,
  VocabularyItem,
  MatchingPair,
} from './types';
import { UNIT_THEMES } from './unitThemes';
import {
  t,
  getKnownLanguageMeta,
  normalizeLangCode,
  COMMON_CONCEPT_TRANSLATIONS,
} from '../../utils/i18n';

interface KnownMeaningEntry {
  word: string;
  sentence: string;
}

function normConcept(text?: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:'"()\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class CurriculumGenerator {
  private static buildKnownMap(
    knownLangDef?: LanguageDefinition
  ): Map<string, KnownMeaningEntry> {
    const map = new Map<string, KnownMeaningEntry>();
    if (!knownLangDef) return map;
    const isEngModule = knownLangDef.toLanguage.toLowerCase() === 'en';
    for (const unitKey of Object.keys(knownLangDef.units)) {
      const items = knownLangDef.units[Number(unitKey)] || [];
      for (const item of items) {
        const conceptKey = normConcept(isEngModule ? item.target : item.english);
        if (conceptKey && !map.has(conceptKey)) {
          map.set(conceptKey, {
            word: item.target,
            sentence: item.exampleSentenceTarget || item.target,
          });
        }
      }
    }
    return map;
  }

  private static resolveMeaning(
    item: VocabularyItem,
    sourceIsEnglishTarget: boolean,
    knownCode: string,
    knownMap: Map<string, KnownMeaningEntry>,
    sentence = false
  ): string {
    // English module stores Spanish meanings in item.english while target holds English word
    const englishConceptWord = sourceIsEnglishTarget ? item.target : item.english;
    const englishConceptSentence = sourceIsEnglishTarget
      ? item.exampleSentenceTarget
      : item.exampleSentenceEnglish;

    if (knownCode === 'en') {
      return sentence ? englishConceptSentence : englishConceptWord;
    }

    if (sourceIsEnglishTarget && knownCode === 'es') {
      return sentence ? item.exampleSentenceEnglish : item.english;
    }

    const key = normConcept(englishConceptWord);
    const matched = knownMap.get(key);
    if (matched) {
      if (sentence && matched.sentence) {
        return matched.sentence;
      }
      if (!sentence && matched.word) {
        return matched.word;
      }
    }

    if (!sentence) {
      const dictHit = COMMON_CONCEPT_TRANSLATIONS[knownCode]?.[key];
      if (dictHit) return dictHit;
    }

    return sentence ? englishConceptSentence : englishConceptWord;
  }

  public static generateCourse(
    langDef: LanguageDefinition,
    knownLangDef?: LanguageDefinition
  ): Course {
    const knownCode = normalizeLangCode(knownLangDef?.toLanguage || 'en');
    const knownMap = this.buildKnownMap(knownLangDef);
    const knownMeta = getKnownLanguageMeta(knownCode);
    const courseId =
      knownCode === 'en'
        ? `course-${langDef.code}`
        : `course-${langDef.toLanguage}-from-${knownCode}`;
    const units: Unit[] = [];
    const cumulativeVocab: VocabularyItem[] = [];

    // Iterate through all 50 units
    for (let u = 1; u <= 50; u++) {
      const theme = UNIT_THEMES[u - 1];
      const unitVocab = langDef.units[u] || [];
      cumulativeVocab.push(...unitVocab);

      const unitId = `unit-${langDef.toLanguage}-${u}`;
      const lessons: Lesson[] = [];

      // Exactly 5 sections per unit
      for (let s = 1; s <= 5; s++) {
        const lessonId = `lesson-${langDef.toLanguage}-${u * 100 + s}`;
        const isCheckpoint = s === 5;
        const stepName =
          s === 1
            ? 'Step 1: Introduction & Single-Word Recognition'
            : s === 2
            ? 'Step 2: Listening & Audio Comprehension'
            : s === 3
            ? 'Step 3: Association & Spoken Practice'
            : s === 4
            ? 'Step 4: Word Order & Sentence Context'
            : 'Step 5: Unit Checkpoint & Cumulative Synthesis';

        const exercises: Exercise[] = this.generateExercisesForSection(
          u,
          s,
          lessonId,
          langDef,
          unitVocab,
          cumulativeVocab,
          knownCode,
          knownMeta.name,
          knownMap
        );

        lessons.push({
          id: lessonId,
          unitId,
          lessonNumber: s, // 1 to 5 per unit
          title: `${theme.title.split(':')[1]?.trim() || theme.title} — ${stepName.split(':')[1]?.trim() || stepName}`,
          type: isCheckpoint ? 'checkpoint' : 'standard',
          xpReward: isCheckpoint ? 25 : 15 + (s - 1) * 2,
          order: s,
          status: 'published',
          exercises,
        });
      }

      units.push({
        id: unitId,
        courseId,
        unitNumber: u,
        title: theme.title,
        description: theme.description,
        themeColor: theme.themeColor,
        icon: theme.icon,
        status: 'published',
        lessons,
      });
    }

    return {
      _id: courseId,
      id: courseId,
      code: knownCode === 'en' ? langDef.code : `${langDef.toLanguage}-${knownCode}`,
      title: langDef.title,
      description:
        knownCode === 'en'
          ? langDef.description
          : t(knownCode, 'courses.learnFrom', {
              target: langDef.title.replace(/ Academy$/, ''),
              known: knownMeta.nativeName,
            }),
      fromLanguage: knownCode,
      toLanguage: langDef.toLanguage,
      flagIcon: langDef.flagIcon,
      level: langDef.level,
      status: 'published',
      order: langDef.order,
      totalUnits: units.length,
      totalLessons: units.reduce((acc, u) => acc + u.lessons.length, 0),
      nativeName: langDef.nativeName,
      isRTL: langDef.isRTL,
      region: langDef.region,
      units,
    };
  }

  private static generateExercisesForSection(
    unitNumber: number,
    sectionNumber: number,
    lessonId: string,
    langDef: LanguageDefinition,
    unitVocab: VocabularyItem[],
    cumulativeVocab: VocabularyItem[],
    knownCode: string,
    knownLangName: string,
    knownMap: Map<string, KnownMeaningEntry>
  ): Exercise[] {
    const exercises: Exercise[] = [];
    const lang = langDef.toLanguage;
    const targetLangName = langDef.title.split(' ')[0];
    const sourceIsEngTarget = lang.toLowerCase() === 'en';
    const vLen = unitVocab.length || 1;

    // Helper to get vocab item deterministically
    const getV = (offset: number): VocabularyItem => {
      const idx = ((sectionNumber - 1) * 2 + offset) % vLen;
      return (
        unitVocab[idx] ||
        unitVocab[0] || {
          target: 'Bonjour',
          english: 'Hello',
          phonetic: 'bon-ZHOOR',
          partOfSpeech: 'phrase',
          exampleSentenceTarget: 'Bonjour, comment allez-vous ?',
          exampleSentenceEnglish: 'Hello, how are you?',
          blankSentence: '___, comment allez-vous ?',
          missingWord: 'Bonjour',
          distractors: ['Au revoir', 'Merci', 'Oui'],
        }
      );
    };

    const getMeaning = (item: VocabularyItem, sentence = false) =>
      this.resolveMeaning(item, sourceIsEngTarget, knownCode, knownMap, sentence);

    // Helper to get 3 familiar distractors
    const getFamiliarDistractors = (targetWord: string, isKnownMeaning = false): string[] => {
      const pool = cumulativeVocab
        .map((item) => (isKnownMeaning ? getMeaning(item, false) : item.target))
        .filter((w) => w.toLowerCase() !== targetWord.toLowerCase());
      const unique = Array.from(new Set(pool));
      if (unique.length >= 3) {
        return unique.slice(-3);
      }
      return isKnownMeaning
        ? [
            COMMON_CONCEPT_TRANSLATIONS[knownCode]?.goodbye || 'Goodbye',
            COMMON_CONCEPT_TRANSLATIONS[knownCode]?.please || 'Please',
            COMMON_CONCEPT_TRANSLATIONS[knownCode]?.['thank you'] || 'Thank you',
          ]
        : ['Merci', 'Oui', 'Non'];
    };

    // 15 varied exercises:
    // Q1: MULTIPLE_CHOICE (Known meaning to Target word recognition)
    const v1 = getV(0);
    const v1Meaning = getMeaning(v1, false);
    const q1Distractors = getFamiliarDistractors(v1.target, false);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-1`,
      lessonId,
      type: 'MULTIPLE_CHOICE',
      prompt: t(knownCode, 'ex.mcPrompt', { targetLang: targetLangName, meaning: v1Meaning }),
      instruction: t(knownCode, 'ex.mcInstruction', { knownLang: knownLangName }),
      order: 1,
      explanation: t(knownCode, 'ex.meaningExplain', {
        targetWord: v1.target,
        meaning: v1Meaning,
      }),
      data: {
        correctOptionId: `opt-1-correct`,
        options: [
          { id: 'opt-1-correct', text: v1.target },
          { id: 'opt-1-dist-1', text: q1Distractors[0] },
          { id: 'opt-1-dist-2', text: q1Distractors[1] },
          { id: 'opt-1-dist-3', text: q1Distractors[2] },
        ].sort((a, b) => a.text.localeCompare(b.text)),
      },
    });

    // Q2: FILL_IN_THE_BLANK (Missing word in context)
    const v2 = getV(1);
    const v2KnownSentence = getMeaning(v2, true);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-2`,
      lessonId,
      type: 'FILL_IN_THE_BLANK',
      prompt: t(knownCode, 'ex.fillPrompt'),
      instruction: t(knownCode, 'ex.fillInstruction'),
      order: 2,
      explanation: `"${v2.exampleSentenceTarget}" — "${v2KnownSentence}"`,
      data: {
        sentenceWithBlank: v2.blankSentence,
        acceptableAnswers: [v2.missingWord, v2.missingWord.toLowerCase()],
        options: [v2.missingWord, ...v2.distractors]
          .sort()
          .map((w, i) => ({ id: `opt-b-${i}`, text: w })),
      },
    });

    // Q3: MATCHING_PAIRS (4 pairs)
    const p1 = getV(0);
    const p2 = getV(1);
    const p3 = getV(2);
    const p4 = getV(3);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-3`,
      lessonId,
      type: 'MATCHING_PAIRS',
      prompt: t(knownCode, 'ex.matchPrompt', { targetLang: targetLangName, knownLang: knownLangName }),
      instruction: t(knownCode, 'ex.matchInstruction'),
      order: 3,
      explanation: `${p1.target} = ${getMeaning(p1)} • ${p2.target} = ${getMeaning(p2)}`,
      data: {
        pairs: [
          { id: `pair-1`, leftText: p1.target, rightText: getMeaning(p1) },
          { id: `pair-2`, leftText: p2.target, rightText: getMeaning(p2) },
          { id: `pair-3`, leftText: p3.target, rightText: getMeaning(p3) },
          { id: `pair-4`, leftText: p4.target, rightText: getMeaning(p4) },
        ],
      },
    });

    // Q4: TRANSLATION (Known Language to Target Language)
    const v4 = getV(1);
    const v4Meaning = getMeaning(v4, false);
    const q4Answers = [
      v4.target,
      v4.target.toLowerCase(),
      v4.target.replace(/[.!?¿¡]/g, ''),
    ];
    if (v4.target.toLowerCase().includes('mucho gusto')) {
      q4Answers.push('Encantado, soy David', 'encantado, soy david', 'Mucho gusto, soy David');
    }
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-4`,
      lessonId,
      type: 'TRANSLATION',
      prompt: t(knownCode, 'ex.translatePrompt', { targetLang: targetLangName, meaning: v4Meaning }),
      instruction: t(knownCode, 'ex.translateInstruction', { targetLang: targetLangName }),
      order: 4,
      explanation: t(knownCode, 'ex.meansExplain', {
        meaning: v4Meaning,
        targetWord: v4.target,
      }),
      data: {
        acceptableAnswers: q4Answers,
      },
    });

    // Q5: WORD_ORDER (Scrambled phrase tokens)
    const v5 = getV(3);
    const v5KnownSentence = getMeaning(v5, true);
    const v5Tokens = v5.exampleSentenceTarget.replace(/[.,!?;¿¡]/g, '').split(/\s+/).filter(Boolean);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-5`,
      lessonId,
      type: 'WORD_ORDER',
      prompt: t(knownCode, 'ex.orderPrompt'),
      instruction: t(knownCode, 'ex.orderInstruction'),
      order: 5,
      explanation: `"${v5.exampleSentenceTarget}" (${v5KnownSentence})`,
      data: {
        sourcePrompt: v5KnownSentence,
        fullSentence: v5.exampleSentenceTarget,
        scrambledWords: [...v5Tokens].sort(() => 0.5 - Math.random()),
        correctOrder: v5Tokens,
      },
    });

    // Q6: LISTENING_COMPREHENSION
    const v6 = getV(4);
    const v6Meaning = getMeaning(v6, false);
    const q6Distractors = getFamiliarDistractors(v6.target);
    const q6AudioUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(v6.target)}&tl=${lang === 'fa' ? 'ur' : lang}&client=tw-ob`;
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-6`,
      lessonId,
      type: 'LISTENING_COMPREHENSION',
      prompt: t(knownCode, 'ex.listenPrompt'),
      instruction: t(knownCode, 'ex.listenInstruction'),
      audioUrl: q6AudioUrl,
      order: 6,
      explanation: `"${v6.target}" (${v6Meaning})`,
      data: {
        audioUrl: q6AudioUrl,
        transcript: v6.target,
        correctOptionId: 'opt-6-correct',
        options: [
          { id: 'opt-6-correct', text: v6.target },
          { id: 'opt-6-dist-1', text: q6Distractors[0] },
          { id: 'opt-6-dist-2', text: q6Distractors[1] },
          { id: 'opt-6-dist-3', text: q6Distractors[2] },
        ].sort((a, b) => a.text.localeCompare(b.text)),
      },
    });

    // Q7: TRUE_FALSE
    const v7 = getV(5);
    const v7Meaning = getMeaning(v7, false);
    const isTrueVal = (unitNumber + sectionNumber) % 2 === 0;
    const q7Distractor = getFamiliarDistractors(v7Meaning, true)[0];
    const statedMeaning = isTrueVal ? v7Meaning : q7Distractor;
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-7`,
      lessonId,
      type: 'TRUE_FALSE',
      prompt: t(knownCode, 'ex.tfPrompt', {
        targetLang: targetLangName,
        targetWord: v7.target,
        meaning: statedMeaning,
      }),
      instruction: t(knownCode, 'ex.tfInstruction'),
      order: 7,
      explanation: t(knownCode, 'ex.meaningExplain', {
        targetWord: v7.target,
        meaning: v7Meaning,
      }),
      data: {
        statement: `"${v7.target}" = "${statedMeaning}"`,
        isTrue: isTrueVal,
      },
    });

    // Q8: SPEAKING_PRONUNCIATION
    const v8 = getV(6);
    const q8AudioUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(v8.target)}&tl=${lang === 'fa' ? 'ur' : lang}&client=tw-ob`;
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-8`,
      lessonId,
      type: 'SPEAKING_PRONUNCIATION',
      prompt: t(knownCode, 'ex.speakPrompt'),
      instruction: t(knownCode, 'ex.speakInstruction'),
      audioUrl: q8AudioUrl,
      order: 8,
      explanation: `[${v8.phonetic || v8.target}] — ${getMeaning(v8, false)}`,
      data: {
        phraseToSpeak: v8.target,
        phoneticGuide: v8.phonetic || v8.target,
        audioUrl: q8AudioUrl,
      },
    });

    // Q9: MULTIPLE_CHOICE (Known meaning to Target Language recognition)
    const v9 = getV(7);
    const v9Meaning = getMeaning(v9, false);
    const q9Distractors = getFamiliarDistractors(v9.target);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-9`,
      lessonId,
      type: 'MULTIPLE_CHOICE',
      prompt: t(knownCode, 'ex.whichMeansPrompt', { meaning: v9Meaning }),
      instruction: t(knownCode, 'ex.whichMeansInstruction', { targetLang: targetLangName }),
      order: 9,
      explanation: t(knownCode, 'ex.meansExplain', {
        meaning: v9Meaning,
        targetWord: v9.target,
      }),
      data: {
        correctOptionId: 'opt-9-correct',
        options: [
          { id: 'opt-9-correct', text: v9.target },
          { id: 'opt-9-dist-1', text: q9Distractors[0] },
          { id: 'opt-9-dist-2', text: q9Distractors[1] },
          { id: 'opt-9-dist-3', text: q9Distractors[2] },
        ].sort((a, b) => a.text.localeCompare(b.text)),
      },
    });

    // Q10: FILL_IN_THE_BLANK (Grammar / missing word)
    const v10 = getV(8);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-10`,
      lessonId,
      type: 'FILL_IN_THE_BLANK',
      prompt: t(knownCode, 'ex.fillPrompt'),
      instruction: t(knownCode, 'ex.fillInstruction'),
      order: 10,
      explanation: `"${v10.exampleSentenceTarget}" (${getMeaning(v10, true)})`,
      data: {
        sentenceWithBlank: v10.blankSentence,
        acceptableAnswers: [v10.missingWord, v10.missingWord.toLowerCase()],
        options: [v10.missingWord, ...v10.distractors]
          .sort()
          .map((w, i) => ({ id: `opt-b10-${i}`, text: w })),
      },
    });

    // Q11: TRANSLATION (Target sentence to Known Language)
    const v11 = getV(2);
    const v11KnownSentence = getMeaning(v11, true);
    const q11Acceptable = Array.from(
      new Set([
        v11KnownSentence,
        v11KnownSentence.replace(/[.!?।]/g, '').trim(),
        v11KnownSentence.toLowerCase(),
        v11.exampleSentenceEnglish,
        v11.exampleSentenceEnglish.replace(/[.!?]/g, ''),
        v11.exampleSentenceEnglish.toLowerCase(),
      ])
    );
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-11`,
      lessonId,
      type: 'TRANSLATION',
      prompt: t(knownCode, 'ex.translatePrompt', {
        targetLang: knownLangName,
        meaning: v11.exampleSentenceTarget,
      }),
      instruction: t(knownCode, 'ex.translateInstruction', { targetLang: knownLangName }),
      order: 11,
      explanation: `"${v11.exampleSentenceTarget}" → "${v11KnownSentence}"`,
      data: {
        acceptableAnswers: q11Acceptable,
      },
    });

    // Q12: WORD_ORDER (Sentence order)
    const v12 = getV(1);
    const v12KnownSentence = getMeaning(v12, true);
    const v12Tokens = v12.exampleSentenceTarget.replace(/[.,!?;¿¡]/g, '').split(/\s+/).filter(Boolean);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-12`,
      lessonId,
      type: 'WORD_ORDER',
      prompt: t(knownCode, 'ex.orderPrompt'),
      instruction: t(knownCode, 'ex.orderInstruction'),
      order: 12,
      explanation: `"${v12.exampleSentenceTarget}"`,
      data: {
        sourcePrompt: v12KnownSentence,
        fullSentence: v12.exampleSentenceTarget,
        scrambledWords: [...v12Tokens].sort(() => 0.5 - Math.random()),
        correctOrder: v12Tokens,
      },
    });

    // Q13: MATCHING_PAIRS (Cumulative Review pairs)
    const cLen = cumulativeVocab.length;
    const cp1 = cumulativeVocab[Math.max(0, cLen - 1)] || v1;
    const cp2 = cumulativeVocab[Math.max(0, cLen - 2)] || v2;
    const cp3 = cumulativeVocab[Math.max(0, cLen - 3)] || v4;
    const cp4 = cumulativeVocab[Math.max(0, cLen - 4)] || v5;
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-13`,
      lessonId,
      type: 'MATCHING_PAIRS',
      prompt: t(knownCode, 'ex.matchPrompt', { targetLang: targetLangName, knownLang: knownLangName }),
      instruction: t(knownCode, 'ex.matchInstruction'),
      order: 13,
      explanation: `${cp1.target} = ${getMeaning(cp1)}`,
      data: {
        pairs: [
          { id: 'cpair-1', leftText: cp1.target, rightText: getMeaning(cp1) },
          { id: 'cpair-2', leftText: cp2.target, rightText: getMeaning(cp2) },
          { id: 'cpair-3', leftText: cp3.target, rightText: getMeaning(cp3) },
          { id: 'cpair-4', leftText: cp4.target, rightText: getMeaning(cp4) },
        ],
      },
    });

    // Q14: MULTIPLE_CHOICE (Contextual dialogue / situation response)
    const v14 = getV(2);
    const v14KnownSentence = getMeaning(v14, true);
    const q14Distractors = getFamiliarDistractors(v14.exampleSentenceTarget);
    exercises.push({
      id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-14`,
      lessonId,
      type: 'MULTIPLE_CHOICE',
      prompt: t(knownCode, 'ex.whichMeansPrompt', { meaning: v14KnownSentence }),
      instruction: t(knownCode, 'ex.whichMeansInstruction', { targetLang: targetLangName }),
      order: 14,
      explanation: `"${v14.exampleSentenceTarget}" → "${v14KnownSentence}"`,
      data: {
        correctOptionId: 'opt-14-correct',
        options: [
          { id: 'opt-14-correct', text: v14.exampleSentenceTarget },
          { id: 'opt-14-dist-1', text: q14Distractors[0] },
          { id: 'opt-14-dist-2', text: q14Distractors[1] },
          { id: 'opt-14-dist-3', text: q14Distractors[2] },
        ].sort((a, b) => a.text.localeCompare(b.text)),
      },
    });

    // Q15: PEDAGOGICAL BOUNDARY:
    const isHardAllowed = unitNumber >= 15;
    const v15 = getV(3);
    const v15KnownSentence = getMeaning(v15, isHardAllowed);
    const v15Sentence = isHardAllowed ? `${v15.exampleSentenceTarget}` : v15.target;
    const v15Tokens = v15Sentence.replace(/[.,!?;¿¡]/g, '').split(/\s+/).filter(Boolean);
    const extraDistractors = getFamiliarDistractors(v15Tokens[0] || v15.target).slice(0, 2);

    if (isHardAllowed) {
      exercises.push({
        id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-15`,
        lessonId,
        type: 'SENTENCE_CONSTRUCTION',
        prompt: `${t(knownCode, 'ex.orderPrompt')} "${v15KnownSentence}"`,
        instruction: t(knownCode, 'ex.orderInstruction'),
        order: 15,
        explanation: `"${v15.exampleSentenceTarget}"`,
        data: {
          sourcePrompt: v15KnownSentence,
          fullSentence: v15.exampleSentenceTarget,
          wordBank: [...v15Tokens, ...extraDistractors].sort(() => 0.5 - Math.random()),
          correctSentence: v15Tokens,
          acceptableSentences: [
            v15.exampleSentenceTarget,
            v15.exampleSentenceTarget.replace(/[.,!?]/g, ''),
          ],
        },
      });
    } else {
      exercises.push({
        id: `ex-${lang}-u${unitNumber}-s${sectionNumber}-15`,
        lessonId,
        type: 'WORD_ORDER',
        prompt: `${t(knownCode, 'ex.orderPrompt')} "${v15KnownSentence}"`,
        instruction: t(knownCode, 'ex.orderInstruction'),
        order: 15,
        explanation: `"${v15.target}" (${v15KnownSentence})`,
        data: {
          sourcePrompt: v15KnownSentence,
          fullSentence: v15.target,
          scrambledWords: [...v15Tokens].sort(() => 0.5 - Math.random()),
          correctOrder: v15Tokens,
        },
      });
    }

    return exercises;
  }
}
