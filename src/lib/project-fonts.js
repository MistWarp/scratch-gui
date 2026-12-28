import * as fonts from 'scratch-render-fonts';

const STARTING_PICTURES = new Set(['cd21514d0531fdffb22204e0ec5ed84a', '9d439ffa19a721c736dc91790d0eb350']);

export const canShowText = () => !fonts.fontsReady || fonts.fontsReady();
const canDrawText = () => !fonts.fontsCanDraw || fonts.fontsCanDraw();

const isVector = costume => (costume.dataFormat || costume.md5ext || '').endsWith('svg');

const mayHaveText = project => (project.targets || [project]).some(target => (target.costumes || []).some(costume => (
    !STARTING_PICTURES.has(costume.assetId) && isVector(costume)
)));

const mayDrawText = project => project.projectVersion === 2 || (project.extensions || []).length > 0;

export const prepareProjectFonts = () => fonts.loadFonts().catch(() => null);

const redrawText = vm => {
    for (const target of vm.runtime.targets) {
        if (!target.isOriginal) continue;
        for (const {asset, dataFormat, rotationCenterX, rotationCenterY, skinId} of target.getCostumes()) {
            if (dataFormat !== 'svg' || !asset || !vm.renderer) continue;
            try {
                const svg = asset.decodeText();
                if (!svg.includes('font-family')) continue;
                vm.renderer.updateSVGSkin(skinId, svg, [rotationCenterX, rotationCenterY]);
            } catch (error) {
                console.warn('A picture could not be drawn again with the built-in fonts.', error);
            }
        }
    }
};

export const waitForProjectFonts = vm => {
    if (fonts.whenReady) fonts.whenReady(() => redrawText(vm));

    const waitFor = read => read().catch(() => {
        console.warn('The built-in fonts could not be loaded, so text uses system fonts.');
    });

    const fontsFor = project => {
        if (mayDrawText(project) && !canDrawText()) return waitFor(fonts.loadFonts);
        if (mayHaveText(project) && !canShowText()) return waitFor(fonts.readFonts);
        return null;
    };

    const holdWhile = (name, activeIndex) => {
        const run = vm[name];
        vm[name] = function (project, ...rest) {
            const waiting = fontsFor(project);
            if (!waiting) return run.call(this, project, ...rest);
            return waiting.then(() => {
                const isActive = rest[activeIndex];
                if (isActive && !isActive()) throw new Error('Project load cancelled');
                return run.call(this, project, ...rest);
            });
        };
    };
    holdWhile('deserializeProject', 1);
    holdWhile('_addSprite2', 1);
    holdWhile('_addSprite3', 2);

    const {addBackdrop, addCostume} = vm;
    const holdPicture = (md5ext, add) => {
        if (canShowText() || !md5ext.endsWith('svg')) return add();
        const generation = vm._projectLoadGeneration;
        return waitFor(fonts.readFonts).then(() => {
            if (vm._projectLoadGeneration !== generation) throw new Error('Project load cancelled');
            return add();
        });
    };
    vm.addCostume = function (md5ext, costume, targetId, version) {
        const id = targetId || (vm.editingTarget && vm.editingTarget.id);
        return holdPicture(md5ext, () => addCostume.call(this, md5ext, costume, id, version));
    };
    vm.addBackdrop = function (md5ext, costume) {
        return holdPicture(md5ext, () => addBackdrop.call(this, md5ext, costume));
    };
};
