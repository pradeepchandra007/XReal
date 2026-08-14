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

  useEffect(() => {
    // Restore session on app launch
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    // Keep store in sync with Supabase auth state
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    // Handle property deep links (auth callbacks are handled by auth/callback.tsx)
    const isPropertyLink = (url: string) =>
      url.includes('sonthillu.com/property/') || url.includes('sonthillu://property/');

    function handleIncomingUrl(url: string) {
      if (isPropertyLink(url)) {
        const id = url.split('/property/')[1]?.split('?')[0];
        if (id) router.push(`/property/${id}`);
      }
    }

    const linkSub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    Linking.getInitialURL().then((url) => { if (url) handleIncomingUrl(url); });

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
