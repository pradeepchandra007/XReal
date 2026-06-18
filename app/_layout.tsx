import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';

export default function RootLayout() {
  const setSession = useAuthStore((s) => s.setSession);
  const handleDeepLink = useAuthStore((s) => s.handleDeepLink);

  useEffect(() => {
    // Restore session on app launch
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    // Listen for auth changes
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    const isAuthCallback = (url: string) =>
      url.includes('access_token') || url.includes('code=') || url.includes('auth/callback');

    const isPropertyLink = (url: string) =>
      url.includes('xreal.app/property/') || url.includes('xreal://property/');

    function handleIncomingUrl(url: string) {
      if (isAuthCallback(url)) {
        handleDeepLink(url);
      } else if (isPropertyLink(url)) {
        const id = url.split('/property/')[1]?.split('?')[0];
        if (id) router.push(`/property/${id}`);
      }
    }

    const linkSub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));

    // Handle cold-start deep link
    Linking.getInitialURL().then((url) => {
      if (url) handleIncomingUrl(url);
    });

    return () => {
      listener.subscription.unsubscribe();
      linkSub.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="auth/callback" />
        <Stack.Screen
          name="property/[id]"
          options={{ headerShown: true, title: '', headerTransparent: true }}
        />
      </Stack>
    </GestureHandlerRootView>
  );
}
