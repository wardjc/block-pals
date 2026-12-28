import { COMPANION_IDS, type CompanionId } from './companions';

export const COMPANION_KEY = 'blockpals.companion.v1';

export function loadCompanion(storage: Storage | null): CompanionId {
  try {
    const id = storage?.getItem(COMPANION_KEY);
    return COMPANION_IDS.find(companion => companion === id) ?? 'pip';
  } catch {
    return 'pip'; // Pip still walks with him if storage is blocked.
  }
}

export function saveCompanion(storage: Storage | null, id: CompanionId): void {
  try {
    storage?.setItem(COMPANION_KEY, id);
  } catch {
    // The choice still applies for this session.
  }
}
