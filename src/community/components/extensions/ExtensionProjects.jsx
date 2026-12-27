import PropTypes from 'prop-types';
import React, {useEffect, useState} from 'react';
import api from '../../api';
import {useCommunityIntl} from '../../i18n.jsx';
import ProjectCard from '../ProjectCard.jsx';
import CardGrid from '../ui/CardGrid.jsx';
import SectionHeading from '../ui/SectionHeading.jsx';

const SHOWN = 8;

const ExtensionProjects = ({id}) => {
    const {text: communityText} = useCommunityIntl();
    const [projects, setProjects] = useState([]);
    useEffect(() => {
        let active = true;
        setProjects([]);
        api.extensionProjects(id, SHOWN)
            .then(answer => active && setProjects(answer.projects))
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [id]);
    if (!projects.length) return null;
    return (
        <section>
            <SectionHeading title={communityText('Projects that use it')} />
            <CardGrid>
                {projects.map(project => <ProjectCard key={project.id} project={project} />)}
            </CardGrid>
        </section>
    );
};

ExtensionProjects.propTypes = {
    id: PropTypes.string.isRequired
};

export default ExtensionProjects;
