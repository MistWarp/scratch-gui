import {request} from '../../lib/community/api.js';

const path = id => `/extensions/${encodeURIComponent(id)}`;

const submissionPath = (id, submission) =>
    `/me/extensions/${encodeURIComponent(id)}/submissions/${encodeURIComponent(submission)}`;

export default {
    submissionDraft: (id, submission) => request(submissionPath(id, submission), {cache: false}),
    updateVersionNotes: (id, submission, notes) =>
        request(`${submissionPath(id, submission)}/notes`, {method: 'PUT', body: {notes}}),
    extensions: options => request(`/extensions?${new URLSearchParams(options)}`),
    extension: id => request(path(id), {cache: false}),
    myExtensions: () => request('/me/extensions', {cache: false}),
    submitExtension: extension => request('/extensions', {method: 'POST', body: extension}),
    submitExtensionVersion: (id, version) => request(`${path(id)}/versions`, {method: 'POST', body: version}),
    updateExtension: (id, details) => request(path(id), {method: 'PUT', body: details}),
    deleteExtension: id => request(path(id), {method: 'DELETE'}),
    removeExtensionVersion: (id, version, submission, pending) => {
        const query = new URLSearchParams();
        if (submission) query.set('submission', submission);
        if (pending) query.set('pending', '1');
        const suffix = query.toString() ? `?${query}` : '';
        return request(`${path(id)}/versions/${encodeURIComponent(version)}${suffix}`, {method: 'DELETE'});
    },
    voteExtension: (id, vote) => request(`${path(id)}/vote`, {method: 'POST', body: {vote}}),
    extensionProjects: (id, limit) => request(`${path(id)}/projects?limit=${limit}`),
    setExtensionBanner: (id, blob) => {
        const form = new FormData();
        form.append('banner', blob, 'banner.png');
        return request(`${path(id)}/banner`, {method: 'POST', body: form});
    },
    removeExtensionBanner: id => request(`${path(id)}/banner`, {method: 'DELETE'}),
    setExtensionListed: (id, listed) => request(`${path(id)}/${listed ? 'show' : 'hide'}`, {method: 'POST'})
};
