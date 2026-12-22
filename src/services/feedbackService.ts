import type { User } from 'firebase/auth';
import { loadFirebase } from '../lib/firebase';

export interface FeedbackSubmission {
  id?: string;
  userId?: string;
  userEmail?: string;
  category: 'bug' | 'feature' | 'data' | 'ux' | 'other';
  rating: number; // 1 to 5
  message: string;
  sampleContext?: string;
  createdAt?: string;
}

const LOCAL_FEEDBACK_KEY = 'rockmin_user_feedback_history_v1';

export function getLocalFeedbackHistory(): FeedbackSubmission[] {
  try {
    const raw = localStorage.getItem(LOCAL_FEEDBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed reading local feedback history:', err);
    return [];
  }
}

export function saveLocalFeedbackRecord(feedback: FeedbackSubmission): void {
  try {
    const existing = getLocalFeedbackHistory();
    const updated = [feedback, ...existing].slice(0, 50);
    localStorage.setItem(LOCAL_FEEDBACK_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed caching local feedback record:', err);
  }
}

/** A copy without undefined fields, which Firestore refuses to store. */
export function withoutUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export async function submitUserFeedback(
  input: Omit<FeedbackSubmission, 'id' | 'createdAt'> & { id?: string },
  user: User | null
): Promise<{ success: boolean; id: string; cloudSynced: boolean; message: string }> {
  const id = input.id || `fb_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const now = new Date().toISOString();

  const feedbackRecord: FeedbackSubmission = {
    id,
    userId: user?.uid || input.userId || 'anonymous',
    // Only what the form shows: a cleared e-mail field must stay cleared.
    userEmail: input.userEmail || undefined,
    category: input.category,
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    message: input.message.trim(),
    sampleContext: input.sampleContext ? input.sampleContext.substring(0, 900) : undefined,
    createdAt: now,
  };

  // Always save locally first
  saveLocalFeedbackRecord(feedbackRecord);

  // Attempt Firestore sync
  let cloudSynced = false;
  try {
    const fb = await loadFirebase();
    if (!navigator.onLine) throw new Error('Offline.'); // the write would never settle
    if (!fb) throw new Error('Cloud feedback is not configured for this deployment.');
    const { doc, setDoc } = await import('firebase/firestore');
    const feedbackDocRef = doc(fb.db, 'feedback', id);
    // Firestore rejects a document with any undefined field, and an
    // anonymous submission has no userEmail (and often no sampleContext).
    // Every such submission failed and silently stayed in local storage.
    await setDoc(feedbackDocRef, withoutUndefined(feedbackRecord));
    cloudSynced = true;
  } catch (err) {
    console.warn('Firestore feedback submission offline/failed, kept in local device storage:', err);
    // Do not crash UI; local storage guarantees preservation
  }

  return {
    success: true,
    id,
    cloudSynced,
    message: cloudSynced
      ? 'Thank you! Your feedback has been submitted to the RockMin ID engineering & petrology team.'
      : 'Your feedback could not be sent, so it has not reached us. Please check your connection and submit it again.',
  };
}
