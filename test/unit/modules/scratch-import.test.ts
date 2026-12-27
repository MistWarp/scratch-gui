/** @jest-environment node */

import {describe, expect, jest, test} from '@jest/globals';
import {ScratchImportError, isScratchId, lookUpScratchProject} from '../../../src/modules/scratch-import';

const answering = (...answers: Response[]) => jest.fn<typeof fetch>(() => {
    const [answer = Response.error()] = answers.length > 1 ? answers.splice(0, 1) : answers;
    return Promise.resolve(answer.clone());
});
const refusing = (reason: string) => new Response(reason, {status: 503});
const found = () => Response.json({title: 'Cat', token: '1_a'});
const wait = () => Promise.resolve();
const reasonOf = (lookup: Promise<unknown>) => lookup.then(() => 'found', (error: unknown) => (
    error instanceof ScratchImportError ? error.reason : 'other'
));

describe('importing a Scratch project', () => {
    test('recognises only Scratch project numbers', () => {
        expect(['1', '10128407'].every(isScratchId)).toBe(true);
        expect(['', '0', '01', '-1', '1.5', 'mw-1', 'p178', '1/2', '1234567890123'].some(isScratchId)).toBe(false);
    });

    test('asks the relay for the title and token', async () => {
        const fetch = answering(found());
        expect(await lookUpScratchProject('123', {fetch})).toEqual({title: 'Cat', token: '1_a'});
        expect(fetch.mock.calls[0]?.[0]).toBe('https://relay.mistwarp.org/v1/scratch/123');
    });

    test('counts a page inside another website as an embed', async () => {
        const fetch = answering(found());
        const place = globalThis as {window?: unknown};
        place.window = {location: {search: ''}, parent: {}};
        try {
            await lookUpScratchProject('123', {fetch});
        } finally {
            delete place.window;
        }
        expect(fetch.mock.calls[0]?.[0]).toBe('https://relay.mistwarp.org/v1/scratch/123?for=embed');
    });

    test('never asks about anything but a number', async () => {
        const fetch = answering(found());
        expect(await reasonOf(lookUpScratchProject('../pass', {fetch}))).toBe('target');
        expect(fetch).not.toHaveBeenCalled();
    });

    test('waits its turn when the relay is busy, then gives up', async () => {
        const recovering = answering(refusing('busy'), refusing('busy'), found());
        expect((await lookUpScratchProject('123', {fetch: recovering, wait})).title).toBe('Cat');
        const stuck = answering(refusing('busy'));
        expect(await reasonOf(lookUpScratchProject('123', {fetch: stuck, wait}))).toBe('busy');
        expect(stuck).toHaveBeenCalledTimes(7);
    });

    test.each(['missing', 'off', 'scratch', 'spent'])('reports %s without trying again', async reason => {
        const fetch = answering(refusing(reason));
        expect(await reasonOf(lookUpScratchProject('123', {fetch, wait}))).toBe(reason);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    test('treats anything unexpected as unreachable', async () => {
        for (const answer of [refusing('<html>'), refusing('toString'), new Response('{}'), new Response('no')]) {
            expect(await reasonOf(lookUpScratchProject('123', {fetch: answering(answer), wait}))).toBe('unreachable');
        }
        const offline = jest.fn<typeof fetch>(() => Promise.reject(new TypeError('Failed to fetch')));
        expect(await reasonOf(lookUpScratchProject('123', {fetch: offline, wait}))).toBe('unreachable');
    });
});
