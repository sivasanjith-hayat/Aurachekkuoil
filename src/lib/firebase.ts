import { initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
  type ConfirmationResult,
  type User as FirebaseUser,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.useDeviceLanguage();

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Translates Firebase Auth error codes into clear, actionable user messages.
 */
export function formatFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  const message = error instanceof Error ? error.message : String(error || '');

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact Aura Chekku support.';
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Invalid email or password. Please check your credentials or create a new account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please switch to Sign In.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-phone-number':
      return 'Invalid mobile number format. Please enter a valid 10-digit Indian mobile number (+91).';
    case 'auth/missing-phone-number':
      return 'Please enter your mobile phone number.';
    case 'auth/invalid-verification-code':
      return 'Incorrect 6-digit SMS verification code. Please check the SMS and try again.';
    case 'auth/code-expired':
      return 'This SMS code has expired. Please tap Resend OTP to get a fresh code.';
    case 'auth/too-many-requests':
      return 'Too many attempts from this device. Please wait a few minutes and try again.';
    case 'auth/quota-exceeded':
      return 'SMS quota exceeded for today. Please sign in with Email/Password or Google.';
    case 'auth/billing-not-enabled':
      return 'Phone SMS requires test numbers or an upgraded plan in Authentication settings.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Authentication settings.';
    case 'auth/unauthorized-domain':
      return `Add "${typeof window !== 'undefined' ? window.location.hostname : 'this domain'}" to Authorized domains.`;
    case 'auth/captcha-check-failed':
      return 'reCAPTCHA verification failed. Please refresh and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Browser blocked the sign-in popup. Please allow popups for this site or use Email/Password or Phone OTP.';
    default:
      return message.replace(/^Firebase:\s*/i, '') || 'Authentication failed. Please try again.';
  }
}

/* ==================== 1. GOOGLE AUTHENTICATION ==================== */
export async function signInWithGooglePopup(): Promise<FirebaseUser> {
  const cred = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
  return cred.user;
}

export async function checkGoogleRedirectResult(): Promise<FirebaseUser | null> {
  try {
    const cred = await getRedirectResult(auth, browserPopupRedirectResolver);
    return cred?.user || null;
  } catch {
    return null;
  }
}

/* ==================== 2. EMAIL / PASSWORD AUTHENTICATION ==================== */
export async function signUpWithEmailPassword(params: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
}): Promise<FirebaseUser> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.displayName.trim() || cleanEmail.split('@')[0] || 'Aura Customer';
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
  await updateProfile(cred.user, { displayName: cleanName });
  await sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function signInWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  const cleanEmail = email.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return cred.user;
}

export async function resetFirebasePassword(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  await sendPasswordResetEmail(auth, cleanEmail);
}

/* ==================== 3. PHONE SMS OTP AUTHENTICATION ==================== */
let activeRecaptchaVerifier: RecaptchaVerifier | null = null;
let activeRecaptchaContainerId: string | null = null;

export function clearRecaptchaVerifier(): void {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore cleanup error
    }
    activeRecaptchaVerifier = null;
  }
  if (typeof document !== 'undefined' && activeRecaptchaContainerId) {
    const el = document.getElementById(activeRecaptchaContainerId);
    if (el) el.innerHTML = '';
  }
  activeRecaptchaContainerId = null;
}

function ensureRecaptchaContainer(containerId: string): HTMLElement {
  let el = document.getElementById(containerId);
  if (!el) {
    el = document.createElement('div');
    el.id = containerId;
    document.body.appendChild(el);
  }
  return el;
}

export async function sendFirebasePhoneOtp(
  e164Phone: string,
  containerId = 'firebase-recaptcha-container'
): Promise<ConfirmationResult> {
  clearRecaptchaVerifier();
  ensureRecaptchaContainer(containerId);
  activeRecaptchaContainerId = containerId;

  activeRecaptchaVerifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });

  try {
    const confirmationResult = await signInWithPhoneNumber(auth, e164Phone, activeRecaptchaVerifier);
    return confirmationResult;
  } catch (error) {
    clearRecaptchaVerifier();
    throw error;
  }
}

export async function confirmFirebasePhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string,
  displayName?: string
): Promise<FirebaseUser> {
  const cred = await confirmationResult.confirm(otpCode.trim());
  if (displayName && displayName.trim() && !cred.user.displayName) {
    await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
  }
  clearRecaptchaVerifier();
  return cred.user;
}

export async function signOutFromFirebase(): Promise<void> {
  clearRecaptchaVerifier();
  await signOut(auth);
}

export { onAuthStateChanged, type ConfirmationResult, type FirebaseUser };
