import {expect, jest, test} from '@jest/globals';
import {createReporterValue} from '../../../src/modules/reporter-value';

const renderValue = (
    value: string,
    copy = jest.fn<(_text: string) => Promise<void>>().mockResolvedValue(undefined)
) => {
    const box = createReporterValue({
        value, copy, label: 'Copy', fullLabel: 'Copy full value', failure: 'Copy failed', buttonClass: 'copy'
    });
    return {box, copy};
};

test('shows untrusted results as text and copies only on request', () => {
    const text = '<img src=x onerror=alert(1)>';
    const {box, copy} = renderValue(text);
    expect(box.querySelector('img')).toBeNull();
    expect(box.lastChild?.textContent).toBe(text);
    expect(copy).not.toHaveBeenCalled();
    box.querySelector('button')?.click();
    expect(copy).toHaveBeenCalledWith(text);
});

test('limits the displayed result but copies all of it', () => {
    const text = 'x'.repeat(5001);
    const {box, copy} = renderValue(text);
    expect(box.lastChild?.textContent).toBe(`${'x'.repeat(5000)}…`);
    const button = box.querySelector('button');
    expect(button?.textContent).toBe('Copy full value');
    button?.click();
    expect(copy).toHaveBeenCalledWith(text);
});

test('does not replace the clipboard with an empty result', () => {
    expect(renderValue('').box.querySelector('button')).toBeNull();
});

test('announces a clipboard error without replacing the result', async () => {
    const {box} = renderValue('0', jest.fn<(_text: string) => Promise<void>>().mockRejectedValue(new Error('denied')));
    box.querySelector('button')?.click();
    await Promise.resolve();
    expect(box.querySelector('[role="alert"]')?.textContent).toBe('Copy failed');
    expect(box.lastChild?.textContent).toBe('0');
});

test('a retry replaces the previous alert and success clears it', async () => {
    const {box, copy} = renderValue('42');
    copy.mockRejectedValueOnce(new Error('denied')).mockRejectedValueOnce(new Error('denied'));
    const button = box.querySelector('button');
    button?.click();
    await Promise.resolve();
    const first = box.querySelector('[role="alert"]');
    expect(first).not.toBeNull();
    button?.click();
    await Promise.resolve();
    expect(box.contains(first)).toBe(false);
    expect(box.querySelectorAll('[role="alert"]')).toHaveLength(1);
    button?.click();
    await Promise.resolve();
    expect(box.querySelector('[role="alert"]')).toBeNull();
});
