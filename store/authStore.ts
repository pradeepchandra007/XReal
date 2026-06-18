import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import type { User } from '@/types';

WebBrowser.maybeCompleteAuthSession();

interface AuthState {
  user: User | null;
  session: any | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  handleDeepLink: (url: string) => Promise<void>;
  signOut: () => Promise<void>;
  setSession: (session: any) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  session: null,
  loading: false,

  setSession: (session) => {
    if (!session) { set({ session: null, user: null }); return; }

    // Set user immediately from metadata so UI never waits on a DB call
    const immediateUser: User = {
      id: session.user.id,
      name: session.user.user_metadata?.full_name
        ?? session.user.user_metadata?.name
        ?? session.user.email?.split('@')[0]
        ?? 'User',
      email: session.user.email ?? '',
      role: 'buyer' as const,
      avatar: session.user.user_metadata?.avatar_url,
      savedProperties: [],
      createdAt: new Date().toISOString(),
    };
    set({ session, user: immediateUser });

    // Sync profile to DB in background
    supabase.from('profiles').upsert({
      id: session.user.id,
      name: immediateUser.name,
      email: immediateUser.email,
      avatar: immediateUser.avatar,
    }, { onConflict: 'id' })
      .select()
      .single()
      .then(({ data }) => {
        if (data) set({ user: data as User });
      });
  },

  signInWithGoogle: async () => {
    set({ loading: true });
    try {
      const redirectTo = AuthSession.makeRedirectUri({
        scheme: 'xreal',
        path: 'auth/callback',
      });

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;

      // Open in browser — Android OS will handle the exp:// deep link back
      await WebBrowser.openBrowserAsync(data.url!);
    } catch (e) {
      set({ loading: false });
      throw e;
    }
    // loading stays true until deep link resolves (handled in _layout.tsx)
  },

  handleDeepLink: async (url: string) => {
    try {
      WebBrowser.dismissBrowser();

      // PKCE flow: URL has ?code= query param
      const queryString = url.split('?')[1] ?? '';
      const hashString = url.split('#')[1] ?? '';
      const queryParams = new URLSearchParams(queryString);
      const hashParams = new URLSearchParams(hashString);

      const code = queryParams.get('code');
      const accessToken = hashParams.get('access_token') ?? queryParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token') ?? queryParams.get('refresh_token');


      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
      } else if (accessToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken ?? '',
        });
        if (error) throw error;
      }

      // Always fetch the current session after exchange — some versions don't return it directly
      const { data: sessionData } = await supabase.auth.getSession();
      const activeSession = sessionData.session;

      if (activeSession) {
        const immediateUser: User = {
          id: activeSession.user.id,
          name: activeSession.user.user_metadata?.full_name
            ?? activeSession.user.user_metadata?.name
            ?? activeSession.user.email?.split('@')[0]
            ?? 'User',
          email: activeSession.user.email ?? '',
          role: 'buyer' as const,
          avatar: activeSession.user.user_metadata?.avatar_url,
          savedProperties: [],
          createdAt: new Date().toISOString(),
        };
        set({ session: activeSession, user: immediateUser });

        supabase.from('profiles').upsert({
          id: activeSession.user.id,
          name: immediateUser.name,
          email: immediateUser.email,
          avatar: immediateUser.avatar,
        }, { onConflict: 'id' }).then(({ error }) => {
          if (error) console.warn('Profile sync error:', error.message);
        });
      }
    } finally {
      set({ loading: false });
    }
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({ user: null, session: null });
  },
}));
