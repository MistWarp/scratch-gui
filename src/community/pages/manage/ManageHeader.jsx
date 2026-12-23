import PropTypes from 'prop-types';
import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft, Eye, Globe, Link as LinkIcon, Lock, Pencil} from 'lucide-react';

import {editorUrl, projectUrl} from '../../api';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import ProjectThumbnail from '../../components/ProjectThumbnail.jsx';
import Button from '../../components/ui/Button.jsx';
import {timeAgoText} from '../../format.js';
import styles from './Manage.module.css';

const ManageHeader = ({project}) => {
    const {text: communityText} = useCommunityText();
    const visibility = project.visibility || (project.shared ? 'public' : 'private');
    const [VisibilityIcon, visibilityText] = {
        public: [Globe, communityText('Shared')],
        unlisted: [LinkIcon, communityText('Unlisted')]
    }[visibility] || [Lock, communityText('Unshared')];
    const edited = timeAgoText(project.edited || project.created);
    return (
        <header className={styles.header}>
            <Link to="/mystuff?section=projects" className={styles.back}>
                <ArrowLeft size={15} aria-hidden="true" />{communityText('My stuff')}
            </Link>
            <div className={styles.identity}>
                <Link
                    to={projectUrl(project)}
                    className={styles.thumb}
                    tabIndex={-1}
                    aria-hidden="true"
                >
                    <ProjectThumbnail project={project} fallbackClassName={styles.thumbFallback} />
                </Link>
                <div className={styles.titleBlock}>
                    <h1>{project.title}</h1>
                    <p className={styles.meta}>
                        <span><VisibilityIcon size={14} aria-hidden="true" />{visibilityText}</span>
                        {edited ? <span>{communityText('Edited {value1}', {value1: edited})}</span> : null}
                    </p>
                </div>
                <div className={styles.headerActions}>
                    <Button as={Link} to={projectUrl(project)}>
                        <Eye size={16} aria-hidden="true" />{communityText('View project')}
                    </Button>
                    <Button as="a" href={editorUrl({platformProject: project.id})}>
                        <Pencil size={16} aria-hidden="true" />{communityText('Open in editor')}
                    </Button>
                </div>
            </div>
        </header>
    );
};

ManageHeader.propTypes = {
    project: PropTypes.object.isRequired
};

export default ManageHeader;
