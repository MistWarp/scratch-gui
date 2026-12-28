import {addReducer, addedReducers, onReducerAdded} from '../../../src/lib/added-reducers.js';

test('tells the store about a reducer that arrives after startup', () => {
    const listener = jest.fn();
    const stop = onReducerAdded(listener);
    const reducer = () => null;
    addReducer('late', reducer);
    expect(addedReducers().late).toBe(reducer);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    addReducer('later', reducer);
    expect(listener).toHaveBeenCalledTimes(1);
});
