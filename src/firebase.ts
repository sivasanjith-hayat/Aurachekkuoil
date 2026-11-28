import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { Address, CartLineInput, Customer, Order } from './shared/types';
import {
  buildFirestoreOrderPayload,
  buildFirestoreUserAddressPayload,
  buildFirestoreUserCartPayload,
  buildFirestoreUserProfilePayload,
  resolveAuthProviderFromFirebase,
  sanitizeBlueprintId,
} from './shared/firebaseAuthSync';

// Initialize Firebase App, Firestore (using provisioned named database ID), and Auth
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { firebaseConfig };

// Mandatory startup connectivity validation
async function testConnection() {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// Mandatory structured Firestore error handling
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Checks whether the signed-in Firebase user satisfies the verified-identity requirement
 * in firestore.rules (verified email from Google/Email OR verified phone number).
 */
export function isVerifiedFirebaseUser(user: User | null): boolean {
  if (!user) return false;
  return user.emailVerified === true || (typeof user.phoneNumber === 'string' && user.phoneNumber.length >= 10);
}

// =============================================================================
// AUTHENTICATION HELPERS (Google Popup, Email & Password, +91 Phone OTP)
// =============================================================================

export async function signInWithGooglePopup(): Promise<{ user: User; idToken: string }> {
  const cred = await signInWithPopup(auth, googleProvider);
  const idToken = await cred.user.getIdToken(true);
  return { user: cred.user, idToken };
}

export async function signInFirebaseEmail(email: string, password: string): Promise<{ user: User; idToken: string }> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const idToken = await cred.user.getIdToken(true);
  return { user: cred.user, idToken };
}

export async function signUpFirebaseEmail(params: {
  email: string;
  password: string;
  name: string;
}): Promise<{ user: User; idToken: string }> {
  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  if (params.name.trim()) {
    await updateProfile(cred.user, { displayName: params.name.trim().slice(0, 120) }).catch(() => {});
  }
  // Prompt email verification in the background so Firestore verified-user rules unlock automatically
  void sendEmailVerification(cred.user).catch(() => {});
  const idToken = await cred.user.getIdToken(true);
  return { user: cred.user, idToken };
}

export async function sendFirebaseResetEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

let activeRecaptchaVerifier: RecaptchaVerifier | null = null;
let activePhoneConfirmation: ConfirmationResult | null = null;

function ensureRecaptchaContainer(): HTMLElement {
  const containerId = 'aura-firebase-recaptcha';
  let el = document.getElementById(containerId);
  if (!el) {
    el = document.createElement('div');
    el.id = containerId;
    el.style.display = 'none';
    document.body.appendChild(el);
  }
  return el;
}

export function clearFirebasePhoneSession(): void {
  activePhoneConfirmation = null;
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore
    }
    activeRecaptchaVerifier = null;
  }
}

export async function startFirebasePhoneOtp(e164Phone: string): Promise<void> {
  clearFirebasePhoneSession();
  const container = ensureRecaptchaContainer();
  activeRecaptchaVerifier = new RecaptchaVerifier(auth, container, {
    size: 'invisible',
  });
  activePhoneConfirmation = await signInWithPhoneNumber(auth, e164Phone, activeRecaptchaVerifier);
}

export function hasActiveFirebasePhoneConfirmation(): boolean {
  return activePhoneConfirmation !== null;
}

export async function confirmFirebasePhoneOtp(
  otpCode: string,
  displayName?: string
): Promise<{ user: User; idToken: string }> {
  if (!activePhoneConfirmation) {
    throw new Error('Phone verification session expired. Please request a new OTP.');
  }
  const cred = await activePhoneConfirmation.confirm(otpCode.trim());
  if (displayName && displayName.trim() && !cred.user.displayName) {
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) }).catch(() => {});
  }
  activePhoneConfirmation = null;
  const idToken = await cred.user.getIdToken(true);
  return { user: cred.user, idToken };
}

export async function signOutFirebase(): Promise<void> {
  clearFirebasePhoneSession();
  await signOut(auth).catch(() => {});
}

// =============================================================================
// REAL-TIME FIRESTORE SYNC HELPERS (Strictly Validated Against Blueprint)
// =============================================================================

