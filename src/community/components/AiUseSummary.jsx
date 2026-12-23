import React, {useEffect, useRef, useState} from 'react';
import PropTypes from 'prop-types';
import {Pencil} from 'lucide-react';
import {aiLabelLocked, aiLevelOf, aiUsesOf} from '../../modules/ai-disclosure';
import api from '../api';
import {useCommunityIntl} from '../i18n.jsx';
import {useAiUseLabels} from './AiDisclosureFields.jsx';
import AiDisclosureModal from './AiDisclosureModal.jsx';
import Button from './ui/Button.jsx';
import styles from './AiUseSummary.module.css';

const AiUseSummary = ({onSaved, project}) => {
    const {text} = useCommunityIntl();
    const labels = useAiUseLabels();
    const [editing, setEditing] = useState(false);
    const currentProjectId = useRef(project.id);
    currentProjectId.current = project.id;
    useEffect(() => setEditing(false), [project.id]);
    const moderating = Boolean(project.labelsAiAsModerator);
    const moderated = project.aiDisclosure?.setBy === 'moderator';
    const uses = aiUsesOf(project).map(use => labels[use]);
    const summary = {
        none: moderated ? text('A moderator found no AI.') : text('The creator says they didn\'t use AI.'),
        assisted: text('AI helped with parts of this project.'),
        generated: text('Most of this project was made with AI.')
    }[aiLevelOf(project)] || text('The creator hasn\'t said whether they used AI.');
    return (
        <div className={styles.summary}>
            <p>{summary}</p>
            {uses.length ? <p>{text('Used for: {value1}', {value1: uses.join(', ')})}</p> : null}
            {moderated && aiLevelOf(project) !== 'none' ? <p>{text('A moderator set this label.')}</p> : null}
            {['assisted', 'generated'].includes(project.remixFrom?.aiLevel) ? (
                <p>{text('The original project is labelled as using AI.')}</p>
            ) : null}
            {project.isOwner && onSaved && !aiLabelLocked(project) && !project.contributionOnly ? (
                <Button className={styles.edit} onClick={() => setEditing(true)}>
                    <Pencil size={14} />{moderating ? text('Change AI label') : text('Change answer')}
                </Button>
            ) : null}
            {editing ? (
                <AiDisclosureModal
                    kind={moderating ? 'moderate' : 'edit'}
                    project={project}
                    onClose={() => setEditing(false)}
                    onSubmit={async aiDisclosure => {
                        const data = await api.updateProject(project.id, {aiDisclosure});
                        if (currentProjectId.current !== project.id) return;
                        setEditing(false);
                        onSaved(data.project);
                    }}
                />
            ) : null}
        </div>
    );
};

AiUseSummary.propTypes = {
    onSaved: PropTypes.func,
    project: PropTypes.shape({
        aiDisclosure: PropTypes.shape({setBy: PropTypes.string}),
        contributionOnly: PropTypes.bool,
        id: PropTypes.string,
        isOwner: PropTypes.bool,
        labelsAiAsModerator: PropTypes.bool,
        remixFrom: PropTypes.shape({aiLevel: PropTypes.string})
    }).isRequired
};

export default AiUseSummary;
