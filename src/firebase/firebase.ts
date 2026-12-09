import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  // @ts-expect-error Firebase's Metro React Native export is missing from the shared types.
  getReactNativePersistence,
} from 'firebase/auth';
import { getDatabase } from 'firebase/database';
import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: 'AIzaSyCE5CC0tBaXq9UH6VkG0fc8J66EtXmtFrY',
  authDomain: 'bakkal-30cfb.firebaseapp.com',
  databaseURL: 'https://bakkal-30cfb-default-rtdb.firebaseio.com',
  projectId: 'bakkal-30cfb',
  storageBucket: 'bakkal-30cfb.firebasestorage.app',
  messagingSenderId: '584879168837',
  appId: '1:584879168837:web:e21e873938027c752fb22c',
  measurementId: 'G-7HHBHKJWTQ',
};

const hasInitializedApp = getApps().length > 0;
const app = hasInitializedApp ? getApp() : initializeApp(firebaseConfig);

export const auth =
  Platform.OS === 'web' || hasInitializedApp
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });

export const database = getDatabase(app);
