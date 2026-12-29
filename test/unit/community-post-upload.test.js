import {accountKey, ensureScopes, getAccessToken} from '../../src/lib/rotur/client.js';
import {MAX_UPLOAD_BYTES, uploadPostAttachment} from '../../src/community/post-upload.js';

jest.mock('../../src/lib/rotur/client.js', () => ({
    accountKey: jest.fn(() => 'member'),
    ensureScopes: jest.fn(() => Promise.resolve(true)),
    getAccessToken: jest.fn(() => Promise.resolve('fresh-token'))
}));

const file = new File(['pixels'], 'costume.png', {type: 'image/png'});
const url = `https://avatars.rotur.dev/.attachments/${'a'.repeat(64)}.png`;
let request;

beforeEach(() => {
    request = {
        open: jest.fn(),
        setRequestHeader: jest.fn(),
        upload: {},
        status: 201,
        response: {url},
        send: jest.fn(() => {
            request.upload.onprogress({lengthComputable: true, loaded: 2, total: 3});
            request.onload();
        })
    };
    jest.spyOn(window, 'XMLHttpRequest').mockImplementation(() => request);
});

afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
});

test('uploads only the file to Pounce storage and returns the permanent post URL', async () => {
    const progress = jest.fn();
    await expect(uploadPostAttachment(file, progress)).resolves.toBe(url);
    expect(ensureScopes).toHaveBeenCalledWith(['posts:create'], {prompt: true});
    expect(request.open).toHaveBeenCalledWith('POST', 'https://api.rotur.dev/v2/attachments');
    expect(request.setRequestHeader).toHaveBeenCalledWith('Authorization', 'Bearer fresh-token');
    expect(request.responseType).toBe('json');
    const [form] = request.send.mock.calls[0];
    expect(Array.from(form.keys())).toEqual(['file']);
    expect(form.get('file')).toBe(file);
    expect(progress).toHaveBeenCalledWith(67);
});

test('does not upload without consent, a valid session, or the original account', async () => {
    ensureScopes.mockResolvedValueOnce(false);
    await expect(uploadPostAttachment(file)).rejects.toThrow('permission');
    expect(getAccessToken).not.toHaveBeenCalled();
    getAccessToken.mockResolvedValueOnce(null);
    await expect(uploadPostAttachment(file)).rejects.toThrow('Sign in');
    accountKey.mockReturnValueOnce('previous');
    await expect(uploadPostAttachment(file)).rejects.toThrow('account changed');
    expect(request.send).not.toHaveBeenCalled();
});

test('keeps an upload that finishes after an account switch out of the new draft', async () => {
    request.send.mockImplementationOnce(() => {
        accountKey.mockReturnValueOnce('other');
        request.onload();
    });
    await expect(uploadPostAttachment(file)).rejects.toThrow('account changed');
    expect(request.send).toHaveBeenCalledTimes(1);
});

test('keeps the post type and size limits ahead of authorization', async () => {
    await expect(uploadPostAttachment({type: 'image/svg+xml'})).rejects.toThrow('PNG');
    await expect(uploadPostAttachment({type: 'video/webm', size: MAX_UPLOAD_BYTES + 1})).rejects.toThrow('10 MB');
    expect(ensureScopes).not.toHaveBeenCalled();
    expect(request.send).not.toHaveBeenCalled();
});

test('rejects missing or temporary links and reports failed uploads', async () => {
    for (const response of [null, {}, {url: 'https://chats.mistwarp.org/attachments/temporary'}]) {
        request.response = response;
        await expect(uploadPostAttachment(file)).rejects.toThrow('Could not upload');
    }
    request.status = 415;
    request.response = {error: 'Attach a supported image or video.'};
    await expect(uploadPostAttachment(file)).rejects.toThrow(request.response.error);
    request.send.mockImplementationOnce(() => request.onerror());
    await expect(uploadPostAttachment(file)).rejects.toThrow('Could not upload');
});
