import {watchForElement, RESCAN_INTERVAL_MS} from '../../../src/addons/element-observer';

const mutationsDelivered = () => new Promise(resolve => setTimeout(resolve, 0));
const afterRescan = () => new Promise(resolve => setTimeout(resolve, RESCAN_INTERVAL_MS + 20));

const append = (parent, className) => {
    const element = document.createElement('div');
    element.className = className;
    parent.appendChild(element);
    return element;
};

const watch = (selector, {isReady = () => true, alreadyQueried = true} = {}) => {
    const query = jest.fn();
    const stop = watchForElement({selector, isReady, query, alreadyQueried});
    return {query, stop};
};

describe('addon element observer', () => {
    let watched = [];
    const start = (...args) => {
        const waiter = watch(...args);
        watched.push(waiter);
        return waiter;
    };

    beforeEach(async () => {
        document.body.innerHTML = '';
        await afterRescan();
    });

    afterEach(async () => {
        for (const {stop} of watched) stop();
        watched = [];
        await afterRescan();
    });

    const openInterval = async () => {
        append(document.body, 'tick');
        await mutationsDelivered();
    };

    test('queries at once for an inserted match, nested or not', async () => {
        const {query} = start('.target');
        await openInterval();
        query.mockClear();

        append(document.body, 'target');
        await mutationsDelivered();
        expect(query).toHaveBeenCalledTimes(1);

        const wrapper = document.createElement('div');
        append(wrapper, 'target');
        document.body.appendChild(wrapper);
        await mutationsDelivered();
        expect(query).toHaveBeenCalledTimes(2);
    });

    test('defers unrelated mutations to one rescan', async () => {
        const {query} = start('.target');
        await openInterval();
        query.mockClear();

        for (let i = 0; i < 5; i++) {
            append(document.body, 'unrelated');
            await mutationsDelivered();
        }
        expect(query).not.toHaveBeenCalled();

        await afterRescan();
        expect(query).toHaveBeenCalledTimes(1);
    });

    test('finds a match made by a class change once something else mutates', async () => {
        const existing = append(document.body, 'plain');
        const {query} = start('.target');
        await openInterval();
        query.mockClear();

        existing.className = 'target';
        append(document.body, 'unrelated');
        await afterRescan();
        expect(query).toHaveBeenCalled();
    });

    test('queries in full when a waiter becomes ready', async () => {
        let ready = false;
        append(document.body, 'target');
        const {query} = start('.target', {isReady: () => ready, alreadyQueried: false});
        await openInterval();
        expect(query).not.toHaveBeenCalled();

        ready = true;
        append(document.body, 'unrelated');
        await mutationsDelivered();
        expect(query).toHaveBeenCalledTimes(1);
    });

    test('stops calling a removed waiter', async () => {
        const {query, stop} = start('.target');
        stop();
        append(document.body, 'target');
        await afterRescan();
        expect(query).not.toHaveBeenCalled();
    });
});
