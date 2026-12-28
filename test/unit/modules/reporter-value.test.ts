import {expect, jest, test} from '@jest/globals';
import {createReporterValue} from '../../../src/modules/reporter-value';

const renderValue = (
    value: string,
    copy = jest.fn<(_text: string) => Promise<void>>().mockResolvedValue(undefined)
) => {
    const box = createReporterValue({
        value, copy, label: 'Copy', fullLabel: 'Copy full value', success: 'Copied', failure: 'Copy failed', buttonClass: 'copy'
    });
    return {box, copy};
};

test('shows untrusted results as text and copies only on request', () => {
    const text = '<img src=x onerror=alert(1)>';
    const {box, copy} = renderValue(text);
    expect(box.querySelector('img')).toBeNull();
    expect(box.firstChild?.textContent).toBe(text);
    expect(copy).not.toHaveBeenCalled();
    box.querySelector('button')?.click();
    expect(copy).toHaveBeenCalledWith(text);
});

test('limits the displayed result but copies all of it', () => {
    const text = 'x'.repeat(5001);
    const {box, copy} = renderValue(text);
    expect(box.firstChild?.textContent).toBe(`${'x'.repeat(5000)}…`);
    const button = box.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Copy full value');
    expect(button?.textContent).toBe('');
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
    expect(box.querySelector('button')?.previousSibling?.textContent).toBe('0');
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

test('only the icon activates copying and the result stays plain text', () => {
    const {box, copy} = renderValue('false');
    expect(box.textContent).toBe('false');
    expect(box.querySelector('button')?.getAttribute('aria-label')).toBe('Copy');
    box.click();
    expect(copy).not.toHaveBeenCalled();
});

test('only successful writes show the tick and repeat activation restarts its lifetime', async () => {
    jest.useFakeTimers();
    const {box, copy} = renderValue('0');
    document.body.append(box);
    try {
        const button = box.querySelector('button');
        const status = box.querySelector('[role="status"]');
        button?.click();
        expect(button?.hasAttribute('data-copied')).toBe(false);
        await Promise.resolve();
        expect(button?.hasAttribute('data-copied')).toBe(true);
        expect(status?.textContent).toBe('Copied');
        jest.advanceTimersByTime(1000);
        button?.click();
        await Promise.resolve();
        jest.advanceTimersByTime(1000);
        expect(button?.hasAttribute('data-copied')).toBe(true);
        jest.advanceTimersByTime(500);
        expect(status?.textContent).toBe('');
        expect(button?.hasAttribute('data-copied')).toBe(false);
        copy.mockRejectedValueOnce(new Error('denied'));
        button?.click();
        await Promise.resolve();
        expect(button?.hasAttribute('data-copied')).toBe(false);
        expect(box.querySelector('[role="alert"]')).not.toBeNull();
        button?.click();
        box.remove();
        await Promise.resolve();
        expect(status?.textContent).toBe('');
    } finally {
        box.remove();
        jest.useRealTimers();
    }
});
