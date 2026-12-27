// Photos live on the phone, in IndexedDB. Each record keeps:
//   image  JPEG with the ruler        clean  the same frame without it
//   meta   camera matrices and ruler endpoints, enough to redraw the ruler on another image
let opening;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const r = indexedDB.open('ar-ruler', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
}));
async function run(mode, action) {
  const tx = (await open()).transaction('photos', mode);
  const request = action(tx.objectStore('photos'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
export const savePhoto = (photo) => run('readwrite', (s) => s.put(photo));
export const listPhotos = async () => (await run('readonly', (s) => s.getAll())).reverse();
export const deletePhoto = (id) => run('readwrite', (s) => s.delete(id));
