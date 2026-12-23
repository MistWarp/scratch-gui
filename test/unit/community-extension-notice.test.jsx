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
    react: () => {},
    reactionBusy: false,
    savingLibrary: false,
    saveAfterLogin: () => {},
    thumbInput: {current: null},
    pickThumbnail: () => {}
};

describe('extensions that fail to load', () => {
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
                    failedExtensions: 3}
            }));
            await Promise.resolve();
        });
        expect(state.failedExtensions).toBe(3);
        wrapper.unmount();
    });

    test('the stage says so when an extension could not load, and never offers full access', () => {
        const wrapper = mount(<ProjectStage
            {...stageProps}
            failedExtensions={1}
        />);
        expect(wrapper.text()).toContain('Some of this project\'s extensions couldn\'t load, so parts of it may not work.');
        expect(wrapper.text()).not.toContain('sandbox');
        wrapper.unmount();
    });

    test('the stage says nothing about extensions when they all loaded', () => {
        const wrapper = mount(<ProjectStage
            {...stageProps}
            failedExtensions={0}
        />);
        expect(wrapper.text()).not.toContain('extensions');
        wrapper.unmount();
    });
});
