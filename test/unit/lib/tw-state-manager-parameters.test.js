import {
    confirmProjectSwitch,
    parseNonNegativeURLNumber,
    projectParameters,
    restoreRouterURL
} from '../../../src/lib/components/tw-state-manager-hoc';

describe('state manager URL number parsing', () => {
    test('accepts finite non-negative values', () => {
        expect(parseNonNegativeURLNumber('0')).toBe(0);
        expect(parseNonNegativeURLNumber('60')).toBe(60);
        expect(parseNonNegativeURLNumber('2.5')).toBe(2.5);
    });

    test('rejects values that cannot be applied safely', () => {
        expect(parseNonNegativeURLNumber('-1')).toBeNull();
        expect(parseNonNegativeURLNumber('fast')).toBeNull();
        expect(parseNonNegativeURLNumber('Infinity')).toBeNull();
    });
});

describe('project URL overrides', () => {
    const options = {
        framerate: 60,
        interpolation: true,
        highQualityPen: true,
        customStageSize: {width: 640, height: 450},
        runtimeOptions: {maxClones: Infinity, fencing: false, miscLimits: false},
        compilerOptions: {enabled: true}
    };

    test('changing one option keeps the other stored values local to this project', () => {
        const next = {...options, runtimeOptions: {...options.runtimeOptions, fencing: true}};
        expect(projectParameters('?offscreen&fps=50', next, options).toString()).toBe('fps=50');
        expect(projectParameters('', {...options, framerate: 35}, options).toString()).toBe('fps=35');
    });

    test('without a frame, the full set of options is still written to the URL', () => {
        const result = projectParameters('?60fps&nocompile', options, null);
        expect(Object.fromEntries(result)).toEqual({
            size: '640x450',
            fps: '60',
            interpolate: '',
            hqpen: '',
            clones: 'Infinity',
            offscreen: '',
            limitless: ''
        });
    });
});

describe('state manager project switching', () => {
    test('uses the in-app confirmation when no host override is supplied', async () => {
        const openDialog = jest.fn(config => config.onCancel());

        await expect(confirmProjectSwitch({
            openDialog,
            message: 'Switch?'
        })).resolves.toBe(false);

        expect(openDialog).toHaveBeenCalledWith(expect.objectContaining({
            type: 'confirm',
            message: 'Switch?'
        }));
    });

    test('supports asynchronous host confirmations', async () => {
        await expect(confirmProjectSwitch({
            confirmWithMessage: () => Promise.resolve(true),
            openDialog: jest.fn(),
            message: 'Switch?'
        })).resolves.toBe(true);
    });

    test('restores the loaded project URL after a cancelled navigation', () => {
        window.history.replaceState({}, '', '/editor?mode=test#999');
        const router = {
            generateURL: jest.fn(() => '/editor?mode=test#123')
        };

        expect(restoreRouterURL(router, {
            projectId: '123',
            isPlayerOnly: false,
            isFullScreen: false
        })).toBe(true);

        expect(window.location.hash).toBe('#123');
    });
});
