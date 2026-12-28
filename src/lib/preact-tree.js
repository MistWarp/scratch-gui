import {options} from 'preact';

class Fiber {
    constructor (node) {
        this.node = node;
    }

    get type () {
        return this.node.type;
    }

    get key () {
        return this.node.key ?? null;
    }

    get memoizedProps () {
        return this.node.props;
    }

    get stateNode () {
        if (typeof this.node.type !== 'function') return this.node.__e;
        return this.node.type.prototype?.render ? this.node.__c : null;
    }

    get return () {
        return this.node.__ ? new Fiber(this.node.__) : null;
    }

    get child () {
        const first = this.node.__k?.find(Boolean);
        return first ? new Fiber(first) : null;
    }

    get sibling () {
        const siblings = this.node.__?.__k ?? [];
        const next = siblings.slice(siblings.indexOf(this.node) + 1).find(Boolean);
        return next ? new Fiber(next) : null;
    }
}

const componentStack = node => {
    const lines = [];
    for (let at = node; at; at = at.__) {
        const name = typeof at.type === 'function' ? at.type.displayName || at.type.name : at.type;
        if (name) lines.push(`    in ${name}`);
    }
    return `\n${lines.join('\n')}`;
};

const {diffed, __e: caught} = options;

options.diffed = node => {
    if (typeof node.type === 'string' && node.__e) node.__e.__reactInternalInstance$editor = new Fiber(node);
    if (diffed) diffed(node);
};

options.__e = (error, node, oldNode, info) => {
    caught(error, node, oldNode, info ?? {componentStack: componentStack(node)});
};
