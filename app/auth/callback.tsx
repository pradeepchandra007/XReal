import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { Colors } from '@/constants/Colors';

// Required on iOS — dismisses the in-app auth browser and resumes the app
WebBrowser.maybeCompleteAuthSession();

export default function AuthCallback() {
  const router = useRouter();
  const { setSession } = useAuthStore();
  // Expo Router parses the deep link URL and passes query params here
  const { code, access_token, refresh_token } = useLocalSearchParams<{
    code?: string;
    access_token?: string;
    refresh_token?: string;
  }>();

  useEffect(() => {
    async function finish() {
      try {
        if (code) {
          // PKCE flow — exchange the code for a session
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (access_token) {
          // Implicit flow fallback
          const { error } = await supabase.auth.setSession({
            access_token,
            refresh_token: refresh_token ?? '',
          });
          if (error) throw error;
        }

        // Fetch the now-active session and store it
        const { data } = await supabase.auth.getSession();
        if (data.session) setSession(data.session);
      } catch (e) {
        console.warn('Auth callback error:', e);
      } finally {
        // Small delay so tunnel can reconnect after OAuth redirect
        await new Promise(r => setTimeout(r, 800));
        router.replace('/(tabs)');
      }
    }

    // Only run once we have params (they may arrive on next render)
    if (code || access_token) {
      finish();
    } else {
      // No params yet — might be a navigation with no token; go home
      const timer = setTimeout(() => router.replace('/(tabs)'), 2000);
      return () => clearTimeout(timer);
    }
  }, [code, access_token]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background }}>
      <ActivityIndicator size="large" color={Colors.primary} />
    </View>
  );
}
