const displayLimit = 5000;

interface ReporterOptions {
    readonly value: string;
    readonly label: string;
    readonly fullLabel: string;
    readonly success: string;
    readonly failure: string;
    readonly buttonClass: string;
    readonly copy: (text: string) => Promise<void>;
}

export const createReporterValue = ({
    value, label, fullLabel, success, failure, buttonClass, copy
}: ReporterOptions): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'valueReportBox';
    box.tabIndex = 0;
    box.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.code === 'KeyC') event.stopPropagation();
    });

    const truncated = value.length > displayLimit;
    box.append(truncated ? `${value.slice(0, displayLimit)}…` : value);
    if (value) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = buttonClass;
        button.title = truncated ? fullLabel : label;
        button.setAttribute('aria-label', button.title);
        button.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
        });
        const status = document.createElement('span');
        status.setAttribute('role', 'status');
        let attempt = 0;
        let resetTimer: number | undefined;
        const reset = () => {
            button.removeAttribute('data-copied');
            status.textContent = '';
        };
        button.addEventListener('click', () => {
            const current = ++attempt;
            window.clearTimeout(resetTimer);
            reset();
            box.querySelector('[role="alert"]')?.remove();
            copy(value).then(() => {
                if (current !== attempt || !box.isConnected) return;
                button.setAttribute('data-copied', '');
                status.textContent = success;
                resetTimer = window.setTimeout(reset, 1500);
            }, () => {
                if (current !== attempt) return;
                const error = document.createElement('div');
                error.setAttribute('role', 'alert');
                error.textContent = failure;
                box.prepend(error);
            });
        });
        box.append(button, status);
    }
    return box;
};
