/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {Check, Copy, Eye, Link2, SlidersHorizontal, Sparkles} from 'lucide-react';

import api, {projectUrl} from '../../api';
import copyText from '../../copy-text.js';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import useLatest from '../../use-latest.js';
import {aiLabelLocked} from '../../../modules/ai-disclosure';
import AiDisclosureFields from '../../components/AiDisclosureFields.jsx';
import Button from '../../components/ui/Button.jsx';
import ChoiceList from '../../components/ui/ChoiceList.jsx';
import {SwitchRow} from '../../components/ui/Switch.jsx';
import Group from './Group.jsx';
import styles from './Manage.module.css';

const PreviewLink = ({project}) => {
    const {text: communityText} = useCommunityText();
    const begin = useLatest();
    const [link, setLink] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);

    const create = async () => {
        const fresh = begin();
        setBusy(true);
        setError('');
        setCopied(false);
        try {
            const result = await api.createPreview(project.id, 24);
            fresh(setLink)(`${location.origin}${projectUrl(project)}?k=${encodeURIComponent(result.key)}`);
        } catch (e) {
            fresh(setError)(e.message || communityText('Could not create a preview link.'));
        } finally {
            fresh(setBusy)(false);
        }
    };

    const copy = () => copyText(link)
        .then(() => {
            setError('');
            setCopied(true);
        })
        .catch(() => setError(communityText('Could not copy the link. Select it and copy it yourself.')));

    return (
        <React.Fragment>
            {link ? (
                <div className={styles.inputRow}>
                    <input
                        className={styles.input}
                        value={link}
                        readOnly
                        aria-label={communityText('Private preview link')}
                        onFocus={event => event.target.select()}
                    />
                    <Button onClick={copy}>
                        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                        {copied ? communityText('Copied') : communityText('Copy link')}
                    </Button>
                </div>
            ) : (
                <Button
                    className={styles.start}
                    busy={busy}
                    busyLabel={communityText('Creating…')}
                    onClick={create}
                >
                    <Link2 size={16} aria-hidden="true" />{communityText('Create preview link')}
                </Button>
            )}
            {error ? <p className={styles.errorHint} role="alert">{error}</p> : null}
        </React.Fragment>
    );
};

PreviewLink.propTypes = {
    project: PropTypes.object.isRequired
};

const SharingTab = ({disabled, form, onChange, project}) => {
    const {text: communityText} = useCommunityText();
    const classroom = Boolean(project.contributionOnly);
    const hidden = Boolean(project.moderationHidden);
    const aiQuestion = communityText('Did you use AI to make this project?');
    let visibilityHint = null;
    if (classroom) visibilityHint = communityText('Classroom projects stay private.');
    else if (hidden) visibilityHint = communityText('A moderator hid this project, so its visibility cannot be changed.');
    return (
        <React.Fragment>
            <Group icon={Eye} title={communityText('Visibility')} lead={visibilityHint || communityText('Choose who can open the project.')}>
                <ChoiceList
                    name="project-visibility"
                    label={communityText('Project visibility')}
                    disabled={disabled || classroom || hidden}
                    value={form.visibility}
                    onChange={value => onChange('visibility', value)}
                    options={[
                        {value: 'public', title: communityText('Shared'), detail: communityText('Anyone can find and play it.')},
                        {value: 'unlisted', title: communityText('Unlisted'), detail: communityText('Only people with the link can play it.')},
                        {value: 'private', title: communityText('Unshared'), detail: communityText('Only you and your team can open it.')}
                    ]}
                />
            </Group>
            <Group icon={SlidersHorizontal} title={communityText('Permissions')} lead={communityText('Choose what people can do with the project.')}>
                <div className={styles.switches}>
                    <SwitchRow
                        checked={form.remixable}
                        disabled={disabled}
                        label={communityText('Allow remixes')}
                        description={communityText('People can make their own version.')}
                        onChange={value => onChange('remixable', value)}
                    />
                    <SwitchRow
                        checked={form.seeInside}
                        disabled={disabled}
                        label={communityText('Allow people to see inside')}
                        description={communityText('Gives access to project files and version history.')}
                        onChange={value => onChange('seeInside', value)}
                    />
                    <SwitchRow
                        checked={!form.commentsOff}
                        disabled={disabled}
                        label={communityText('Allow comments')}
                        description={communityText('People can comment on the project page.')}
                        onChange={value => onChange('commentsOff', !value)}
                    />
                    <SwitchRow
                        checked={!form.issuesOff}
                        disabled={disabled}
                        label={communityText('Track issues')}
                        description={communityText('New comments can be tracked as issues. Existing issues stay readable when this is off.')}
                        onChange={value => onChange('issuesOff', !value)}
                    />
                </div>
            </Group>
            {classroom ? null : (
                <Group
                    icon={Sparkles}
                    title={project.labelsAiAsModerator ? communityText('AI label') : communityText('AI use')}
                    lead={aiLabelLocked(project) ?
                        communityText('A moderator labelled this project. Contact support if the label is wrong.') : aiQuestion}
                >
                    {aiLabelLocked(project) ? null : (
                        <AiDisclosureFields
                            disabled={disabled}
                            label={aiQuestion}
                            level={form.ai.level}
                            moderating={Boolean(project.labelsAiAsModerator)}
                            uses={form.ai.uses}
                            onChange={value => onChange('ai', value)}
                        />
                    )}
                </Group>
            )}
            {classroom ? null : (
                <Group icon={Link2} title={communityText('Private preview')} lead={communityText('Create a private play link that expires after 24 hours.')}>
                    <PreviewLink key={project.id} project={project} />
                </Group>
            )}
        </React.Fragment>
    );
};

SharingTab.propTypes = {
    disabled: PropTypes.bool,
    form: PropTypes.object.isRequired,
    onChange: PropTypes.func.isRequired,
    project: PropTypes.object.isRequired
};

export default SharingTab;
