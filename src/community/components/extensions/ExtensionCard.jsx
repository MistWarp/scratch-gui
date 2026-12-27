import PropTypes from 'prop-types';
import React from 'react';
import {Boxes, Heart} from 'lucide-react';
import {useCommunityIntl} from '../../i18n.jsx';
import ExtensionCover from '../../../components/extension-cover/extension-cover.jsx';
import {cardThumbnail} from '../../sized-thumbnail.js';
import {CardStats, MediaCard, OwnerLink} from '../GameCard.jsx';
import styles from './ExtensionCard.module.css';

const ExtensionImage = ({extension}) => (extension.image ? (
    <img
        alt=""
        loading="lazy"
        src={cardThumbnail(extension.image)}
    />
) : <ExtensionCover name={extension.name} />);

ExtensionImage.propTypes = {
    extension: PropTypes.shape({image: PropTypes.string, name: PropTypes.string}).isRequired
};

const ExtensionCard = ({extension}) => {
    const {text: communityText} = useCommunityIntl();
    return (
        <MediaCard
            className={styles.card}
            to={`/extensions/${encodeURIComponent(extension.id)}`}
            title={extension.name}
            detail={extension.description}
            media={<ExtensionImage extension={extension} />}
            meta={(
                <>
                    <OwnerLink username={extension.author} />
                    <CardStats
                        items={[{
                            icon: Heart,
                            label: communityText(
                                '{count, plural, one {# vote} other {# votes}}', {count: extension.votes}
                            ),
                            value: extension.votes
                        }, {
                            icon: Boxes,
                            label: communityText(
                                '{count, plural, one {Used by # project} other {Used by # projects}}',
                                {count: extension.projects}
                            ),
                            value: extension.projects
                        }]}
                    />
                </>
            )}
        />
    );
};

ExtensionCard.propTypes = {
    extension: PropTypes.shape({
        author: PropTypes.string,
        description: PropTypes.string,
        id: PropTypes.string,
        image: PropTypes.string,
        name: PropTypes.string,
        projects: PropTypes.number,
        votes: PropTypes.number
    }).isRequired
};

export {ExtensionImage};
export default ExtensionCard;
