import type { Photo } from "./shared";

/**
 * Mốc tài xế bấm xác nhận lúc mất sóng, lưu tạm trên máy (IndexedDB) để tự gửi khi có sóng lại.
 * Mỗi chuyến chỉ giữ một mốc đang chờ: mốc kế tiếp chỉ làm được sau khi mốc này đã gửi xong.
 *
 * Chỉ dùng ở trình duyệt.
 */
export type QueuedMilestone = {
  tripId: string;
  step: number;
  containerNo: string;
  sealNo: string;
  cargoWeightKg?: number;
  /** Ảnh đã tải lên được trước khi mất sóng. */
  photo: Photo | null;
  /** Ảnh chưa tải lên được: giữ nguyên file để gửi sau. */
  photoFile: File | null;
  photoTakenAt?: string;
  lat?: number;
  lng?: number;
  /** Giờ tài xế bấm xác nhận — đây là giờ ghi nhận của mốc. */
  occurredAt: string;
};

const DB_NAME = "nm-tracking";
const STORE = "queued-milestones";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "tripId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Không mở được bộ nhớ của trình duyệt."));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? new Error("Không lưu được trên máy."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Không lưu được trên máy."));
    });
  } finally {
    db.close();
  }
}

export async function saveQueuedMilestone(item: QueuedMilestone): Promise<void> {
  await withStore("readwrite", (store) => store.put(item));
}

export async function loadQueuedMilestone(tripId: string): Promise<QueuedMilestone | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    return ((await withStore("readonly", (store) => store.get(tripId))) as QueuedMilestone | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteQueuedMilestone(tripId: string): Promise<void> {
  try {
    await withStore("readwrite", (store) => store.delete(tripId));
  } catch {
    // Không xoá được thì lần gửi sau máy chủ sẽ từ chối vì mốc đã được ghi nhận.
  }
}
