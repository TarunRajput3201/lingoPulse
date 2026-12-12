import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let hapticsEnabled = true;

export const HapticsService = {
  setEnabled(enabled: boolean): void {
    hapticsEnabled = enabled;
  },

  isEnabled(): boolean {
    return hapticsEnabled;
  },

  async lightTap(): Promise<void> {
    if (!hapticsEnabled || Platform.OS === 'web') return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
  },

  async mediumTap(): Promise<void> {
    if (!hapticsEnabled || Platform.OS === 'web') return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
  },

  async success(): Promise<void> {
    if (!hapticsEnabled || Platform.OS === 'web') return;
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}
  },

  async error(): Promise<void> {
    if (!hapticsEnabled || Platform.OS === 'web') return;
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } catch {}
  },
};
