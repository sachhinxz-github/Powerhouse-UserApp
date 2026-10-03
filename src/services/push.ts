import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';

/**
 * Push registration.
 *
 * Scope note: this registers the device and stores the token on the member's
 * profile. Actually *sending* class reminders needs classes to carry a date,
 * which the current data model does not have (a class has `time: "06:00 AM"`
 * and no day), so scheduling is deliberately not implemented here yet.
 *
 * IMPORTANT - why expo-notifications is required lazily rather than imported:
 * expo-router eagerly imports every route module to build its route tree, so
 * anything that throws while this module is being evaluated takes the whole
 * Notifications screen down with it (it surfaces as the confusing
 * "Route is missing the required default export"). In Expo Go, where remote
 * push was removed in SDK 53, merely loading expo-notifications is enough to
 * throw. Requiring it inside a try/catch keeps the failure local.
 */

type NotificationsModule = typeof import('expo-notifications');

let cached: NotificationsModule | null | undefined;

/** Returns the module, or null when it cannot be loaded on this runtime. */
function loadNotifications(): NotificationsModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('expo-notifications') as NotificationsModule;
  } catch (error) {
    console.warn('expo-notifications is unavailable on this runtime:', error);
    cached = null;
  }
  return cached;
}

let handlerConfigured = false;

/** Foreground behaviour: show the banner rather than swallowing it silently. */
function configureHandlerOnce(Notifications: NotificationsModule) {
  if (handlerConfigured) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    handlerConfigured = true;
  } catch (error) {
    console.warn('Could not configure the notification handler:', error);
  }
}

export type PushRegistration =
  | { status: 'granted'; token: string }
  | { status: 'denied' }
  | { status: 'unsupported'; reason: string };

/** True when running inside Expo Go, where remote push was removed in SDK 53. */
const isExpoGo = Constants.appOwnership === 'expo';

/** Android requires an explicit channel or notifications arrive silently. */
async function ensureAndroidChannel(Notifications: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Default',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
    });
  } catch (error) {
    console.warn('Could not create the Android notification channel:', error);
  }
}

/**
 * Requests permission and returns an Expo push token.
 *
 * Returns `unsupported` rather than throwing on web, simulators, and Expo Go,
 * so callers can explain the situation instead of showing a generic failure.
 */
export async function registerForPush(): Promise<PushRegistration> {
  if (Platform.OS === 'web') {
    return { status: 'unsupported', reason: 'Push notifications are not available on web.' };
  }
  if (!Device.isDevice) {
    return {
      status: 'unsupported',
      reason: 'Push notifications need a physical device, not a simulator.',
    };
  }
  if (isExpoGo) {
    return {
      status: 'unsupported',
      reason:
        'Expo Go cannot receive push notifications (removed in SDK 53). ' +
        'Build a development build to test them on this device.',
    };
  }

  const Notifications = loadNotifications();
  if (!Notifications) {
    return { status: 'unsupported', reason: 'Notifications are unavailable on this device.' };
  }

  configureHandlerOnce(Notifications);
  await ensureAndroidChannel(Notifications);

  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;

    if (!granted && existing.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      granted = requested.granted;
    }

    if (!granted) return { status: 'denied' };

    // The project id is required for Expo push tokens in SDK 49+.
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

    const { data } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    return { status: 'granted', token: data };
  } catch (error: any) {
    return {
      status: 'unsupported',
      reason:
        error?.message ||
        'Could not get a push token. This usually needs a development build rather than Expo Go.',
    };
  }
}

/**
 * Local confirmation that notifications render on this device. Local
 * notifications still work in Expo Go even though remote push does not.
 */
export async function sendTestNotification(): Promise<boolean> {
  const Notifications = loadNotifications();
  if (!Notifications) return false;

  try {
    configureHandlerOnce(Notifications);
    await ensureAndroidChannel(Notifications);

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      if (!requested.granted) return false;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'PowerHouse',
        body: 'Notifications are switched on. See you at the gym.',
      },
      trigger: null,
    });
    return true;
  } catch (error) {
    console.warn('Could not send the test notification:', error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Workout reminders (local, repeating weekly). Work in Expo Go too.
// ---------------------------------------------------------------------------

export interface ReminderSchedule {
  enabled: boolean;
  /** 1 = Sunday ... 7 = Saturday, as expo-notifications' weekly trigger expects. */
  weekdays: number[];
  hour: number;
  minute: number;
}

const REMINDER_KIND = 'workout-reminder';

const REMINDER_MESSAGES = [
  'Time to train! Your workout is waiting.',
  'Show up for yourself today. 💪',
  'A short session beats no session. Let’s go!',
  'Your future self says thanks. Time to move.',
];

export type ReminderOutcome = 'scheduled' | 'cleared' | 'denied' | 'unsupported';

/**
 * Replaces any existing workout reminders with the given schedule. Only
 * notifications this function created (tagged by `data.kind`) are cancelled,
 * so a test notification or future reminder types are left alone.
 */
export async function scheduleWorkoutReminders(schedule: ReminderSchedule): Promise<ReminderOutcome> {
  if (Platform.OS === 'web') return 'unsupported';
  const Notifications = loadNotifications();
  if (!Notifications) return 'unsupported';

  try {
    configureHandlerOnce(Notifications);
    await ensureAndroidChannel(Notifications);

    const existing = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      existing
        .filter(request => request.content.data?.kind === REMINDER_KIND)
        .map(request => Notifications.cancelScheduledNotificationAsync(request.identifier)),
    );

    if (!schedule.enabled || schedule.weekdays.length === 0) return 'cleared';

    const permission = await Notifications.getPermissionsAsync();
    let granted = permission.granted;
    if (!granted && permission.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) return 'denied';

    await Promise.all(
      schedule.weekdays.map((weekday, i) =>
        Notifications.scheduleNotificationAsync({
          content: {
            title: 'PowerHouse',
            body: REMINDER_MESSAGES[i % REMINDER_MESSAGES.length],
            data: { kind: REMINDER_KIND, url: '/workouts' },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday,
            hour: schedule.hour,
            minute: schedule.minute,
            channelId: 'default',
          },
        }),
      ),
    );
    return 'scheduled';
  } catch (error) {
    console.warn('Could not schedule workout reminders:', error);
    return 'unsupported';
  }
}

/**
 * Calls `onOpen(url)` when the member taps one of our notifications that
 * carries a `data.url`. Returns an unsubscribe function (a no-op when
 * notifications are unavailable).
 */
export function subscribeToNotificationTaps(onOpen: (url: string) => void): () => void {
  const Notifications = loadNotifications();
  if (!Notifications || Platform.OS === 'web') return () => {};
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) onOpen(url);
    });
    return () => subscription.remove();
  } catch (error) {
    console.warn('Could not listen for notification taps:', error);
    return () => {};
  }
}
