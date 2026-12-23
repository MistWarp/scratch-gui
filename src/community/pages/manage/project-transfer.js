/* eslint-disable max-len */
import {isOrgOwned} from '../../components/OrgLabel.jsx';
import {formatCommunityMessage} from '../../locale.js';

export const projectTransferConfirmation = (project, nextOwner, kind = 'person') => {
    const values = {project: project.title, owner: nextOwner};
    if (kind === 'org') {
        return {
            title: formatCommunityMessage('Move project to an organisation?'),
            body: formatCommunityMessage('Move "{project}" to @{owner}? Members who can publish for the organisation will manage it.', values),
            action: formatCommunityMessage('Move to @{owner}', values)
        };
    }
    if (kind === 'self') {
        return {
            title: formatCommunityMessage('Move project to your account?'),
            body: formatCommunityMessage('Move "{project}" to your account? The organisation will no longer own it.', values),
            action: formatCommunityMessage('Move to your account')
        };
    }
    return {
        title: formatCommunityMessage('Transfer project?'),
        body: isOrgOwned(project) ?
            formatCommunityMessage('Transfer "{project}" to @{owner}? The organisation will no longer own it.', values) :
            formatCommunityMessage('Transfer "{project}" to @{owner}? You will lose owner access.', values),
        action: formatCommunityMessage('Transfer to @{owner}', values)
    };
};

export const transferKind = ({project, nextOwner, viewerName, orgs}) => {
    const lower = String(nextOwner || '').toLowerCase();
    if (orgs.some(org => org.username.toLowerCase() === lower)) return 'org';
    if (isOrgOwned(project) && lower && lower === String(viewerName || '').toLowerCase()) return 'self';
    return 'person';
};
