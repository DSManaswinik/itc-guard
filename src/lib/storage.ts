import type { ExtractionRecord } from '../types/invoice';

const STORAGE_KEY = 'itc_guard_extractions_v1';
const MAX_RECORDS = 40;

export function loadHistoryRecords(): ExtractionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as ExtractionRecord[];
  } catch {
    return [];
  }
}

export function saveHistoryRecords(records: ExtractionRecord[]): void {
  try {
    const trimmed = records.slice(0, MAX_RECORDS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If quota is exceeded, drop inline thumbnails and retry once.
    try {
      const stripped = records.slice(0, MAX_RECORDS).map((r) => ({
        ...r,
        thumbnailDataUrl: null,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore storage write failure if browser denies storage.
    }
  }
}
