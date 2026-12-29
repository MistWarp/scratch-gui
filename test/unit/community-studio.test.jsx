import {topicsByActivity} from '../../src/community/pages/StudioDiscussions.jsx';
import {eventEnd, eventSchedule, unrankedEvent} from '../../src/community/pages/StudioEvents.jsx';
import {studioSuggestions} from '../../src/community/components/HomeStudios.jsx';
import {challengePhase} from '../../src/community/pages/Challenge.jsx';

jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

test('pinned topics stay first and replies bring older discussions forward', () => {
    const topics = topicsByActivity([
        {id: 'a', created: 1, pinned: true},
        {id: 'b', created: 2},
        {id: 'c', created: 3},
        {id: 'd', created: 4, parent: 'b'},
        {id: 'e', created: 5, parent: 'gone'}
    ]);
    expect(topics.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(topics[1]).toMatchObject({replies: 1, last: 4});
});

test('weekly events keep local times, reject reversed dates and span month boundaries', () => {
    const slots = eventSchedule('2026-03-21T11:30', '2026-03-21T12:30', 4);
    expect(slots).toHaveLength(4);
    expect(new Date(slots[3].startsAt)).toEqual(new Date(2026, 3, 11, 11, 30));
    expect(eventSchedule('2026-04-01', '2026-03-30', 1)).toEqual([]);
});

test('showcases finish without judging and competitions still use the challenge clock', () => {
    const space = {startsAt: 10, endsAt: 20, judgingEndsAt: 30};
    for (const eventType of ['showcase', 'feedback', 'build']) {
        expect(eventEnd({...space, eventType})).toBe(20);
        expect(unrankedEvent({eventType})).toBe(true);
        expect(challengePhase({...space, eventType}, 15)).toBe('submissions');
        expect(challengePhase({...space, eventType}, 25)).toBe('finished');
    }
    for (const eventType of ['jam', 'remix', undefined]) {
        expect(challengePhase({...space, eventType}, 25)).toBe('judging');
        expect(eventEnd({...space, eventType})).toBe(30);
        expect(eventEnd({...space, eventType, resultsPublishedAt: 26})).toBe(26);
    }
});

test('studio discovery favours creators of recent plays and skips joined studios', () => {
    const first = {_id: 'one', owner: 'new'};
    const known = {_id: 'two', owner: 'sam'};
    const third = {_id: 'three', owner: 'Sam'};
    expect(studioSuggestions([first, known, third], [known], [{owner: 'sam'}])).toEqual([third, first]);
});
