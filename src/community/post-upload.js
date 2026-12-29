import {accountKey, ensureScopes, getAccessToken} from '../lib/rotur/client.js';
import {responseMessage} from './api-errors.js';
import {formatCommunityMessage} from './locale.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'video/mp4', 'video/webm'];

const checkOwner = owner => {
    if (owner !== accountKey()) {
        throw new Error(formatCommunityMessage('Your Rotur account changed. Reload the profile and try again.'));
    }
};

const uploadPostAttachment = async (file, onProgress = () => {}) => {
    if (!ATTACHMENT_TYPES.includes(file.type)) throw new Error('Choose a PNG, JPEG, GIF, MP4, or WEBM file.');
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('Attachments must be 10 MB or smaller.');
    const owner = accountKey();
    if (!owner) throw new Error(formatCommunityMessage('Sign in to continue'));
    if (!(await ensureScopes(['posts:create'], {prompt: true}))) {
        throw new Error(formatCommunityMessage('MistWarp needs your permission on Rotur to do this.'));
    }
    const token = await getAccessToken();
    if (!token) throw new Error(formatCommunityMessage('Sign in to continue'));
    checkOwner(owner);

    const data = new FormData();
    data.append('file', file);
    const attachment = await new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('POST', 'https://api.rotur.dev/v2/attachments');
        request.setRequestHeader('Authorization', `Bearer ${token}`);
        request.responseType = 'json';
        request.upload.onprogress = event => {
            if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100));
        };
        const failed = () => reject(new Error(formatCommunityMessage('Could not upload this attachment.')));
        request.onerror = failed;
        request.onabort = failed;
        request.onload = () => {
            const response = request.response;
            if (request.status < 200 || request.status >= 300) {
                reject(new Error(responseMessage(request.status, response && response.error)));
                return;
            }
            const url = response && response.url;
            if (typeof url !== 'string' || !url.startsWith('https://avatars.rotur.dev/.attachments/')) {
                failed();
                return;
            }
            resolve(url);
        };
        request.send(data);
    });
    checkOwner(owner);
    return attachment;
};

export {ATTACHMENT_TYPES, MAX_UPLOAD_BYTES, uploadPostAttachment};
