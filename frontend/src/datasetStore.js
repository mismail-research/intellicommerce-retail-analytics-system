/** Active dataset shared across Upload → Analyze → Dashboard → Compare */

const KEY = 'intellicommerce_dataset';

export function getActiveDataset() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}

export function setActiveDataset(dataset) {
  localStorage.setItem(KEY, JSON.stringify(dataset));
}

export function clearActiveDataset() {
  localStorage.removeItem(KEY);
}
