import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, setDoc, getDoc } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

// Save preferences to Firebase
export async function savePreferencesToFirebase(key: string, data: Record<string, any>) {
  try {
    const ref = doc(db, 'preferences', key);
    await setDoc(ref, { ...data, updatedAt: Date.now() }, { merge: true });
    return true;
  } catch (e) {
    console.warn('Firebase save preferences error:', e);
    return false;
  }
}

// Load preferences from Firebase
export async function loadPreferencesFromFirebase(key: string) {
  try {
    const ref = doc(db, 'preferences', key);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data();
    }
    return null;
  } catch (e) {
    console.warn('Firebase load preferences error:', e);
    return null;
  }
}
