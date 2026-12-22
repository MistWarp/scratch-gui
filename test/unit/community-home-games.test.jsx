import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';

import api from '../../src/community/api';
import HomeGames from '../../src/community/components/HomeGames.jsx';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {explore: jest.fn(), featuredProject: jest.fn(() => Promise.resolve({}))}
}));
jest.mock('../../src/community/components/GameCard.jsx', () => ({
    __esModule: true,
    default: ({className, project}) => (
        <div
            data-game={project.id}
            data-lead={/lead/.test(className)}
        />
    ),
    CardSkeleton: () => null
}));
jest.mock('../../src/community/components/ui/QuietLink.jsx', () => () => null);

const render = async count => {
    api.explore.mockResolvedValue({projects: Array.from({length: count}, (_, index) => ({id: `g${index}`}))});
    const wrapper = mount(<HomeGames />);
    for (let i = 0; i < 4; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
    wrapper.update();
    return wrapper;
};

describe('home projects grid', () => {
    test.each([
        [12, 9, 1],
        [7, 5, 1],
        [3, 3, 0]
    ])('fills whole rows when %i projects are available', async (available, shown, leads) => {
        const wrapper = await render(available);
        expect(wrapper.find('div[data-game]')).toHaveLength(shown);
        expect(wrapper.find('div[data-lead=true]')).toHaveLength(leads);
        wrapper.unmount();
    });
});
