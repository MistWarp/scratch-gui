import {createFractchClient} from '../../../src/lib/code-mode/fractch-client.js';
import {createEngine} from '../../../src/lib/code-mode/fractch-engine.js';
import {loadVm} from '../../helpers/code-mode-fixture.js';

describe('the code worker', () => {
    let vm;
    let targetId;
    let worker;

    beforeAll(async () => {
        ({vm} = await loadVm());
        targetId = vm.runtime.targets.find(target => !target.isStage).id;
    });

    beforeEach(() => {
        global.Worker = class {};
        worker = {postMessage: jest.fn(), terminate: jest.fn()};
    });

    afterEach(() => {
        delete global.Worker;
    });

    const waitForMessages = count => new Promise(resolve => {
        const check = () => {
            if (worker.postMessage.mock.calls.length >= count) resolve();
            else setTimeout(check, 0);
        };
        check();
    });

    test('hands waiting requests to the page when it cannot start', async () => {
        const client = createFractchClient({spawn: () => worker});
        const first = client.emit(vm, targetId);
        const second = client.facts(['when flag {\n}\n']);
        await waitForMessages(3);
        worker.onerror({preventDefault: () => {}});

        const expected = createFractchClient({spawn: null});
        delete global.Worker;
        expect((await first).text).toBe((await expected.emit(vm, targetId)).text);
        expect(await second).toHaveLength(1);
        expect((await client.emit(vm, targetId)).text).toBe((await first).text);
        expect(worker.terminate).toHaveBeenCalled();
    });

    test('rejects waiting requests when it stops after working, then carries on in the page', async () => {
        const engine = createEngine();
        const client = createFractchClient({spawn: () => worker});
        const first = client.emit(vm, targetId);
        await waitForMessages(2);
        for (const [{id, message}] of worker.postMessage.mock.calls) {
            worker.onmessage({data: {id, result: engine.handle(message)}});
        }
        const {text} = await first;

        const lost = client.emit(vm, targetId);
        await waitForMessages(3);
        worker.onerror({preventDefault: () => {}});
        await expect(lost).rejects.toThrow('The code worker stopped. Try again.');
        expect((await client.emit(vm, targetId)).text).toBe(text);
    });
});
