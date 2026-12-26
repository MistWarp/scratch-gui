import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import api from '../../src/community/api';
import ReportModal from '../../src/community/components/ReportModal.jsx';
import {chooseOption, findSelect} from '../helpers/select-menu.js';

const submit = async wrapper => {
    await act(async () => {
        wrapper.find('button').filterWhere(button => button.text() === 'Send report')
            .simulate('click');
        await Promise.resolve();
    });
    wrapper.update();
};

describe('community report dialog', () => {
    afterEach(() => jest.restoreAllMocks());

    test('sends one of Rotur\'s categories with the report', async () => {
        const report = jest.spyOn(api, 'report').mockResolvedValue({ok: true});
        const wrapper = mount(<ReportModal
            type="comment"
            target="c1"
            context="text"
            targetUser="bob"
            onClose={() => {}}
        />);
        chooseOption(wrapper, 'harassment');
        wrapper.find('textarea').simulate('change', {target: {value: 'keeps insulting me'}});
        await submit(wrapper);
        expect(report).toHaveBeenCalledWith('comment', 'c1', 'Harassment or bullying: keeps insulting me', 'text',
            'bob', 'harassment');
        wrapper.unmount();
    });

    test('profile comment reports go only to Rotur and fit the reason limit', async () => {
        const localReport = jest.spyOn(api, 'report').mockResolvedValue({ok: true});
        const send = jest.fn(async () => {});
        const wrapper = mount(<ReportModal
            type="comment"
            target="x:1"
            onReport={send}
            onClose={() => {}}
        />);
        const details = 'a'.repeat(wrapper.find('textarea').prop('maxLength'));
        wrapper.find('textarea').simulate('change', {target: {value: details}});
        chooseOption(wrapper, 'harassment');
        await submit(wrapper);
        expect(send).toHaveBeenCalledWith(`Harassment or bullying: ${details}`);
        expect(send.mock.calls[0][0].length).toBeLessThanOrEqual(1000);
        expect(localReport).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('offers the urgent categories, and says Rotur sees them straight away', async () => {
        const report = jest.spyOn(api, 'report').mockResolvedValue({ok: true});
        const wrapper = mount(<ReportModal
            type="user"
            target="bob"
            onClose={() => {}}
        />);
        const urgent = findSelect(wrapper).prop('options')
            .filter(option => option.group === 'Urgent')
            .map(option => option.value);
        expect(urgent).toEqual(['csea', 'threat_to_life', 'self_harm', 'terrorism']);
        expect(wrapper.text()).not.toContain('safety team');
        chooseOption(wrapper, 'threat_to_life');
        expect(wrapper.text()).toContain("Rotur's safety team sees this report straight away");
        await submit(wrapper);
        expect(report).toHaveBeenCalledWith('user', 'bob', "A threat to someone's life", undefined, undefined,
            'threat_to_life');
        wrapper.unmount();
    });

    test('labels the reason and details fields', () => {
        const wrapper = mount(<ReportModal
            type="comment"
            target="c1"
            onClose={() => {}}
        />);
        const labels = wrapper.find('label');
        expect(labels.at(0).prop('htmlFor')).toBe(wrapper.find('button[role="combobox"]').prop('id'));
        expect(labels.at(1).prop('htmlFor')).toBe(wrapper.find('textarea').prop('id'));
        expect(wrapper.find('button[role="combobox"]').prop('id')).toBeTruthy();
        wrapper.unmount();
    });
});
