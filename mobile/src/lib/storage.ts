import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { RouterProfile } from '@/types/router';

const PROFILE_KEY = 'wrtpilot.router-profiles.v2';
const LEGACY_PROFILE_KEY = 'wrtpilot.router-profile.v1';

function sameProfile(left: RouterProfile, right: RouterProfile) {
  return left.baseUrl === right.baseUrl && left.username === right.username;
}

export async function loadSavedProfiles(): Promise<RouterProfile[]> {
  if (Platform.OS === 'web') return [];
  const value = await SecureStore.getItemAsync(PROFILE_KEY);
  if (value) {
    try {
      const profiles = JSON.parse(value) as RouterProfile[];
      return Array.isArray(profiles) ? profiles : [];
    } catch {
      await SecureStore.deleteItemAsync(PROFILE_KEY);
    }
  }

  const legacy = await SecureStore.getItemAsync(LEGACY_PROFILE_KEY);
  if (!legacy) return [];
  try {
    const profile = JSON.parse(legacy) as RouterProfile;
    const profiles = profile.remember ? [profile] : [];
    if (profiles.length) {
      await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profiles), {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    }
    await SecureStore.deleteItemAsync(LEGACY_PROFILE_KEY);
    return profiles;
  } catch {
    await SecureStore.deleteItemAsync(LEGACY_PROFILE_KEY);
    return [];
  }
}

async function storeProfiles(profiles: RouterProfile[]) {
  if (Platform.OS === 'web') return;
  if (!profiles.length) {
    await SecureStore.deleteItemAsync(PROFILE_KEY);
    return;
  }
  await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profiles), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function saveProfile(
  profile: RouterProfile,
  previousProfile: RouterProfile = profile,
): Promise<RouterProfile[]> {
  const profiles = await loadSavedProfiles();
  const remaining = profiles.filter(
    (item) =>
      !sameProfile(item, profile) && !sameProfile(item, previousProfile),
  );
  if (!profile.remember) {
    await storeProfiles(remaining);
    return remaining;
  }
  const next = [{ ...profile, remember: true }, ...remaining];
  await storeProfiles(next);
  return next;
}

export async function removeSavedProfile(
  profile: RouterProfile,
): Promise<RouterProfile[]> {
  const profiles = await loadSavedProfiles();
  const next = profiles.filter((item) => !sameProfile(item, profile));
  await storeProfiles(next);
  return next;
}
