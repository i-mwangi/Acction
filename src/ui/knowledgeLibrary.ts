import { isPreview } from './transport';

export interface LibraryFile { id: string; name: string; size: number; added: string; status: string; detail: string; columns: number; text: string; blob: File }
export interface LibraryDraft { notes: string; fields: { industries: string; sizes: string; technologies: string; roles: string; pains: string }; proposed: boolean; files: LibraryFile[] }
let database: Promise<IDBDatabase> | undefined;
function db() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('acction-knowledge-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(new Error('Browser storage unavailable. Your library could not be saved.')); };
  });
}
export async function libraryScope() {
  if (isPreview) return 'local-preview';
  const { view } = await import('@forge/bridge');
  const context = await view.getContext();
  if (!context.accountId || !context.cloudId) throw new Error('Cannot identify your private library. Refresh the app.');
  return `${context.cloudId}:${context.accountId}`;
}
export async function readLibrary(scope: string): Promise<LibraryDraft | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = database.transaction('drafts').objectStore('drafts').get(scope);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Could not restore your knowledge library.'));
  });
}
export async function saveLibrary(scope: string, draft: LibraryDraft) {
  const database = await db();
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('drafts', 'readwrite');
    tx.objectStore('drafts').put(draft, scope);
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(new Error('Could not save your knowledge library. Browser storage may be full.'));
  });
}
