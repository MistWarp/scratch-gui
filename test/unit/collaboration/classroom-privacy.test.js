import {avatarForCollabUser} from '../../../src/lib/collaboration/avatar.js';

const STUDENT_KEY = 'mw:classroom-student';

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    localStorage.clear();
});

describe('collaboration avatars', () => {
    test('never requests a Rotur avatar for a class account', () => {
        const url = avatarForCollabUser({username: 'ada~k7p2q', handle: 'ada~k7p2q'});
        expect(url).toMatch(/^data:image\/svg\+xml,/);
        expect(url).not.toContain('rotur.dev');
    });

    test('a student session shows initials for everyone', () => {
        localStorage.setItem(STUDENT_KEY, '1');
        const url = avatarForCollabUser({username: 'Mist', handle: 'mist'});
        expect(url).toMatch(/^data:image\/svg\+xml,/);
        expect(url).not.toContain('rotur.dev');
    });

    test('Rotur users outside a student session keep their Rotur avatar', () => {
        expect(avatarForCollabUser({username: 'Mist', handle: 'mist'})).toBe('https://avatars.rotur.dev/mist?app=app_1938b6a87799f862');
        expect(avatarForCollabUser({username: 'Guest'})).toBeNull();
    });
});
