const DB_NAME="mj-erp-offline-v1", DB_VERSION=1, STORE="pending";
function openDb(){return new Promise((resolve,reject)=>{if(!("indexedDB" in globalThis)){reject(new Error("Offline storage is unavailable in this browser."));return}const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:"id"})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error("Could not open offline storage."))})}
function requestResult(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
export async function queueOfflineOperation(operation){
 if(!operation||typeof operation!=="object")throw new Error("A valid operation is required.");
 if(operation.sensitive===true||/(aadhaar|aadhar|pan|bank|accountNumber|ifsc|documentBase64|fileBase64)/i.test(JSON.stringify(operation)))throw new Error("Sensitive identity, bank or document data cannot be stored in the offline queue.");
 const db=await openDb();try{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put({...operation,id:operation.id||crypto.randomUUID(),queuedAt:new Date().toISOString(),syncStatus:"pending"});await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)});return true}finally{db.close()}
}
export async function listPendingOperations(){const db=await openDb();try{return await requestResult(db.transaction(STORE).objectStore(STORE).getAll())}finally{db.close()}}
export async function removeSyncedOperation(id){const db=await openDb();try{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(id);await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}finally{db.close()}}
export async function clearOfflineQueue(){const db=await openDb();try{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).clear();await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}finally{db.close()}}
