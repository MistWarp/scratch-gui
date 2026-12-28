import {parse} from '@babel/parser';

const ownerOf = path => path.replace(/\.prototype(\..*)?$/, '');

const pathOf = node => {
    if (node.type === 'Identifier') return node.name;
    if (node.type !== 'MemberExpression' || node.computed) return null;
    const object = pathOf(node.object);
    return object && `${object}.${node.property.name}`;
};

const isLibraryPath = path => Boolean(path) && path.startsWith('goog.');

const children = node => Object.keys(node)
    .filter(key => key !== 'loc' && !key.endsWith('Comments'))
    .map(key => node[key])
    .flat()
    .filter(value => value && typeof value.type === 'string');

const collectPaths = (node, paths = new Set()) => {
    const path = pathOf(node);
    if (isLibraryPath(path)) paths.add(path);
    else children(node).forEach(child => collectPaths(child, paths));
    return paths;
};

const isPure = node => {
    switch (node.type) {
    case 'FunctionExpression':
    case 'Identifier':
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
    case 'RegExpLiteral':
        return true;
    case 'MemberExpression':
        return pathOf(node) !== null;
    case 'ArrayExpression':
        return node.elements.every(element => element && isPure(element));
    case 'ObjectExpression':
        return node.properties.every(property =>
            property.type === 'ObjectProperty' && !property.computed && isPure(property.value));
    case 'UnaryExpression':
        return node.operator !== 'delete' && isPure(node.argument);
    default:
        return false;
    }
};

const fileVariables = /(?<![\w$.])(?:Blockly|COMPILED|\$jscomp)(?![\w$])/;

const setupCalls = new Set(['goog.inherits', 'goog.addSingletonGetter']);

const extensionHelpers = ['goog.array', 'goog.color', 'goog.math', 'goog.object', 'goog.string'];

const describe = statement => {
    const {expression} = statement;
    if (statement.type !== 'ExpressionStatement') return null;
    if (expression.type === 'AssignmentExpression' && expression.operator === '=') {
        const path = pathOf(expression.left);
        if (isLibraryPath(path) && isPure(expression.right)) {
            return {owner: ownerOf(path), uses: collectPaths(expression.right)};
        }
    }
    if (expression.type === 'CallExpression' && setupCalls.has(pathOf(expression.callee))) {
        const path = pathOf(expression.arguments[0]);
        if (isLibraryPath(path)) {
            const uses = collectPaths(expression.callee);
            expression.arguments.slice(1).forEach(argument => collectPaths(argument, uses));
            return {owner: ownerOf(path), uses};
        }
    }
    return null;
};

export const splitUnreachableMembers = source => {
    const members = new Map();
    const kept = [];
    for (const statement of parse(source, {sourceType: 'script'}).program.body) {
        const member = fileVariables.test(source.slice(statement.start, statement.end)) ? null : describe(statement);
        if (member) {
            if (!members.has(member.owner)) members.set(member.owner, []);
            members.get(member.owner).push({statement, uses: member.uses});
        } else kept.push(statement);
    }
    const owners = [...members.keys()];
    const used = new Set();
    const waiting = [];
    const use = owner => {
        if (!members.has(owner) || used.has(owner)) return;
        used.add(owner);
        waiting.push(owner);
    };
    const usePath = path => {
        const parts = ownerOf(path).split('.');
        for (let length = parts.length; length > 1; length--) use(parts.slice(0, length).join('.'));
        const inside = `${parts.join('.')}.`;
        owners.filter(owner => owner.startsWith(inside)).forEach(use);
    };
    extensionHelpers.forEach(usePath);
    kept.forEach(statement => collectPaths(statement).forEach(usePath));
    while (waiting.length) {
        members.get(waiting.pop()).forEach(({uses}) => uses.forEach(usePath));
    }
    const unused = owners.filter(owner => !used.has(owner))
        .flatMap(owner => members.get(owner).map(({statement}) => statement))
        .sort((left, right) => left.start - right.start);
    let main = '';
    let position = 0;
    for (const {start, end} of unused) {
        main += source.slice(position, start);
        position = end;
    }
    return {
        main: main + source.slice(position),
        rest: unused.map(({start, end}) => source.slice(start, end)).join('\n')
    };
};
