import {useEffect, useRef} from 'react';
import {createDeviceHost} from '../../../modules/device-access';
import {blockProjectPrompts, isProjectPromptBlocked} from '../../../lib/project-prompt-blocking.js';

const useDeviceBridge = ({projectId, projectName, prompts, stageFrame}) => {
    const name = useRef(projectName);
    name.current = projectName;
    useEffect(() => createDeviceHost({
        ask: kind => new Promise(resolve => {
            if (isProjectPromptBlocked({id: projectId})) {
                resolve(false);
                return;
            }
            prompts.open({
                type: 'device',
                needsReading: true,
                key: `device:${kind}`,
                data: {kind, name: name.current},
                onAllow: () => resolve(true),
                onDeny: () => resolve(false),
                onBlock: () => {
                    blockProjectPrompts({id: projectId});
                    resolve(false);
                }
            });
        }),
        frame: () => stageFrame.current && stageFrame.current.contentWindow
    }).dispose, [projectId, prompts, stageFrame]);
};

export default useDeviceBridge;
