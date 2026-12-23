/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Building2, Trash2, UserCog} from 'lucide-react';

import api, {projectUrl} from '../../api';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {moveProjectToTrash} from '../../project-trash.js';
import usePublishableOrgs from '../../use-publishable-orgs.js';
import {isOrgOwned, ownershipMovable} from '../../components/OrgLabel.jsx';
import OrgMoveRow from '../../components/OrgMoveRow.jsx';
import TrashProjectModal from '../../components/TrashProjectModal.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import Group from './Group.jsx';
import {projectTransferConfirmation, transferKind} from './project-transfer.js';
import styles from './Manage.module.css';

const OwnershipTab = ({onReload, project, viewerName}) => {
    const {text: communityText} = useCommunityText();
    const navigate = useNavigate();
    const {orgs, loaded, failed, retry} = usePublishableOrgs(viewerName);
    const [newOwner, setNewOwner] = useState('');
    const [transfer, setTransfer] = useState(null);
    const [trashing, setTrashing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const locks = useRef(new Set());
    const orgOwned = isOrgOwned(project);
    const movable = ownershipMovable(project);
    const details = transfer ? projectTransferConfirmation(project, transfer.owner, transfer.kind) : null;

    const askTransfer = owner => {
        if (!owner || busy) return;
        setError('');
        setTransfer({owner, kind: transferKind({project, nextOwner: owner, viewerName, orgs})});
    };

    const run = async (action, destination, failure) => {
        if (locks.current.has('run')) return;
        locks.current.add('run');
        setBusy(true);
        setError('');
        try {
            await action();
            navigate(destination);
        } catch (e) {
            setError(e.message || failure);
            setBusy(false);
            onReload();
        } finally {
            locks.current.delete('run');
        }
    };

    const handOver = () => run(
        () => api.updateProject(project.id, {owner: transfer.owner}),
        projectUrl(project),
        communityText('Could not transfer this project.')
    );
    const trash = () => run(
        () => moveProjectToTrash(project),
        '/mystuff?section=trash',
        communityText('Could not move this project to Trash.')
    );

    return (
        <React.Fragment>
            {details ? (
                <ConfirmModal
                    destructive={transfer.kind === 'person'}
                    icon={transfer.kind === 'person' ? UserCog : Building2}
                    title={details.title}
                    confirmLabel={details.action}
                    busy={busy}
                    busyLabel={transfer.kind === 'person' ? communityText('Transferring…') : communityText('Moving…')}
                    error={error}
                    onConfirm={handOver}
                    onCancel={() => setTransfer(null)}
                >
                    {details.body}
                </ConfirmModal>
            ) : null}
            {trashing ? (
                <TrashProjectModal
                    busy={busy}
                    error={error}
                    project={project}
                    onConfirm={trash}
                    onCancel={() => setTrashing(false)}
                />
            ) : null}
            {movable ? (
                <Group
                    icon={Building2}
                    title={orgOwned ? communityText('Move this project') : communityText('Move to an organisation')}
                    lead={orgOwned ?
                        communityText('Move it to another organisation you publish for, or back to your account.') :
                        communityText('Members of the organisation who can publish for it will manage this project with you.')}
                >
                    <OrgMoveRow
                        className={styles.inputRow}
                        orgs={orgs}
                        owner={project.owner}
                        self={viewerName}
                        ownedByOrg={orgOwned}
                        loaded={loaded}
                        failed={failed}
                        disabled={busy}
                        onMove={askTransfer}
                        onRetry={retry}
                    />
                </Group>
            ) : (
                <Group
                    icon={Building2}
                    title={communityText('Move this project')}
                    lead={communityText('Only an admin of @{org} can move this project out of the organisation.', {org: project.owner})}
                />
            )}
            {movable ? (
                <Group
                    icon={UserCog}
                    title={communityText('Transfer project')}
                    lead={orgOwned ?
                        communityText('The new owner gets the project. The organisation will no longer own it.') :
                        communityText('The new owner gets the project. You will lose owner access.')}
                >
                    <div className={styles.inputRow}>
                        <input
                            className={styles.input}
                            disabled={busy}
                            value={newOwner}
                            placeholder={communityText('Rotur username')}
                            aria-label={communityText('New owner username')}
                            onChange={event => setNewOwner(event.target.value)}
                        />
                        <Button
                            variant="danger"
                            disabled={!newOwner.trim() || busy}
                            onClick={() => askTransfer(newOwner.trim().replace(/^@/, ''))}
                        >
                            <UserCog size={16} aria-hidden="true" />{communityText('Transfer')}
                        </Button>
                    </div>
                </Group>
            ) : null}
            <Group
                icon={Trash2}
                title={communityText('Move to Trash')}
                lead={communityText('Takes the project off MistWarp. You can restore it from Trash in My stuff for a while.')}
            >
                <Button
                    variant="danger"
                    className={styles.start}
                    disabled={busy}
                    onClick={() => {
                        setError('');
                        setTrashing(true);
                    }}
                >
                    <Trash2 size={16} aria-hidden="true" />{communityText('Move to Trash')}
                </Button>
            </Group>
        </React.Fragment>
    );
};

OwnershipTab.propTypes = {
    onReload: PropTypes.func.isRequired,
    project: PropTypes.object.isRequired,
    viewerName: PropTypes.string.isRequired
};

export default OwnershipTab;
