const FONT = '10px "Helvetica Neue", Helvetica, Arial, sans-serif';
const TOOLTIP_FONT = '12px "Helvetica Neue", Helvetica, Arial, sans-serif';
const GRID_COLOR = 'rgba(128, 128, 128, 0.15)';
const TICK_COLOR = 'rgba(128, 128, 128, 0.8)';
const BORDER_COLOR = 'rgba(0, 0, 0, 0.1)';
const FILL_COLOR = 'rgba(128, 128, 128, 0.08)';
const LINE_WIDTH = 2;
const LABEL_HEIGHT = 12;
const LABEL_GAP = 3;
const PADDING = 9;
const TICK_LENGTH = 8;
const TENSION = 0.3;
const ANIMATION_TIME = 1000;
const HOVER_DISTANCE = 10;
const MAX_STEPS = 10;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const roundUpStep = step => {
    const power = Math.pow(10, Math.floor(Math.log10(step)));
    const fraction = Number((step / power).toFixed(6));
    return [1, 2, 5, 10].find(nice => fraction <= nice) * power;
};

const formatNumber = value => value.toLocaleString([], {maximumSignificantDigits: 12});

const getTicks = (max, height) => {
    const steps = clamp(Math.floor(height / (LABEL_HEIGHT + LABEL_GAP)), 1, MAX_STEPS);
    const step = roundUpStep(max / steps);
    const count = Math.ceil(Number((max / step).toFixed(6)));
    return Array.from({length: count + 1}, (_, index) => index * step);
};

const getControlPoints = (points, top, bottom) => points.map((point, index) => {
    const previous = points[index - 1] || point;
    const next = points[index + 1] || point;
    const before = Math.hypot(point.x - previous.x, point.y - previous.y);
    const after = Math.hypot(next.x - point.x, next.y - point.y);
    const length = before + after || 1;
    const at = amount => ({
        x: point.x + (amount * (next.x - previous.x)),
        y: clamp(point.y + (amount * (next.y - previous.y)), top, bottom)
    });
    return {
        before: at(-TENSION * before / length),
        after: at(TENSION * after / length)
    };
});

class LineChart {
    constructor (canvas, {points, max, unit, color, fancy}) {
        this.canvas = canvas;
        this.context = canvas.getContext('2d');
        this.values = Array(points).fill(null);
        this.max = max;
        this.unit = unit;
        this.color = color;
        this.fancy = fancy;
        this.shown = null;
        this.pointer = null;
        this.frame = null;
        this.animation = null;
        this.width = 0;
        this.height = 0;

        this.handlePointerMove = event => {
            const bounds = canvas.getBoundingClientRect();
            this.pointer = {x: event.clientX - bounds.left, y: event.clientY - bounds.top};
            this.requestDraw();
        };
        this.handlePointerLeave = event => {
            if (event.pointerType === 'touch') return;
            this.pointer = null;
            this.requestDraw();
        };
        this.handlePointerDown = event => {
            if (event.target === canvas) {
                this.handlePointerMove(event);
            } else if (this.pointer) {
                this.pointer = null;
                this.requestDraw();
            }
        };
        this.handleWindowResize = () => this.requestDraw();
        canvas.addEventListener('pointermove', this.handlePointerMove);
        canvas.addEventListener('pointerleave', this.handlePointerLeave);
        document.addEventListener('pointerdown', this.handlePointerDown, true);
        window.addEventListener('resize', this.handleWindowResize);
        this.resizeObserver = new ResizeObserver(() => {
            this.width = canvas.clientWidth;
            this.height = canvas.clientHeight;
            this.shown = null;
            this.animation = null;
            this.draw();
        });
        this.resizeObserver.observe(canvas);
    }

    push (value) {
        this.values.shift();
        this.values.push(value);
        this.update();
    }

    clear () {
        this.values.fill(null);
        this.update();
    }

    update () {
        this.animation = this.fancy && this.shown ? {from: this.shown, start: performance.now()} : null;
        this.requestDraw();
    }

    requestDraw () {
        if (this.frame === null) {
            this.frame = requestAnimationFrame(() => {
                this.frame = null;
                this.draw();
            });
        }
    }

    draw () {
        const {canvas, context, width, height} = this;
        if (!context || !width || !height) return;

        const scale = window.devicePixelRatio || 1;
        const pixelWidth = Math.round(width * scale);
        const pixelHeight = Math.round(height * scale);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
        }
        context.setTransform(scale, 0, 0, scale, 0, 0);
        context.clearRect(0, 0, width, height);

        const top = PADDING;
        const bottom = height - PADDING;
        const ticks = getTicks(Math.max(this.max, ...this.values), bottom - top);
        const highest = ticks[ticks.length - 1];
        const toY = value => bottom - (value / highest * (bottom - top));
        const left = this.drawGrid(ticks, toY);

