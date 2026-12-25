const KEY = 'activeDataset';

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

/** Payload fields to send with analyze / dashboard / compare calls. */
export function datasetPayload() {
  const d = getActiveDataset();
  if (!d?.path) return {};
  return {
    csv_path: d.path,
    transaction_col: d.transactionCol || undefined,
    product_col: d.productCol || undefined,
  };
}
