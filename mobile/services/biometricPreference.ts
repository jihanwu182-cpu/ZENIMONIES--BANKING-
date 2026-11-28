
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const BIOMETRIC_APP_LOCK_KEY =
  'zenimonies_biometric_app_lock_enabled';

/**
 * Biometric app lock is a native-device preference.
 * Browser builds deliberately return false and never
 * persist this setting.
 */

export async function getBiometricAppLockEnabled(): Promise<boolean> {
  // Never require native biometrics on mobile web.
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    const enabled = await SecureStore.getItemAsync(
      BIOMETRIC_APP_LOCK_KEY
    );

    return enabled === 'true';
  } catch (error) {
    console.warn(
      'Unable to read biometric app-lock preference:',
      error
    );

    return false;
  }
}

/**
 * Save the customer's biometric app-lock preference.
 */

export async function setBiometricAppLockEnabled(
  enabled: boolean
): Promise<void> {
  // Mobile web does not use native biometric locking.
  if (Platform.OS === 'web') {
    return;
  }

  if (enabled) {
    await SecureStore.setItemAsync(
      BIOMETRIC_APP_LOCK_KEY,
      'true'
    );
  } else {
    await SecureStore.deleteItemAsync(
      BIOMETRIC_APP_LOCK_KEY
    );
  }
}
