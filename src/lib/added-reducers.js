const reducers = {};
const listeners = new Set();

export const addedReducers = () => reducers;

export const addReducer = (name, reducer) => {
    reducers[name] = reducer;
    for (const listener of listeners) listener();
};

export const onReducerAdded = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
