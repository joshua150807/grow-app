import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

import { createTrackedFetch } from '../lib/offline/connectivity';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey){
  throw new Error('Supabase ENV fehlt.')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: {
    // Meldet Erfolg/Netzwerkfehler an den Offline-Status (lib/offline/connectivity).
    fetch: createTrackedFetch((...args) => fetch(...args)),
  },
});

export const supabaseHealthUrl = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/health`;
export const supabasePublicHeaders = { apikey: supabaseAnonKey };

export function createIsolatedSupabaseAuthClient() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
