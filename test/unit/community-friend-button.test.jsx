import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import FriendButton from '../../src/community/components/FriendButton.jsx';
import rotur from '../../src/community/rotur';

jest.mock('../../src/community/rotur', () => ({
    friendState: jest.fn(),
    requestFriend: jest.fn(() => Promise.resolve()),
    acceptFriend: jest.fn(() => Promise.resolve()),
    declineFriend: jest.fn(() => Promise.resolve()),
    cancelFriendRequest: jest.fn(() => Promise.resolve()),
    removeFriend: jest.fn(() => Promise.resolve())
}));

const flush = () => act(() => new Promise(resolve => setTimeout(resolve, 0)));

const render = async (state, onError = jest.fn()) => {
    rotur.friendState.mockResolvedValue(state);
    const wrapper = mount(<FriendButton
        username="bob"
        onError={onError}
    />);
    await flush();
    wrapper.update();
    return wrapper;
};

const labels = wrapper => wrapper.find('button').map(button => button.text());

beforeEach(() => jest.clearAllMocks());

describe('friend button', () => {
    test('sends a request and shows it as sent', async () => {
        const wrapper = await render('none');
        expect(labels(wrapper)).toEqual(['Add friend']);
        rotur.friendState.mockResolvedValue('outgoing');
        wrapper.find('button').simulate('click');
        await flush();
        wrapper.update();
        expect(rotur.requestFriend).toHaveBeenCalledWith('bob');
        expect(labels(wrapper)).toEqual(['Request sent']);
    });

    test('accepts or declines an incoming request', async () => {
        const wrapper = await render('incoming');
        expect(labels(wrapper)).toEqual(['Accept request', 'Decline']);
        rotur.friendState.mockResolvedValue('friends');
        wrapper.find('button').at(0)
            .simulate('click');
        await flush();
        wrapper.update();
        expect(rotur.acceptFriend).toHaveBeenCalledWith('bob');
        expect(labels(wrapper)).toEqual(['Friends']);
    });

    test('cancels a sent request', async () => {
        const wrapper = await render('outgoing');
        rotur.friendState.mockResolvedValue('none');
        wrapper.find('button').simulate('click');
        await flush();
        wrapper.update();
        expect(rotur.cancelFriendRequest).toHaveBeenCalledWith('bob');
        expect(labels(wrapper)).toEqual(['Add friend']);
    });

    test('shows the error and keeps the real state when Rotur refuses', async () => {
        const onError = jest.fn();
        const wrapper = await render('none', onError);
        rotur.requestFriend.mockRejectedValueOnce(new Error('Too many requests'));
        wrapper.find('button').simulate('click');
        await flush();
        wrapper.update();
        expect(onError).toHaveBeenLastCalledWith('Too many requests');
        expect(labels(wrapper)).toEqual(['Add friend']);
    });

    test('ignores a slow refresh from an earlier action', async () => {
        const wrapper = await render('none');
        let finishSlowRead;
        rotur.friendState.mockImplementationOnce(() => new Promise(resolve => {
            finishSlowRead = resolve;
        }));
        wrapper.find('button').simulate('click');
        await flush();
        wrapper.update();
        expect(labels(wrapper)).toEqual(['Request sent']);
        rotur.friendState.mockResolvedValue('none');
        wrapper.find('button').simulate('click');
        await flush();
        await act(async () => finishSlowRead('outgoing'));
        wrapper.update();
        expect(labels(wrapper)).toEqual(['Add friend']);
    });

    test('drops a late failure after the profile goes away', async () => {
        const onError = jest.fn();
        const wrapper = await render('none', onError);
        let fail;
        rotur.requestFriend.mockImplementationOnce(() => new Promise((resolve, reject) => {
            fail = reject;
        }));
        wrapper.find('button').simulate('click');
        wrapper.unmount();
        onError.mockClear();
        await act(async () => fail(new Error('Too many requests')));
        expect(onError).not.toHaveBeenCalled();
    });

    test('keeps a sent request showing when Rotur will not share the friend list', async () => {
        const wrapper = await render(null);
        rotur.friendState.mockResolvedValue(null);
        wrapper.find('button').simulate('click');
        await flush();
        wrapper.update();
        expect(rotur.requestFriend).toHaveBeenCalledWith('bob');
        expect(labels(wrapper)).toEqual(['Request sent']);
    });
});
