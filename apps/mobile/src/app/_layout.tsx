import '@/i18n';
import React, { useEffect } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { PeopleProvider, usePeople } from '@/people/PeopleContext';
import { StoryProvider, useStory } from '@/features/onboarding/StoryContext';
import { takeAfterSetup } from '@/features/onboarding/setup';
import { Loading } from '@/components/ui';
import {
  configureNotificationHandler,
  personIdFrom,
  registerForPush,
} from '@/notifications/register';
import { SideNav } from '@/components/SideNav';
import { STEP_DEFAULT_WIDTH, STEP_WIDTH, centred, isLaptop, showsNav } from '@/lib/layout';
import { colors, dark } from '@/theme';

configureNotificationHandler();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <StoryProvider>
          <RootNavigator />
        </StoryProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const { ready, token } = useAuth();
  const story = useStory();

  if (!ready || !story.loaded) return <Splash />;

  return token ? (
    <PeopleProvider>
      {Platform.OS === 'web' ? null : <PushSetup />}
      <AppStack signedIn storySeen={story.seen} />
    </PeopleProvider>
  ) : (
    <AppStack signedIn={false} storySeen={story.seen} />
  );
}

function Splash() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
      <Loading />
    </View>
  );
}

function AppStack({ signedIn, storySeen }: { signedIn: boolean; storySeen: boolean }) {
  return signedIn ? (
    <SignedInStack />
  ) : (
    <Routes signedIn={false} storySeen={storySeen} needsSetup={false} />
  );
}

/**
 * Signed in: a new account (no name yet, the first setup question) gets the setup questions instead of the tabs.
 * Founder 5 Dec 2026: an account that is set up and has removed everyone gets Today's empty state with "Add a person",
 * not the setup questions again. If the list can't be loaded, the tabs open and show their own error with a retry.
 */
function SignedInStack() {
  const { people, loading, error } = usePeople();
  const { user } = useAuth();
  const needsSetup = !error && people.length === 0 && !user?.name?.trim();

  // Setup has just saved the first person: open what it asked for (their consent call, or your first medicine).
  useEffect(() => {
    if (loading || needsSetup) return;
    const to = takeAfterSetup();
    if (!to) return;
    // Wait one tick so the stack has applied the new guards; before that the screen is still locked.
    const id = setTimeout(() => router.push(to as never), 0);
    return () => clearTimeout(id);
  }, [loading, needsSetup]);

  if (loading) return <Splash />;
  return <Routes signedIn storySeen needsSetup={needsSetup} />;
}

function Routes({
  signedIn,
  storySeen,
  needsSetup,
}: {
  signedIn: boolean;
  storySeen: boolean;
  needsSetup: boolean;
}) {
  // Website on a laptop (founder 5 Dec 2026, web phase 2): a menu on the left for the daily screens, and the
  // step-by-step screens in one centred column on the dark ground. Phones: unchanged.
  const { width } = useWindowDimensions();
  const laptop = isLaptop(width);
  const pathname = usePathname();
  const withNav = laptop && signedIn && !needsSetup && showsNav(pathname);
  const stack = (
    <Stack
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle:
          laptop && !withNav && route.name !== '(tabs)' && route.name !== 'person/[id]/index'
            ? {
                backgroundColor: dark.ground,
                paddingHorizontal: centred(width, STEP_WIDTH[route.name] ?? STEP_DEFAULT_WIDTH),
              }
            : { backgroundColor: colors.bg },
        headerShadowVisible: false,
      })}
    >
      <Stack.Protected guard={!signedIn && !storySeen}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* Sign-in opens only after the story. When "/" is locked, expo-router falls back to the first open screen by
          file name ("sign-in" sorts before "welcome"), so leaving both open skipped the story on a fresh install. */}
      <Stack.Protected guard={!signedIn && storySeen}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && needsSetup}>
        <Stack.Screen name="setup" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !needsSetup}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="person/add" options={{ headerShown: false }} />
        <Stack.Screen name="person/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="person/[id]/consent" options={{ title: '' }} />
        <Stack.Screen name="person/[id]/calling" options={{ headerShown: false }} />
        <Stack.Screen name="person/[id]/medicine/new" options={{ headerShown: false }} />
        <Stack.Screen name="person/[id]/day" options={{ headerShown: false }} />
        <Stack.Screen name="person/[id]/all-set" options={{ headerShown: false }} />
        <Stack.Screen name="person/[id]/look-alike" options={{ headerShown: false }} />
        <Stack.Screen name="person/[id]/medicine/[medicineId]" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
  // One shape always (the menu shown or not), so the navigator is never re-created when the menu appears.
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      {withNav ? <SideNav /> : null}
      <View style={{ flex: 1 }}>{stack}</View>
    </View>
  );
}

/** Registers the push token once signed in; tapping a notification opens Today on that person. */
function PushSetup() {
  const { t } = useTranslation();
  useEffect(() => {
    void registerForPush(t('push.channel'));
    const open = (resp: Notifications.NotificationResponse | null) => {
      const personId = personIdFrom(resp);
      if (personId) router.navigate({ pathname: '/', params: { person: personId } });
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [t]);
  return null;
}
