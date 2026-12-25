import {IntlProvider} from 'react-intl';
import {
    describeCollabError,
    formatCollabError,
    isRetryableCollabError
} from '../../../src/lib/collaboration/describe-error.js';

const {intl} = new IntlProvider({locale: 'en'}, {}).getChildContext();
const format = (code, fallback, context) => formatCollabError(intl, code, fallback, context);

describe('describeCollabError', () => {
    test('names the room and says what to do', () => {
        expect(format('ROOM_NOT_FOUND', 'raw', {roomId: 'cool-cat-001'}))
            .toBe('No session with the code "cool-cat-001" is open right now. Check the code, or ask for a new invite link.');
        expect(format('ROOM_NOT_FOUND')).toMatch(/^This session is not open/);
        expect(format('ROOM_TAKEN', 'raw', {roomId: 'x'})).toMatch(/already in use\. Start a new session/);
        expect(format('SERVER_UNREACHABLE')).toMatch(/collaboration server/);
    });

    test('every reason the server gives is explained', () => {
        for (const code of ['BANNED', 'DENIED', 'NOT_ALLOWED', 'ROOM_FULL', 'UNVERIFIED', 'VERSION']) {
            expect(format(code, code)).toMatch(/\.$/);
        }
        expect(format('VERSION')).toMatch(/Reload the page/);
    });

    test('unknown or missing codes keep the engine text', () => {
        expect(format(null, 'The host did not answer.')).toBe('The host did not answer.');
        expect(format('SOMETHING_NEW', 'Engine text')).toBe('Engine text');
        expect(format(null)).toMatch(/connection failed/);
    });

    test('known codes are translatable descriptors, engine text is passed through', () => {
        expect(describeCollabError('ROOM_NOT_FOUND', 'raw', {roomId: 'r'})).toEqual({
            message: expect.objectContaining({id: 'mw.collaboration.error.codeNotOpen'}),
            values: {roomId: 'r'}
        });
        expect(describeCollabError('SOMETHING_NEW', 'Engine text')).toEqual({text: 'Engine text'});
    });

    test('only failures that a retry can fix are retryable', () => {
        ['RECONNECT_FAILED', 'ROOM_NOT_FOUND', 'ROOM_FULL', 'SERVER_UNREACHABLE', 'SNAPSHOT_FAILED', 'UNVERIFIED']
            .forEach(code => expect(isRetryableCollabError(code)).toBe(true));
        ['ROOM_TAKEN', 'BANNED', 'DENIED', 'VERSION', null]
            .forEach(code => expect(isRetryableCollabError(code)).toBe(false));
    });
});
