import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import api from '../../src/community/api';
import AiDisclosureModal, {useShareQuestion} from '../../src/community/components/AiDisclosureModal.jsx';
import AiTag from '../../src/community/components/AiTag.jsx';
import AiUseSummary from '../../src/community/components/AiUseSummary.jsx';
import ReportModal from '../../src/community/components/ReportModal.jsx';
import {chooseOption, optionValues} from '../helpers/select-menu.js';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {report: jest.fn(), reportAi: jest.fn(), updateProject: jest.fn()}
}));

const settle = async (wrapper, action) => {
    await act(async () => {
        action();
        await Promise.resolve();
        await Promise.resolve();
    });
    wrapper.update();
};
const button = (wrapper, label) => wrapper.find('button').filterWhere(node => node.text() === label);
const answer = (wrapper, value) => wrapper.find(`input[type="radio"][value="${value}"]`).simulate('change');

beforeEach(() => jest.clearAllMocks());

describe('AI tag', () => {
    test('labels AI projects and nothing else', () => {
        expect(mount(<AiTag project={{aiLevel: 'generated'}} />).text()).toBe('AI-made');
        expect(mount(<AiTag project={{aiLevel: 'assisted'}} />).text()).toBe('AI-assisted');
        expect(mount(<AiTag project={{aiLevel: 'none'}} />).isEmptyRender()).toBe(true);
        expect(mount(<AiTag project={{}} />).isEmptyRender()).toBe(true);
    });
});

describe('sharing question', () => {
    const Sharer = ({project, share}) => {
        const {askThenShare, shareQuestion} = useShareQuestion(project.id);
        return <div><button onClick={() => askThenShare(project, share)}>{'Go'}</button>{shareQuestion}</div>;
    };

    test('asks before the first share and passes the answer on', async () => {
        const share = jest.fn(() => Promise.resolve());
        const wrapper = mount(
            <Sharer
                project={{id: 'p', sharedAt: 0}}
                share={share}
            />
        );
        await settle(wrapper, () => button(wrapper, 'Go').simulate('click'));
        expect(share).not.toHaveBeenCalled();
        expect(button(wrapper, 'Share project').prop('disabled')).toBe(true);
        answer(wrapper, 'assisted');
        button(wrapper, 'Art').simulate('click');
        await settle(wrapper, () => button(wrapper, 'Share project').simulate('click'));
        expect(share).toHaveBeenCalledWith({level: 'assisted', uses: ['art']});
        expect(wrapper.find('input[type="radio"]').exists()).toBe(false);
        wrapper.unmount();
    });

    test('does not ask again', async () => {
        const share = jest.fn(() => Promise.resolve());
        const wrapper = mount(
            <Sharer
                project={{id: 'p', sharedAt: 5}}
                share={share}
            />
        );
        await settle(wrapper, () => button(wrapper, 'Go').simulate('click'));
        expect(share).toHaveBeenCalledWith(null);
        wrapper.unmount();
    });
});

describe('leaving a project', () => {
    test('drops an open question and ignores a label that saves late', async () => {
        const share = jest.fn(() => Promise.resolve());
        const Sharer = ({project}) => {
            const {askThenShare, shareQuestion} = useShareQuestion(project.id);
            return <div><button onClick={() => askThenShare(project, share)}>{'Go'}</button>{shareQuestion}</div>;
        };
        const sharer = mount(<Sharer project={{id: 'a'}} />);
        await settle(sharer, () => button(sharer, 'Go').simulate('click'));
        expect(sharer.find('input[type="radio"]').exists()).toBe(true);
        await settle(sharer, () => sharer.setProps({project: {id: 'b'}}));
        expect(sharer.find('input[type="radio"]').exists()).toBe(false);
        sharer.unmount();

        let finish;
        api.updateProject.mockReturnValue(new Promise(resolve => {
            finish = resolve;
        }));
        const onSaved = jest.fn();
        const summary = mount(
            <AiUseSummary
                onSaved={onSaved}
                project={{id: 'a', isOwner: true}}
            />
        );
        button(summary, 'Change answer').simulate('click');
        answer(summary, 'none');
        await settle(summary, () => button(summary, 'Save answer').simulate('click'));
        await settle(summary, () => summary.setProps({project: {id: 'b', isOwner: true}}));
        await settle(summary, () => finish({project: {id: 'a'}}));
        expect(onSaved).not.toHaveBeenCalled();
        summary.unmount();
    });
});

describe('answering reports', () => {
    test('needs a real answer and keeps the dialog open when saving fails', async () => {
        const onSubmit = jest.fn(() => Promise.reject(new Error('Offline')));
        const wrapper = mount(
            <AiDisclosureModal
                kind="answer"
                project={{aiLabelRequest: {uses: ['art']}}}
                onClose={() => {}}
                onSubmit={onSubmit}
            />
        );
        expect(wrapper.find('input[type="radio"]')).toHaveLength(3);
        answer(wrapper, 'none');
        expect(wrapper.text()).toContain('A moderator will take a look.');
        await settle(wrapper, () => button(wrapper, 'Save answer').simulate('click'));
        expect(wrapper.text()).toContain('Offline');
        wrapper.unmount();
    });
});

describe('AI use summary', () => {
    test('says who set the label and only lets the creator change their own', () => {
        const own = mount(
            <AiUseSummary
                onSaved={() => {}}
                project={{id: 'p', isOwner: true, aiDisclosure: {level: 'none'}}}
            />
        );
        expect(own.text()).toContain('The creator says they didn\'t use AI.');
        expect(button(own, 'Change answer').exists()).toBe(true);
        const moderated = mount(
            <AiUseSummary
                onSaved={() => {}}
                project={{id: 'p', isOwner: true, aiDisclosure: {level: 'generated', uses: ['code'], setBy: 'moderator'}}}
            />
        );
        expect(moderated.text()).toContain('Used for: Code');
        expect(moderated.text()).toContain('A moderator set this label.');
        expect(button(moderated, 'Change answer').exists()).toBe(false);
        const moderator = mount(
            <AiUseSummary
                onSaved={() => {}}
                project={{
                    id: 'p',
                    isOwner: true,
                    labelsAiAsModerator: true,
                    aiDisclosure: {level: 'generated', setBy: 'moderator'}
                }}
            />
        );
        button(moderator, 'Change AI label').simulate('click');
        expect(moderator.find(AiDisclosureModal).text()).toContain('Set the AI label');
        expect(moderator.find(AiDisclosureModal).text()).toContain('No label');
    });
});

describe('reporting unlabelled AI', () => {
    test('sends it to the AI reports instead of the moderators', async () => {
        api.reportAi.mockResolvedValue({ok: true});
        const wrapper = mount(
            <ReportModal
                type="project"
                target="p1"
                canReportAi
                onClose={() => {}}
            />
        );
        chooseOption(wrapper, 'undisclosed_ai');
        expect(button(wrapper, 'Send report').prop('disabled')).toBe(true);
        button(wrapper, 'Art').simulate('click');
        await settle(wrapper, () => button(wrapper, 'Send report').simulate('click'));
        expect(api.reportAi).toHaveBeenCalledWith('p1', ['art'], '');
        expect(api.report).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('we\'ll ask the creator to add a label');
        wrapper.unmount();
    });

    test('is not offered for labelled projects or other content', () => {
        const wrapper = mount(
            <ReportModal
                type="comment"
                target="c1"
                onClose={() => {}}
            />
        );
        expect(optionValues(wrapper)).not.toContain('undisclosed_ai');
        wrapper.unmount();
    });
});
