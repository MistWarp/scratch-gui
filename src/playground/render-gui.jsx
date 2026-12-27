import React from 'react';
import GUI from '../containers/gui.jsx';
import {isStudentSession} from '../lib/rotur/student-flag.js';
import {TURBOWARP_CLOUD_HOST} from '../modules/cloud-server';

const searchParams = new URLSearchParams(location.search);
const chosenCloudHost = searchParams.get('cloud_host');

const RenderGUI = props => {
    const student = isStudentSession();
    return (
        <GUI
            cloudHost={student ? null : chosenCloudHost || TURBOWARP_CLOUD_HOST}
            projectPicksCloudHost={!chosenCloudHost}
            canUseCloud={!student}
            hasCloudPermission={!student}
            canSave={false}
            basePath={process.env.ROOT}
            canEditTitle
            enableCommunity
            {...props}
        />
    );
};

export default RenderGUI;
