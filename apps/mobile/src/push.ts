import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './session';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type PushResult = { ok: true } | { ok: false; reason: string };

/**
 * Request permission, obtain an Expo push token and register it with the API.
 * Expo push tokens require an EAS project id (EXPO_PUBLIC_EAS_PROJECT_ID or app config extra.eas.projectId).
 */
export async function registerForPush(): Promise<PushResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'Push notifications are available in the iOS and Android apps.' };
  if (!Device.isDevice) return { ok: false, reason: 'Push notifications require a physical device.' };
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('alerts', { name: 'Alerts', importance: Notifications.AndroidImportance.HIGH });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return { ok: false, reason: 'Notification permission was not granted. Enable it in system settings.' };
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return { ok: false, reason: 'This build has no EAS project id configured, so it cannot receive push notifications.' };
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.notifications.registerPushToken(data, Platform.OS === 'ios' ? 'ios' : 'android');
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: `Could not register for push: ${(e as Error).message}` };
  }
}

/** Map web dashboard links carried in notifications to app routes. */
export function appRouteFor(link: string | null | undefined): string | null {
  if (!link) return null;
  const inc = /\/dashboard\/incidents\/([\w-]+)/.exec(link);
  if (inc) return `/incident/${inc[1]}`;
  const adv = /\/dashboard\/vulnerabilities\/([\w-]+)/.exec(link);
  if (adv) return `/advisory/${adv[1]}`;
  const prj = /\/dashboard\/projects\/([\w-]+)/.exec(link);
  if (prj) return `/project/${prj[1]}`;
  const dep = /\/dashboard\/dependencies\/([\w-]+)/.exec(link);
  if (dep) return `/dependency/${dep[1]}`;
  const svc = /service=([\w-]+)/.exec(link);
  if (svc) return `/service/${svc[1]}`;
  return null;
}
