import { getApps, initializeApp } from 'firebase/app'
import type { FirebaseApp } from 'firebase/app'
import { getDatabase } from 'firebase/database'
import type { Database } from 'firebase/database'

export interface ApexFirebaseConfig {
  apiKey: string
  authDomain: string
  databaseURL: string
  projectId: string
  storageBucket: string
  messagingSenderId: string
  appId: string
}

// Populated by Firebase CLI apps:sdkconfig during Step 0 setup (or via VITE_FIREBASE_* env)
export const firebaseConfig: ApexFirebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyCCO7mYcsl75t9XuoBO_dhwGyyaB_nrFGU',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'apex-drift-racer-26.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://apex-drift-racer-26-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || 'apex-drift-racer-26',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'apex-drift-racer-26.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '47394557628',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:47394557628:web:ce92e0123ad1baf5140ab9',
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.databaseURL &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  )
}

let cachedApp: FirebaseApp | null = null
let cachedDb: Database | null = null

export function getRealtimeDb(): Database | null {
  if (!isFirebaseConfigured()) {
    return null
  }
  if (cachedDb) {
    return cachedDb
  }
  try {
    cachedApp =
      getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)
    cachedDb = getDatabase(cachedApp, firebaseConfig.databaseURL)
    return cachedDb
  } catch {
    return null
  }
}
