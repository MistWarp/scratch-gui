import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import api from '../../src/community/api';
import ProjectModerationDialog from '../../src/community/pages/admin/ProjectModerationDialog.jsx';
import ReasonPicker from '../../src/community/pages/admin/ReasonPicker.jsx';
import {accountReasons, projectReasons, toggleReason} from '../../src/community/pages/admin/reason-templates';

const identity = text => text;
const gore = projectReasons(identity).find(reason => reason.id === 'gore').text;
const spam = projectReasons(identity).find(reason => reason.id === 'spam').text;

const chip = (wrapper, label) => wrapper.find('button').filterWhere(node => node.text() === label);

describe('toggling a common reason', () => {
    test('fills an empty box and clears it again', () => {
        expect(toggleReason('', gore)).toBe(gore);
        expect(toggleReason(gore, gore)).toBe('');
    });

    test('keeps what the moderator typed', () => {
        const both = toggleReason('Third time this week.', gore);
        expect(both).toBe(`Third time this week. ${gore}`);
        expect(toggleReason(both, gore)).toBe('Third time this week.');
        expect(toggleReason(`${gore} ${spam} Thanks.`, spam)).toBe(`${gore} Thanks.`);
        expect(toggleReason(`${gore} Thanks.`, gore)).toBe('Thanks.');
    });

    test('keeps line breaks the moderator typed', () => {
        const typed = 'First strike.\n\n';
        expect(toggleReason(typed, gore)).toBe(`${typed}${gore}`);
        expect(toggleReason(`${typed}${gore}`, gore)).toBe(typed);
    });

    test.each([['project', projectReasons], ['account', accountReasons]])(
        'no %s reason contains another one', (name, reasonsFor) => {
            const texts = reasonsFor(identity).map(reason => reason.text);
            for (const text of texts) {
                expect(texts.filter(other => other.includes(text))).toEqual([text]);
                expect(text.length).toBeLessThanOrEqual(300);
            }
        }
    );
});

describe('reason picker', () => {
    test('blocks reasons that would not fit but still lets one be taken out', () => {
        const wrapper = mount(
            <ReasonPicker
                reasons={projectReasons(identity)}
                value={gore}
                maxLength={gore.length + 10}
                onChange={jest.fn()}
            />
        );
        expect(chip(wrapper, 'Spam').prop('disabled')).toBe(true);
        expect(chip(wrapper, 'Gore').prop('disabled')).toBe(false);
        expect(chip(wrapper, 'Gore').prop('aria-pressed')).toBe(true);
        wrapper.unmount();
    });
});

describe('hiding a project', () => {
    afterEach(() => jest.restoreAllMocks());

    test('sends the reason a moderator picked', async () => {
        const hide = jest.spyOn(api.admin, 'hideProject').mockResolvedValue({project: {id: 'p1'}});
        const onDone = jest.fn();
        const wrapper = mount(
            <ProjectModerationDialog
                kind="hide"
                project={{id: 'p1', title: 'Racer'}}
                onClose={jest.fn()}
                onDone={onDone}
            />
        );
        wrapper.update();
        chip(wrapper, 'Gore').simulate('click');
        wrapper.update();
        expect(wrapper.find('textarea').prop('value')).toBe(gore);
        await act(async () => {
            chip(wrapper, 'Hide project').simulate('click');
            await Promise.resolve();
        });
        expect(hide).toHaveBeenCalledWith('p1', gore);
        expect(onDone).toHaveBeenCalled();
        wrapper.unmount();
    });

    test('starts with the cursor in the reason box', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const wrapper = mount(
            <ProjectModerationDialog
                kind="hide"
                project={{id: 'p1', title: 'Racer'}}
                onClose={jest.fn()}
                onDone={jest.fn()}
            />,
            {attachTo: host}
        );
        wrapper.update();
        expect(document.activeElement).toBe(wrapper.find('textarea').getDOMNode());
        wrapper.unmount();
        host.remove();
    });

    test('offers no reasons for a private shadow ban note', () => {
        const wrapper = mount(
            <ProjectModerationDialog
                kind="shadow"
                project={{id: 'p1', title: 'Racer'}}
                onClose={jest.fn()}
                onDone={jest.fn()}
            />
        );
        wrapper.update();
        expect(wrapper.find('textarea')).toHaveLength(1);
        expect(wrapper.find(ReasonPicker)).toHaveLength(0);
        wrapper.unmount();
    });
});
