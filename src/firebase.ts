import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, logEvent, type Analytics } from 'firebase/analytics';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { deleteDoc, doc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from 'firebase/messaging';
import type { DocumentSummary } from './types';

export const firebaseConfig = {
  apiKey: 'AIzaSyBgpthsyKagLYEt2pOM5qXcBUGUxl7vYDY',
  authDomain: 'docintelli.firebaseapp.com',
  projectId: 'docintelli',
  storageBucket: 'docintelli.firebasestorage.app',
  messagingSenderId: '51612982617',
  appId: '1:51612982617:web:e449f22378bdc87e5a0048',
  measurementId: 'G-5H9GQ782FW',
};

export const FCM_VAPID_KEY =
  'BOIpRv65lzcMdSW6rqjXT_DZwFv_HiUJ-9XlFZFdkY0dLzETRgzdWVunAhX1uj-B0tUFvg5l9luh1m0z8-ME2hA';

export const firebaseApp = initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
export const firestoreDb = getFirestore(firebaseApp);
export const googleAuthProvider = new GoogleAuthProvider();

let analyticsInstance: Analytics | null = null;
void isAnalyticsSupported()
  .then((supported) => {
    if (supported) {
      analyticsInstance = getAnalytics(firebaseApp);
    }
  })
  .catch(() => {
    analyticsInstance = null;
  });

let messagingInstance: Messaging | null = null;
async function getSafeMessaging(): Promise<Messaging | null> {
  if (messagingInstance) return messagingInstance;
  try {
    const supported = await isMessagingSupported();
    if (!supported) return null;
    messagingInstance = getMessaging(firebaseApp);
    return messagingInstance;
  } catch {
    return null;
  }
}

export async function enableWebPushNotifications(): Promise<{
  granted: boolean;
  token: string | null;
  message: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      granted: false,
      token: null,
      message: 'Browser notifications are not supported in this environment.',
    };
  }

  const messaging = await getSafeMessaging();
  if (!messaging) {
    return {
      granted: false,
      token: null,
      message: 'Firebase Cloud Messaging is not supported in this browser or iframe context.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      granted: false,
      token: null,
      message: `Notification permission was ${permission}.`,
    };
  }

  let swRegistration: ServiceWorkerRegistration | undefined;
  if ('serviceWorker' in navigator) {
    swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  }

  const token = await getToken(messaging, {
    vapidKey: FCM_VAPID_KEY,
    serviceWorkerRegistration: swRegistration,
  });

  if (token && firebaseAuth.currentUser) {
    try {
      await setDoc(
        doc(firestoreDb, 'fcm_tokens', firebaseAuth.currentUser.uid),
        {
          uid: firebaseAuth.currentUser.uid,
          email: firebaseAuth.currentUser.email ?? null,
          token,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // ignore Firestore permission errors if rules are not configured yet
    }
  }

  trackAnalyticsEvent('fcm_push_enabled');
  return {
    granted: true,
    token: token || null,
    message: token
      ? 'Web Push notifications active (FCM token registered).'
      : 'Permission granted, but no registration token returned.',
  };
}

export async function listenForegroundPush(
  handler: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await getSafeMessaging();
  if (!messaging) return () => {};
  return onMessage(messaging, handler);
}

export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (!analyticsInstance) return;
  try {
    logEvent(analyticsInstance, eventName, params);
  } catch {
    // ignore analytics errors in restricted browser sandboxes
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
  trackAnalyticsEvent('login', { method: 'password' });
  return cred.user;
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  trackAnalyticsEvent('sign_up', { method: 'password' });
  return cred.user;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
  trackAnalyticsEvent('login', { method: 'google' });
  return cred.user;
}

export async function resetUserPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(firebaseAuth, email);
}

export async function signOutFirebase(): Promise<void> {
  await signOut(firebaseAuth);
}

export async function syncDocumentToFirestore(summary: DocumentSummary): Promise<boolean> {
  const user = firebaseAuth.currentUser;
  if (!user) return false;
  try {
    await setDoc(
      doc(firestoreDb, 'documents', summary.id),
      {
        id: summary.id,
        owner_uid: user.uid,
        owner_email: user.email ?? null,
        filename: summary.filename,
        doc_type: summary.doc_type,
        status: summary.status,
        page_count: summary.page_count,
        invoice_number: summary.invoice_number,
        invoice_date: summary.invoice_date,
        supplier_name: summary.supplier_name,
        customer_name: summary.customer_name,
        subtotal: summary.subtotal,
        tax: summary.tax,
        total: summary.total,
        currency: summary.currency,
        issue_count: summary.issue_count,
        manually_corrected: summary.manually_corrected,
        synced_at: serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}

export async function removeDocumentFromFirestore(documentId: string): Promise<void> {
  if (!firebaseAuth.currentUser) return;
  try {
    await deleteDoc(doc(firestoreDb, 'documents', documentId));
  } catch {
    // ignore Firestore deletion errors
  }
}
