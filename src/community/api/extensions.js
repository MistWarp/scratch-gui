import {request} from '../../lib/community/api.js';

const path = id => `/extensions/${encodeURIComponent(id)}`;

export default {
    extensions: options => request(`/extensions?${new URLSearchParams(options)}`),
    extension: id => request(path(id)),
    myExtensions: () => request('/me/extensions'),
    submitExtension: extension => request('/extensions', {method: 'POST', body: extension}),
    submitExtensionVersion: (id, version) => request(`${path(id)}/versions`, {method: 'POST', body: version}),
    updateExtension: (id, details) => request(path(id), {method: 'PUT', body: details}),
    deleteExtension: id => request(path(id), {method: 'DELETE'}),
    removeExtensionVersion: (id, version) => request(
        `${path(id)}/versions/${encodeURIComponent(version)}`, {method: 'DELETE'}
    ),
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
