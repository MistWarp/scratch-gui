import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {Play} from 'lucide-react';
import {useCommunityIntl as useCommunityText} from '../../i18n.jsx';
import ProjectThumbnail from '../../components/ProjectThumbnail.jsx';
import FramedPlayer from './FramedPlayer.jsx';
import styles from '../ProjectCode.module.css';

const ProjectPreview = ({project}) => {
    const {text: communityText} = useCommunityText();
    const [playing, setPlaying] = useState(false);
    if (project.hasContent === false || !project.projectJsonUrl) return null;
    return (
        <section className={styles.preview}>
            <h2>{communityText('Preview')}</h2>
            {playing ? (
                <FramedPlayer project={project} keepsData />
            ) : (
                <div
                    className={styles.previewFrame}
                    style={{paddingBottom: 'calc(75% + 100px)'}}
                >
                    <button
                        type="button"
                        className={styles.previewStart}
                        aria-label={communityText('Play {value1}', {value1: project.title})}
                        onClick={() => setPlaying(true)}
                    >
                        <ProjectThumbnail
                            project={project}
                            className={styles.previewThumb}
                            fallbackClassName={styles.previewThumb}
                        />
                        <span className={styles.previewPlay}><Play size={20} /></span>
                    </button>
                </div>
            )}
        </section>
    );
};

ProjectPreview.propTypes = {
    project: PropTypes.shape({
        assetsBase: PropTypes.string,
        assetsMirrorBase: PropTypes.string,
        hasContent: PropTypes.bool,
        id: PropTypes.string,
        projectJsonUrl: PropTypes.string,
        thumbUrl: PropTypes.string,
        title: PropTypes.string
    }).isRequired
};

export default ProjectPreview;
