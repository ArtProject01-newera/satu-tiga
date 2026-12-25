export interface SettingsUserProfile {
  userName: string;
  userRole: string;
  deviceName: string;
  updatedAtIso: string;
}

export const SETTINGS_PROFILE_STORAGE_KEY = 'nexora.settings.profile.v1';

export const DEFAULT_SETTINGS_PROFILE: SettingsUserProfile = {
  userName: 'User',
  userRole: 'Akun Lokal NEXORA',
  deviceName: 'NEXORA-ARM64',
  updatedAtIso: '',
};

export function loadSettingsProfile(): SettingsUserProfile {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS_PROFILE };
    const raw = localStorage.getItem(SETTINGS_PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS_PROFILE };
    const parsed = JSON.parse(raw) as Partial<SettingsUserProfile>;
    return {
      userName: (parsed.userName || '').trim() || DEFAULT_SETTINGS_PROFILE.userName,
      userRole: (parsed.userRole || '').trim() || DEFAULT_SETTINGS_PROFILE.userRole,
      deviceName: (parsed.deviceName || '').trim() || DEFAULT_SETTINGS_PROFILE.deviceName,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : '',
    };
  } catch {
    return { ...DEFAULT_SETTINGS_PROFILE };
  }
}

export function saveSettingsProfile(profile: Partial<SettingsUserProfile>): SettingsUserProfile {
  const current = loadSettingsProfile();
  const next: SettingsUserProfile = {
    userName: (profile.userName ?? current.userName).trim() || DEFAULT_SETTINGS_PROFILE.userName,
    userRole: (profile.userRole ?? current.userRole).trim() || DEFAULT_SETTINGS_PROFILE.userRole,
    deviceName: (profile.deviceName ?? current.deviceName).trim() || DEFAULT_SETTINGS_PROFILE.deviceName,
    updatedAtIso: new Date().toISOString(),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SETTINGS_PROFILE_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
  return next;
}