export async function syncUserProfileToFirestore(user: User, customer: Customer): Promise<void> {
  if (!isVerifiedFirebaseUser(user)) return;
  const uid = sanitizeBlueprintId(user.uid);
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const providerIds = (user.providerData || []).map((p) => p.providerId);
  const authProvider = resolveAuthProviderFromFirebase(providerIds);

  try {
    const snap = await getDoc(userRef);
    const payload = buildFirestoreUserProfilePayload({
      uid,
      customer,
      authProvider,
      timestampToken: serverTimestamp(),
      includeCreatedAt: !snap.exists(),
    });
    if (snap.exists()) {
      await setDoc(userRef, payload, { merge: true });
    } else {
      await setDoc(userRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUserCartToFirestore(
  user: User,
  customerId: string,
  lines: CartLineInput[],
  appliedCoupon: string
): Promise<void> {
  if (!isVerifiedFirebaseUser(user)) return;
  const uid = sanitizeBlueprintId(user.uid);
  const path = `users/${uid}/carts/active`;
  const cartRef = doc(db, 'users', uid, 'carts', 'active');
  const payload = buildFirestoreUserCartPayload({
    uid,
    customerId,
    lines,
    appliedCoupon,
    timestampToken: serverTimestamp(),
  });
  try {
    await setDoc(cartRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUserAddressesToFirestore(
  user: User,
  customerId: string,
  addresses: Address[]
): Promise<void> {
  if (!isVerifiedFirebaseUser(user)) return;
  const uid = sanitizeBlueprintId(user.uid);
  for (const addr of addresses.slice(0, 20)) {
    const payload = buildFirestoreUserAddressPayload({
      uid,
      customerId,
      address: addr,
      timestampToken: serverTimestamp(),
    });
    const path = `users/${uid}/addresses/${payload.id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'addresses', payload.id), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export async function syncOrderToFirestore(user: User, order: Order): Promise<void> {
  if (!isVerifiedFirebaseUser(user)) return;
  const uid = sanitizeBlueprintId(user.uid);
  const payload = buildFirestoreOrderPayload({
    uid,
    order,
    timestampToken: serverTimestamp(),
  });
  const path = `orders/${payload.id}`;
  const orderRef = doc(db, 'orders', payload.id);
  try {
    const existing = await getDoc(orderRef);
    if (!existing.exists()) {
      await setDoc(orderRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface RealtimeFirestoreCallbacks {
  onProfile?: (patch: Partial<Customer>) => void;
  onCart?: (cart: { lines: CartLineInput[]; appliedCoupon: string }) => void;
  onAddresses?: (addresses: Address[]) => void;
  onOrders?: (orders: Partial<Order>[]) => void;
  onError?: (err: Error) => void;
}

/**
 * Attaches real-time Firestore onSnapshot listeners for the authenticated user.
 * Only call once auth is ready and user is authenticated.
 */
export function subscribeToUserRealtimeFirestore(
  user: User,
  callbacks: RealtimeFirestoreCallbacks
): Unsubscribe {
  const uid = sanitizeBlueprintId(user.uid);
  const unsubs: Unsubscribe[] = [];

  const profilePath = `users/${uid}`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        callbacks.onProfile?.({
          name: typeof d.name === 'string' && d.name ? d.name : undefined,
          email: typeof d.email === 'string' ? d.email : undefined,
          phone: typeof d.phone === 'string' ? d.phone : undefined,
          city: typeof d.city === 'string' ? d.city : undefined,
          pincode: typeof d.pincode === 'string' ? d.pincode : undefined,
          photoURL: typeof d.photoURL === 'string' ? d.photoURL : undefined,
        });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, profilePath);
        } catch (wrapped) {
          callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    )
  );

  const cartPath = `users/${uid}/carts/active`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'carts', 'active'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        if (Array.isArray(d.lines)) {
          callbacks.onCart?.({
            lines: d.lines as CartLineInput[],
            appliedCoupon: typeof d.appliedCoupon === 'string' ? d.appliedCoupon : '',
          });
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, cartPath);
        } catch (wrapped) {
          callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    )
  );

  const addressesPath = `users/${uid}/addresses`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'addresses'), where('uid', '==', uid)),
      (snap) => {
        const list: Address[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            customerId: String(d.customerId || ''),
            label: 'Saved',
            name: String(d.name || ''),
            phone: String(d.phone || ''),
            line1: String(d.line1 || ''),
            city: String(d.city || ''),
            state: String(d.state || ''),
            pincode: String(d.pincode || ''),
            isDefault: Boolean(d.isDefault),
          };
        });
        if (list.length > 0) {
          callbacks.onAddresses?.(list);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, addressesPath);
        } catch (wrapped) {
          callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    )
  );

  const ordersPath = 'orders';
  unsubs.push(
    onSnapshot(
      query(collection(db, 'orders'), where('uid', '==', uid)),
      (snap) => {
        const updates: Partial<Order>[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            orderNumber: typeof d.orderNumber === 'string' ? d.orderNumber : undefined,
            status: d.status as Order['status'],
            paymentStatus: d.paymentStatus as Order['paymentStatus'],
            courierName: typeof d.courierName === 'string' ? d.courierName : undefined,
          };
        });
        if (updates.length > 0) {
          callbacks.onOrders?.(updates);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, ordersPath);
        } catch (wrapped) {
          callbacks.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    )
  );

  return () => {
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
  };
}
