export interface ScheduleDateRule {
  view: 'calendar' | 'rules';
  pattern: string;
  days: number[];
  endDate: string;
  seasonId: string;
}

export interface ScheduleDraft {
  id: string;
  step: number;
  title: string;
  scheduleKind: '' | 'one_time' | 'recurring' | 'dates';
  teamId: string;
  showTeamPicker: boolean;
  selectedFormId: string;
  registrationMethod: 'form' | 'easy';
  selectedDateKeys: string[];
  oneTimeDate: string;
  recurrenceStartDate: string;
  recurrenceEndDate: string;
  recurrencePattern: string;
  recurrenceDays: number[];
  recurrenceSkipped: string[];
  dateRule: ScheduleDateRule;
  occurrenceOverrides: Record<string, { title?: string; location?: string; startTime?: string; endTime?: string }>;
  timeSlots: { startTime: string; endTime: string }[];
  location: string;
  notes: string;
  price: string;
  paymentChoice: 'pay_in_full' | 'installments';
  installmentCount: number;
  installmentCadence: 'weekly' | 'monthly';
  seasonId: string | null;
  extraForm: boolean;
  coverRevision: number;
  hasCover: boolean;
  saveAttempt: { signature: string; operationKey: string; imageKey: string } | null;
}

const inMemory = new Map<string, ScheduleDraft>();
const covers = new Map<string, File>();

export function scheduleDraftKey(userId: string | undefined, tenantId: string | null) {
  return userId && tenantId ? 'huddleway.schedule-draft.v1:' + JSON.stringify([userId, tenantId]) : '';
}

export function readScheduleDraft(key: string): ScheduleDraft | null {
  if (!key) return null;
  const cached = inMemory.get(key);
  if (cached) return cached;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as ScheduleDraft;
  } catch {
    return null;
  }
}

export function writeScheduleDraft(key: string, draft: ScheduleDraft) {
  inMemory.set(key, draft);
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Keep the draft available until the page is refreshed.
  }
}

export function clearScheduleDraft(key: string, draft: ScheduleDraft) {
  inMemory.delete(key);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage can be unavailable in embedded browsers.
  }
  if (draft.hasCover) void writeScheduleCover(key, draft.id, null);
}

// Cover files can exceed the Web Storage quota.
async function coverRequest<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('huddleway-schedule-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('covers');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('covers', mode);
      const request = run(transaction.objectStore('covers'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function writeScheduleCover(key: string, id: string, file: File | null) {
  const coverKey = key + ':' + id;
  if (file) covers.set(coverKey, file);
  else covers.delete(coverKey);
  try {
    if (file) await coverRequest('readwrite', store => store.put(file, coverKey));
    else await coverRequest('readwrite', store => store.delete(coverKey));
  } catch {
    // The in-memory copy still keeps the cover available while navigating.
  }
}

export async function readScheduleCover(key: string, id: string): Promise<File | null> {
  const coverKey = key + ':' + id;
  try {
    return covers.get(coverKey) ?? await coverRequest('readonly', store => store.get(coverKey)) ?? null;
  } catch {
    return null;
  }
}
