import PropTypes from 'prop-types';
import React from 'react';
import {MAX_TAGS, SUGGESTED_TAGS, toggleTag} from '../../modules/project-tags';
import {useCommunityIntl} from '../i18n.jsx';
import styles from './TagSuggestions.module.css';

const TagSuggestions = ({tags, disabled, onChange}) => {
    const {text} = useCommunityIntl();
    const labels = {
        games: text('Games'),
        multiplayer: text('Multiplayer'),
        mobile: text('Plays on phones'),
        animation: text('Animation'),
        art: text('Art'),
        music: text('Music'),
        tools: text('Tools'),
        tutorial: text('Tutorials')
    };
    return (
        <div
            className={styles.tags}
            role="group"
            aria-label={text('Suggested tags')}
        >
            {SUGGESTED_TAGS.map(tag => {
                const chosen = tags.includes(tag);
                return (
                    <button
                        key={tag}
                        type="button"
                        className={styles.tag}
                        aria-pressed={chosen}
                        disabled={disabled || (!chosen && tags.length >= MAX_TAGS)}
                        onClick={() => onChange(toggleTag(tags, tag))}
                    >{labels[tag]}</button>
                );
            })}
        </div>
    );
};

TagSuggestions.propTypes = {
    tags: PropTypes.arrayOf(PropTypes.string).isRequired,
    disabled: PropTypes.bool,
    onChange: PropTypes.func.isRequired
};

export default TagSuggestions;
