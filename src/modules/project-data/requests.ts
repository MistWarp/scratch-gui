const settled = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
    request.onsuccess = () => {
        resolve(request.result);
    };
    request.onerror = () => {
        reject(request.error ?? new Error('The database request failed.'));
    };
});

const finished = (transaction: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
    const fail = () => {
        reject(transaction.error ?? new Error('The database change was cancelled.'));
    };
    transaction.oncomplete = () => {
        resolve();
    };
    transaction.onabort = fail;
    transaction.onerror = fail;
});

export {finished, settled};
