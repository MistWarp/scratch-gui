import React, {useRef} from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import useStageContent from '../../src/community/pages/project/use-stage-content.js';
import ProjectStage from '../../src/community/pages/project/ProjectStage.jsx';

jest.mock('../../src/community/locale', () => ({getCommunityLocale: () => 'en', locales: {}}));
jest.mock('../../src/community/i18n.jsx', () => ({
    useCommunityIntl: () => ({locale: 'en', t: key => key, text: key => key})
}));
jest.mock('../../src/lib/community/cached-fetch.js', () => ({preloadContent: () => Promise.resolve()}));
jest.mock('../../src/community/project-realtime.js', () => ({diagnostic: () => {}}));
jest.mock('../../src/community/analytics', () => ({track: () => {}}));

const SANDBOX_FAILURE = 'Some of this project\'s extensions can\'t run in the sandbox, so parts of it may not work. ' +
    'Run it without the sandbox only if you trust the creator.';

const StageContent = ({frame, onState}) => {
    const stageFrame = useRef(frame);
    onState(useStageContent('p1', {projectJsonUrl: 'https://example.com/project.json'}, stageFrame, null));
    return null;
};

const stageProps = {
    project: {id: 'p1', title: 'Test', isOwner: false},
    user: null,
    userLoading: false,
    hasContent: false,
    contentError: false,
    followThemeDecision: true,
    stageHeightRatio: 0.75,
    stageSourceKey: 'k',
    stageFrame: {current: null},
    stageSource: {current: {url: ''}},
    sendThemeToStage: () => {},
    unsandboxed: false,
    setUnsandboxed: () => {},
    runUnsandboxed: () => {},
    customExtensions: [],
    react: () => {},
    reactionBusy: false,
    savingLibrary: false,
    saveAfterLogin: () => {},
    thumbInput: {current: null},
    pickThumbnail: () => {}
};

describe('extensions that fail in the sandbox', () => {
    test('the page learns how many extensions the player could not load', async () => {
        const frame = {contentWindow: {}};
        let state;
        const wrapper = mount(<StageContent
            frame={frame}
            onState={next => {
                state = next;
            }}
        />);
        expect(state.failedExtensions).toBe(0);
        await act(async () => {
            window.dispatchEvent(new MessageEvent('message', {
                source: frame.contentWindow,
                data: {type: 'mw:project-metadata',
                    blockStats: {total: 0, categories: {}},
                    customExtensions: [],
                    failedExtensions: 3,
                    sandboxRefusals: 2}
            }));
            await Promise.resolve();
        });
        expect(state.failedExtensions).toBe(3);
        expect(state.sandboxRefusals).toBe(2);
        wrapper.unmount();
    });

    test('the stage warns that the project may need full access', () => {
        const wrapper = mount(<ProjectStage
            {...stageProps}
            failedExtensions={2}
            sandboxRefusals={2}
        />);
        expect(wrapper.text()).toContain(SANDBOX_FAILURE);
        expect(wrapper.text()).toContain('Run without sandbox');
        wrapper.unmount();
    });

    test('an extension that failed for another reason does not suggest leaving the sandbox', () => {
        const wrapper = mount(<ProjectStage
            {...stageProps}
            failedExtensions={1}
            sandboxRefusals={0}
        />);
        expect(wrapper.text()).toContain('Some of this project\'s extensions couldn\'t load, so parts of it may not work.');
        expect(wrapper.text()).not.toContain(SANDBOX_FAILURE);
        expect(wrapper.text()).not.toContain('Run without sandbox');
        wrapper.unmount();
    });

    test('the stage keeps the usual sandbox note when every extension loaded', () => {
        const wrapper = mount(
            <ProjectStage
                {...stageProps}
                customExtensions={['https://example.com/e.js']}
                failedExtensions={0}
            />
        );
        expect(wrapper.text()).not.toContain(SANDBOX_FAILURE);
        expect(wrapper.text()).toContain('Uses custom extensions, running in a sandbox.');
        wrapper.unmount();
    });
});
