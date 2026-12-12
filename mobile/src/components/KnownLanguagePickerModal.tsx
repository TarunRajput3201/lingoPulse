import React, { useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
} from 'react-native';
import { Check, Globe2, Search, X } from 'lucide-react-native';
import { COLORS, RADII, TYPOGRAPHY } from '../constants/theme';
import { KNOWN_LANGUAGES, KnownLanguageMeta, normalizeLangCode, t } from '../utils/i18n';
import { HapticsService } from '../services/hapticsService';

interface KnownLanguagePickerModalProps {
  visible: boolean;
  currentKnownLang: string;
  onSelect: (langCode: string) => void;
  onClose: () => void;
}

export const KnownLanguagePickerModal: React.FC<KnownLanguagePickerModalProps> = ({
  visible,
  currentKnownLang,
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const activeCode = normalizeLangCode(currentKnownLang);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return KNOWN_LANGUAGES;
    return KNOWN_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconCircle}>
                <Globe2 size={20} color={COLORS.secondaryDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t(activeCode, 'home.chooseKnown')}</Text>
                <Text style={styles.subtitle}>{t(activeCode, 'home.chooseKnownSub')}</Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close known language picker"
              style={styles.closeBtn}
            >
              <X size={20} color={COLORS.grayText} />
            </Pressable>
          </View>

          <View style={styles.searchBar}>
            <Search size={16} color={COLORS.grayText} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search your known language..."
              placeholderTextColor={COLORS.grayLight}
              style={styles.searchInput}
              autoCorrect={false}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <X size={15} color={COLORS.grayText} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.grid}>
            {filtered.map((lang: KnownLanguageMeta) => {
              const isSelected = lang.code === activeCode;
              return (
                <Pressable
                  key={lang.code}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Select known language ${lang.name}`}
                  onPress={() => {
                    HapticsService.lightTap();
                    onSelect(lang.code);
                    onClose();
                  }}
                  style={[styles.langCard, isSelected && styles.langCardSelected]}
                >
                  <Text style={styles.flag}>{lang.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.langName, isSelected && styles.langNameSelected]} numberOfLines={1}>
                      {lang.name}
                    </Text>
                    <Text style={styles.nativeName} numberOfLines={1}>
                      {lang.nativeName}
                    </Text>
                  </View>
                  {isSelected ? (
                    <View style={styles.checkBadge}>
                      <Check size={14} color={COLORS.white} strokeWidth={3} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    backgroundColor: COLORS.white,
    borderRadius: 24,
    padding: 18,
    borderWidth: 2,
    borderColor: COLORS.grayBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 8,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.secondaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: TYPOGRAPHY.sizes.lg,
    fontWeight: '900',
    color: COLORS.charcoal,
  },
  subtitle: {
    fontSize: TYPOGRAPHY.sizes.xs,
    color: COLORS.grayText,
    fontWeight: '600',
    marginTop: 2,
    lineHeight: 16,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1.5,
    borderColor: COLORS.grayBorder,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.charcoal,
  },
  scroll: {
    maxHeight: 380,
  },
  grid: {
    gap: 8,
    paddingBottom: 6,
  },
  langCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADII.lg,
    borderWidth: 2,
    borderColor: COLORS.grayBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: COLORS.grayBorderDark,
    backgroundColor: COLORS.white,
  },
  langCardSelected: {
    borderColor: COLORS.secondary,
    borderBottomColor: COLORS.secondaryDark,
    backgroundColor: COLORS.secondarySubtle,
  },
  flag: {
    fontSize: 24,
  },
  langName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.charcoal,
  },
  langNameSelected: {
    color: COLORS.secondaryDark,
  },
  nativeName: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.grayText,
  },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
