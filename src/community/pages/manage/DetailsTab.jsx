/* eslint-disable max-len */
import PropTypes from 'prop-types';
import React, {useRef} from 'react';
import {Link} from 'react-router-dom';
import {Gamepad2, HeartHandshake, Image, ImageUp, Palette, ScrollText, Tags, Type} from 'lucide-react';

import {projectUrl} from '../../api';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import {MAX_TAGS, parseTags} from '../../../modules/project-tags';
import {ControlEditor, CreditEditor} from '../../components/ProjectDetailFields.jsx';
import ProjectThumbnail from '../../components/ProjectThumbnail.jsx';
import TagSuggestions from '../../components/TagSuggestions.jsx';
import Button from '../../components/ui/Button.jsx';
import {SwitchRow} from '../../components/ui/Switch.jsx';
import Group from './Group.jsx';
import styles from './Manage.module.css';

const FEEDBACK_TAG = 'feedback';

const DetailsTab = ({disabled, form, onChange, onThumbnail, perks, project, thumbnailBusy, thumbnailError}) => {
    const {text: communityText} = useCommunityText();
    const fileInput = useRef(null);
    const tags = parseTags(form.tagsText);
    const wantsFeedback = tags.includes(FEEDBACK_TAG);
    const canUseVanity = Boolean(perks?.mistwarp?.vanityProjectUrls);
    const canBrand = Boolean(perks?.mistwarp?.customProjectBranding);
    let vanityHint = communityText('Vanity project URLs are included with Rotur Pro.');
    if (project.vanityLapsed) vanityHint = communityText('This vanity URL is paused because your plan no longer includes one. It stays yours for 30 days. Clear it to give it up now.');
    else if (canUseVanity) vanityHint = communityText('Your {value1} membership includes a vanity URL.', {value1: perks.tier});
    const setFeedback = on => {
        const others = tags.filter(tag => tag !== FEEDBACK_TAG);
        onChange('tagsText', [...others, ...(on ? [FEEDBACK_TAG] : [])].join(' '));
    };
    return (
        <React.Fragment>
            <Group icon={Type} title={communityText('Name and address')}>
                <label className={styles.field}>
                    <span>{communityText('Title')}</span>
                    <input
                        disabled={disabled}
                        value={form.title}
                        maxLength={100}
                        onChange={event => onChange('title', event.target.value)}
                    />
                </label>
                <label className={styles.field}>
                    <span>{communityText('Vanity URL')}</span>
                    <span className={styles.affixed}>
                        <span aria-hidden="true">/p/</span>
                        <input
                            disabled={disabled || (!canUseVanity && !project.vanityLapsed)}
                            maxLength={40}
                            value={form.vanitySlug}
                            placeholder={communityText('my-project')}
                            onChange={event => onChange('vanitySlug', event.target.value)}
                        />
                    </span>
                    <small>
                        {vanityHint}
                        {project.vanitySlug ? <React.Fragment>{' '}<Link to={projectUrl(project)}>{communityText('Open {value1}', {value1: `/p/${project.vanitySlug}`})}</Link></React.Fragment> : null}
                    </small>
                </label>
            </Group>
            <Group icon={Image} title={communityText('Thumbnail')} lead={communityText('The picture people see before they open your project.')}>
                <div className={styles.thumbnailRow}>
                    <span className={styles.thumbnailPreview}>
                        <ProjectThumbnail project={project} fallbackClassName={styles.thumbFallback} />
                    </span>
                    <div className={styles.thumbnailActions}>
                        <input
                            ref={fileInput}
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={event => {
                                const [file] = event.target.files || [];
                                event.target.value = '';
                                if (file) onThumbnail(file);
                            }}
                        />
                        <Button
                            busy={thumbnailBusy}
                            busyLabel={communityText('Uploading…')}
                            onClick={() => fileInput.current.click()}
                        >
                            <ImageUp size={16} aria-hidden="true" />{communityText('Upload thumbnail')}
                        </Button>
                        <p className={thumbnailError ? styles.errorHint : styles.hint} role={thumbnailError ? 'alert' : null}>
                            {thumbnailError || communityText('A new thumbnail is used straight away.')}
                        </p>
                    </div>
                </div>
            </Group>
            <Group icon={ScrollText} title={communityText('Description')} lead={communityText('Shown beside the project under About.')}>
                <label className={styles.field}>
                    <span>{communityText('Instructions')}</span>
                    <textarea
                        disabled={disabled}
                        value={form.instructions}
                        maxLength={5000}
                        placeholder={communityText('How do you play or use this project?')}
                        onChange={event => onChange('instructions', event.target.value)}
                    />
                </label>
                <label className={styles.field}>
                    <span>{communityText('Creator notes')}</span>
                    <textarea
                        disabled={disabled}
                        value={form.notes}
                        maxLength={5000}
                        placeholder={communityText('Development notes, known issues, or anything else worth sharing')}
                        onChange={event => onChange('notes', event.target.value)}
                    />
                </label>
                <div className={styles.switches}>
                    <SwitchRow
                        checked={wantsFeedback}
                        disabled={disabled || (!wantsFeedback && tags.length >= MAX_TAGS)}
                        label={communityText('Looking for feedback')}
                        description={!wantsFeedback && tags.length >= MAX_TAGS ?
                            communityText('Remove a tag to make room for the feedback tag.') :
                            communityText('Lists the project under Looking for feedback. Ask a specific question in Creator notes.')}
                        onChange={setFeedback}
                    />
                </div>
            </Group>
            <Group icon={Tags} title={communityText('Tags')} lead={communityText('Up to 10 tags.')}>
                <input
                    className={styles.input}
                    disabled={disabled}
                    value={form.tagsText}
                    aria-label={communityText('Tags')}
                    placeholder={communityText('platformer game pixel-art')}
                    onChange={event => onChange('tagsText', event.target.value)}
                />
                <TagSuggestions
                    tags={tags}
                    disabled={disabled}
                    onChange={next => onChange('tagsText', next.join(' '))}
                />
            </Group>
            <Group icon={Gamepad2} title={communityText('Controls')} lead={communityText('Tell people what they can play with.')}>
                <ControlEditor
                    compatibility={form.compatibility}
                    disabled={disabled}
                    onChange={next => onChange('compatibility', next)}
                />
            </Group>
            <Group icon={HeartHandshake} title={communityText('Credits')} lead={communityText('Thank the people whose work is in this project.')}>
                <CreditEditor credits={form.credits} disabled={disabled} onChange={next => onChange('credits', next)} />
            </Group>
            <Group
                icon={Palette}
                title={communityText('Branding')}
                lead={canBrand ?
                    communityText('Included with your Rotur {value1} membership.', {value1: perks.tier}) :
                    communityText('Custom branding is included with Rotur Plus and Pro.')}
            >
                <div className={styles.brandingRow}>
                    <label className={styles.field}>
                        <span>{communityText('Brand colour')}</span>
                        <input
                            type="color"
                            disabled={disabled || !canBrand}
                            value={form.brandingAccent}
                            onChange={event => onChange('brandingAccent', event.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span>{communityText('Tagline')}</span>
                        <input
                            disabled={disabled || !canBrand}
                            maxLength={120}
                            value={form.brandingTagline}
                            placeholder={communityText('A short line above your project')}
                            onChange={event => onChange('brandingTagline', event.target.value)}
                        />
                    </label>
                </div>
            </Group>
        </React.Fragment>
    );
};

DetailsTab.propTypes = {
    disabled: PropTypes.bool,
    form: PropTypes.object.isRequired,
    onChange: PropTypes.func.isRequired,
    onThumbnail: PropTypes.func.isRequired,
    perks: PropTypes.object,
    project: PropTypes.object.isRequired,
    thumbnailBusy: PropTypes.bool,
    thumbnailError: PropTypes.string
};

export default DetailsTab;
