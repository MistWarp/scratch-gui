import {useEffect, useRef} from 'react';
import {createDeviceHost, leaveFullScreen} from '../../../modules/device-access';
import {blockProjectPrompts, isProjectPromptBlocked} from '../../../lib/project-prompt-blocking.js';

const useDeviceBridge = ({projectId, projectName, prompts, stageFrame}) => {
    const name = useRef(projectName);
    name.current = projectName;
    useEffect(() => createDeviceHost({
        ask: async kind => {
            if (isProjectPromptBlocked({id: projectId})) return false;
            await leaveFullScreen();
            return new Promise(resolve => {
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
            });
        },
        frame: () => stageFrame.current
    }).dispose, [projectId, prompts, stageFrame]);
};

export default useDeviceBridge;
