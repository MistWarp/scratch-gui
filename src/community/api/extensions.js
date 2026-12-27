import {request} from '../../lib/community/api.js';

const path = id => `/extensions/${encodeURIComponent(id)}`;

export default {
    extensions: options => request(`/extensions?${new URLSearchParams(options)}`),
    extension: id => request(path(id)),
    myExtensions: () => request('/me/extensions'),
    submitExtension: extension => request('/extensions', {method: 'POST', body: extension}),
    submitExtensionVersion: (id, version) => request(`${path(id)}/versions`, {method: 'POST', body: version}),
    voteExtension: (id, vote) => request(`${path(id)}/vote`, {method: 'POST', body: {vote}}),
    setExtensionListed: (id, listed) => request(`${path(id)}/${listed ? 'show' : 'hide'}`, {method: 'POST'})
};
