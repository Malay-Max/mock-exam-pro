import type { QuestionData } from "@/store/useAppStore";
import type { SubmitSessionInput } from "@/app/actions/exam";

const DB_NAME = "mockexam-pro-offline";
const DB_VERSION = 1;
const STORE_PACKS = "packs";
const STORE_SUBMISSIONS = "pending_submissions";

export interface OfflinePack {
  id: string; // e.g. `unit:<unitId>`
  unitId: string;
  title: string;
  examTitle?: string;
  subUnitIds: string[];
  questionCount: number;
  downloadedAt: string;
  questions: QuestionData[];
}

export interface PendingSubmission {
  id: string;
  createdAt: string;
  payload: SubmitSessionInput;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PACKS)) {
        db.createObjectStore(STORE_PACKS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SUBMISSIONS)) {
        db.createObjectStore(STORE_SUBMISSIONS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

function notifyOfflineDbChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("mockexam-offline-updated"));
  }
}

export async function saveOfflinePack(pack: OfflinePack): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PACKS, "readwrite");
    tx.objectStore(STORE_PACKS).put(pack);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyOfflineDbChanged();
}

export async function getAllOfflinePacks(): Promise<OfflinePack[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise<OfflinePack[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PACKS, "readonly");
      const req = tx.objectStore(STORE_PACKS).getAll();
      req.onsuccess = () => resolve((req.result as OfflinePack[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteOfflinePack(packId: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PACKS, "readwrite");
    tx.objectStore(STORE_PACKS).delete(packId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyOfflineDbChanged();
}

export async function getOfflineQuestionsForSubUnits(
  subUnitIds: string[],
  limit?: number
): Promise<QuestionData[]> {
  const packs = await getAllOfflinePacks();
  const subSet = new Set(subUnitIds);
  const seen = new Set<string>();
  const collected: QuestionData[] = [];

  for (const pack of packs) {
    for (const q of pack.questions) {
      if (subSet.has(q.subUnitId) && !seen.has(q.id)) {
        seen.add(q.id);
        collected.push(q);
      }
    }
  }

  const shuffled = [...collected].sort(() => Math.random() - 0.5);
  return typeof limit === "number" && limit > 0 ? shuffled.slice(0, limit) : shuffled;
}

export async function queueOfflineSubmission(payload: SubmitSessionInput): Promise<void> {
  const db = await openOfflineDb();
  const entry: PendingSubmission = {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    payload,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SUBMISSIONS, "readwrite");
    tx.objectStore(STORE_SUBMISSIONS).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyOfflineDbChanged();
}

export async function getPendingSubmissions(): Promise<PendingSubmission[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise<PendingSubmission[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SUBMISSIONS, "readonly");
      const req = tx.objectStore(STORE_SUBMISSIONS).getAll();
      req.onsuccess = () => resolve((req.result as PendingSubmission[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removePendingSubmission(id: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SUBMISSIONS, "readwrite");
    tx.objectStore(STORE_SUBMISSIONS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyOfflineDbChanged();
}
