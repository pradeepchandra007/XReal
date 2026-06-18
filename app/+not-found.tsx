import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import * as Linking from 'expo-linking';
import { useAuthStore } from '@/store/authStore';
import { Colors } from '@/constants/Colors';

export default function NotFound() {
  const router = useRouter();
  const pathname = usePathname();
  const handleDeepLink = useAuthStore((s) => s.handleDeepLink);

  useEffect(() => {
    Linking.getInitialURL().then((url) => {
      if (url && (url.includes('code=') || url.includes('access_token'))) {
        handleDeepLink(url).then(() => router.replace('/(tabs)'));
      } else {
        router.replace('/(tabs)');
      }
    });
  }, []);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background }}>
      <ActivityIndicator size="large" color={Colors.primary} />
    </View>
  );
}
