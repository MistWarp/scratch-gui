import debuggerStyles from '../debugger.module.css';
import createChartCard from '../chart-card.js';
import performanceIcon from '../icons/performance.svg';

const createPerformanceTab = controller => {
    const vm = controller.vm;
    const engine = controller.engine;

    const content = document.createElement('div');
    content.className = debuggerStyles['sa-performance-tab-content'];

    const now = () => performance.now();
    const getMaxFps = () => (vm.runtime.frameLoop.framerate === 0 ? 60 : vm.runtime.frameLoop.framerate);

    const fps = createChartCard({title: 'Frames per second', max: getMaxFps(), unit: 'FPS'});
    const clones = createChartCard({title: 'Clones', max: 300, unit: 'clones'});
    content.append(fps.card, clones.card);

    const renderTimes = [];
    let lastFpsTime = now() + 3000;
    let isVisible = false;

    const removeAfterStep = controller.addAfterStepCallback(() => {
        if (engine.isPaused() || !isVisible) {
            return;
        }

        const time = now();
        while (renderTimes.length > 0 && renderTimes[0] <= time - 1000) renderTimes.shift();
        renderTimes.push(time);

        if (time - lastFpsTime > 1000) {
            lastFpsTime = time;

            const maxFps = getMaxFps();
            const currentFps = Math.min(renderTimes.length, maxFps);
            const cloneCount = vm.runtime._cloneCounter;
            fps.setValue(`${currentFps} / ${maxFps} FPS`);
            clones.setValue(`${cloneCount}`);
            fps.chart.max = maxFps;
            fps.chart.push(currentFps);
            clones.chart.push(cloneCount);
        }
    });

    let pauseTime = 0;
    const removePauseListener = engine.onPauseChanged(paused => {
        if (paused) {
            pauseTime = now();
        } else {
            const dt = now() - pauseTime;
            lastFpsTime += dt;
            for (let i = 0; i < renderTimes.length; i++) {
                renderTimes[i] += dt;
            }
        }
    });

    return {
        id: 'performance',
        label: 'Performance',
        icon: performanceIcon,
        content,
        buttons: [],
        show: () => {
            isVisible = true;
        },
        hide: () => {
            isVisible = false;
        },
        destroy: () => {
            removeAfterStep();
            removePauseListener();
            fps.chart.destroy();
            clones.chart.destroy();
        }
    };
};

export default createPerformanceTab;