        const progress = this.animation ?
            Math.min((performance.now() - this.animation.start) / ANIMATION_TIME, 1) : 1;
        const eased = 1 - Math.pow(1 - progress, 4);
        this.shown = this.values.map((value, index) => {
            if (value === null) return null;
            const y = toY(value);
            const from = this.animation?.from[index] ?? y;
            return from + ((y - from) * eased);
        });
        const spacing = (width - left) / (this.values.length - 1);
        const points = this.shown.map((y, index) => ({x: left + (index * spacing), y}));
        const measured = points.filter(({y}) => y !== null);
        if (measured.length > 0) this.drawLine(measured, left, top, bottom);
        this.drawTooltip(points);

        if (progress < 1) {
            this.requestDraw();
        } else {
            this.animation = null;
        }
    }

    drawGrid (ticks, toY) {
        const {context, width} = this;
        context.font = FONT;
        context.textAlign = 'right';
        context.textBaseline = 'middle';
        const labels = ticks.map(tick => formatNumber(tick));
        const labelWidth = Math.ceil(Math.max(...labels.map(label => context.measureText(label).width)));
        const left = labelWidth + LABEL_GAP + TICK_LENGTH;
        context.fillStyle = TICK_COLOR;
        context.strokeStyle = GRID_COLOR;
        context.lineWidth = 1;
        context.beginPath();
        ticks.forEach((tick, index) => {
            const y = toY(tick);
            const lineY = Math.floor(y) + 0.5;
            context.fillText(labels[index], labelWidth, y);
            context.moveTo(left - TICK_LENGTH, lineY);
            context.lineTo(width, lineY);
        });
        context.stroke();

        const bottom = Math.floor(toY(0)) + 0.5;
        context.strokeStyle = BORDER_COLOR;
        context.beginPath();
        context.moveTo(left + 0.5, toY(ticks[ticks.length - 1]));
        context.lineTo(left + 0.5, bottom);
        context.lineTo(width, bottom);
        context.stroke();
        return left;
    }

    drawLine (points, left, top, bottom) {
        const {context, width} = this;
        const controls = getControlPoints(points, top, bottom);
        const line = new Path2D();
        line.moveTo(points[0].x, points[0].y);
        if (points.length === 1) line.lineTo(points[0].x, points[0].y);
        for (let index = 1; index < points.length; index++) {
            const {after} = controls[index - 1];
            const {before} = controls[index];
            line.bezierCurveTo(after.x, after.y, before.x, before.y, points[index].x, points[index].y);
        }

        context.save();
        context.beginPath();
        context.rect(
            left - (LINE_WIDTH / 2),
            top - (LINE_WIDTH / 2),
            width - left + LINE_WIDTH,
            bottom - top + LINE_WIDTH
        );
        context.clip();
        if (this.fancy) {
            const area = new Path2D(line);
            area.lineTo(width, bottom);
            area.lineTo(points[0].x, bottom);
            context.fillStyle = FILL_COLOR;
            context.fill(area);
        }
        context.strokeStyle = this.color;
        context.lineWidth = LINE_WIDTH;
        context.lineCap = 'round';
        context.stroke(line);
        context.restore();
    }

    drawTooltip (points) {
        const {context, pointer, width, height} = this;
        if (!pointer) return;
        const distances = points.map(({x, y}, index) => (
            this.values[index] === null ? Infinity : Math.hypot(x - pointer.x, y - pointer.y)
        ));
        const distance = Math.min(...distances);
        if (distance > HOVER_DISTANCE) return;
        const index = distances.indexOf(distance);
        const {x, y} = points[index];

        context.fillStyle = this.color;
        context.beginPath();
        context.arc(x, y, 4, 0, Math.PI * 2);
        context.fill();

        const text = `${formatNumber(this.values[index])} ${this.unit}`;
        context.font = TOOLTIP_FONT;
        const boxWidth = context.measureText(text).width + 12;
        const boxHeight = 26;
        const boxX = x + 10 + boxWidth > width ? x - 10 - boxWidth : x + 10;
        const boxY = clamp(y - (boxHeight / 2), 0, height - boxHeight);
        context.fillStyle = 'rgba(0, 0, 0, 0.8)';
        context.beginPath();
        if (context.roundRect) {
            context.roundRect(boxX, boxY, boxWidth, boxHeight, 6);
        } else {
            context.rect(boxX, boxY, boxWidth, boxHeight);
        }
        context.fill();
        context.fillStyle = '#fff';
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(text, boxX + 6, boxY + (boxHeight / 2));
    }

    destroy () {
        this.resizeObserver.disconnect();
        cancelAnimationFrame(this.frame);
        this.canvas.removeEventListener('pointermove', this.handlePointerMove);
        this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
        document.removeEventListener('pointerdown', this.handlePointerDown, true);
        window.removeEventListener('resize', this.handleWindowResize);
    }
}

export default LineChart;
