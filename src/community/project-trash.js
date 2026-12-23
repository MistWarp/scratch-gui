import api from './api';

export const moveProjectToTrash = async project => {
    if (project.shared || (project.visibility && project.visibility !== 'private')) {
        await api.setVisibility(project.id, 'private');
    }
    return api.deleteProject(project.id);
};
