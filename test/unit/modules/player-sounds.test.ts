import {expect, jest, test} from '@jest/globals';
import {
    fetchPlayerFile, playerFileFormat, playerSoundsFromParam, playerSoundsToParam, readPlayerSounds
} from '../../../src/modules/player-sounds';

const hash = (number: number) => String(number).padStart(32, '0');
const listOf = (count: number) => Object.fromEntries(
    Array.from({length: count}, (_, index) => [hash(index), hash(index + 1000)])
);

test('keeps only well formed copies', () => {
    const sounds = readPlayerSounds({
        [hash(1)]: hash(2),
        '../secrets': hash(3),
        [hash(4)]: 'https://elsewhere.test/a.ogg',
        [hash(5)]: 6
    });
    expect([...sounds]).toEqual([[`${hash(1)}.wav`, `${hash(2)}.ogg`]]);
    for (const value of [null, undefined, 'text', 3, []]) expect(readPlayerSounds(value).size).toBe(0);
});

test('carries the list through an address and leaves out what would make it too long', () => {
    const sounds = readPlayerSounds(listOf(2));
    expect(playerSoundsFromParam(playerSoundsToParam(sounds))).toEqual(sounds);
    expect(playerSoundsFromParam(playerSoundsToParam(readPlayerSounds(listOf(150)))).size).toBe(100);
    for (const value of [null, undefined, '', 'x-y.z', `${hash(1)}-`]) expect(playerSoundsFromParam(value).size).toBe(0);
    expect(playerSoundsToParam(new Map())).toBe('');
});

test('asks for the copy first and the sound itself when the copy fails', async () => {
    const sounds = readPlayerSounds({[hash(1)]: hash(2)});
    const fetchFile = jest.fn((file: string) => Promise.resolve(file));
    await expect(fetchPlayerFile(sounds, `${hash(1)}.wav`, fetchFile)).resolves.toBe(`${hash(2)}.ogg`);
    await expect(fetchPlayerFile(sounds, `${hash(3)}.wav`, fetchFile)).resolves.toBe(`${hash(3)}.wav`);
    await expect(fetchPlayerFile(null, `${hash(1)}.wav`, fetchFile)).resolves.toBe(`${hash(1)}.wav`);

    fetchFile.mockClear();
    fetchFile.mockRejectedValueOnce(new Error('missing'));
    await expect(fetchPlayerFile(sounds, `${hash(1)}.wav`, fetchFile)).resolves.toBe(`${hash(1)}.wav`);
    expect(fetchFile.mock.calls).toEqual([[`${hash(2)}.ogg`], [`${hash(1)}.wav`]]);
});

test('names the format after what arrived', () => {
    const ogg = new TextEncoder().encode('OggS and the rest');
    const wav = new TextEncoder().encode('RIFF and the rest');
    expect(playerFileFormat('wav', ogg)).toBe('ogg');
    expect(playerFileFormat('wav', wav)).toBe('wav');
    expect(playerFileFormat('wav', new Uint8Array())).toBe('wav');
    expect(playerFileFormat('png', ogg)).toBe('png');
});
