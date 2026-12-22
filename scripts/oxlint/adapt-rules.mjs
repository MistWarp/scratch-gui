const DIRECTIVE = /^\s*eslint-(disable-next-line|disable-line|disable|enable)\b([\s\S]*)$/;
const directivesByFile = new WeakMap();

const parseDirectives = sourceCode => sourceCode.getAllComments().flatMap(comment => {
    const match = DIRECTIVE.exec(comment.value);
    if (!match) return [];
    const names = match[2].split(/\s-{2,}\s/u)[0].split(',')
        .map(name => name.trim())
        .filter(Boolean);
    return [{kind: match[1], names, start: comment.loc.start, end: comment.loc.end}];
});

const directivesFor = sourceCode => {
    if (!directivesByFile.has(sourceCode.ast)) {
        directivesByFile.set(sourceCode.ast, parseDirectives(sourceCode));
    }
    return directivesByFile.get(sourceCode.ast);
};

const isAtOrBefore = (a, b) => a.line < b.line || (a.line === b.line && a.column <= b.column);

const isDisabled = (sourceCode, ruleName, position) => {
    let disabled = false;
    for (const {kind, names, start, end} of directivesFor(sourceCode)) {
        if (names.length > 0 && !names.includes(ruleName)) continue;
        if (kind === 'disable-line' && start.line === position.line) return true;
        if (kind === 'disable-next-line' && end.line + 1 === position.line) return true;
        if (kind === 'disable' && isAtOrBefore(start, position)) disabled = true;
        if (kind === 'enable' && isAtOrBefore(start, position)) disabled = false;
    }
    return disabled;
};

const JSDOC_OWNERS = /^(ArrowFunctionExpression|FunctionExpression)$/;

const getJSDocComment = (sourceCode, node) => {
    const commentBefore = target => {
        const comment = sourceCode.getCommentsBefore(target).at(-1);
        const isAdjacent = comment && target.loc.start.line - comment.loc.end.line <= 1;
        return isAdjacent && comment.type === 'Block' && comment.value.startsWith('*') ? comment : null;
    };
    const isExported = target => /^Export(Default|Named)Declaration$/.test(target.parent.type);
    if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
        return commentBefore(isExported(node) ? node.parent : node);
    }
    if (node.type === 'ClassExpression') return commentBefore(node.parent.parent);
    if (!JSDOC_OWNERS.test(node.type)) return null;
    if (node.parent.type !== 'CallExpression' && node.parent.type !== 'NewExpression') {
        let {parent} = node;
        while (
            sourceCode.getCommentsBefore(parent).length === 0 &&
            !/Function/u.test(parent.type) &&
            parent.type !== 'MethodDefinition' &&
            parent.type !== 'Property'
        ) {
            parent = parent.parent;
            if (!parent) break;
        }
        if (parent && parent.type !== 'FunctionDeclaration' && parent.type !== 'Program') {
            return commentBefore(parent);
        }
    }
    return commentBefore(node);
};

const extend = (target, extras) => Object.create(target, Object.fromEntries(
    Object.entries(extras).map(([key, value]) => [key, {value}])
));

const toDescriptor = ([first, second, ...rest]) => {
    if (typeof second === 'undefined') return first;
    const [loc, message, data, fix] = typeof second === 'string' ? [null, second, ...rest] : [second, ...rest];
    return {node: first, ...(loc && {loc}), message, data, fix};
};

const adaptRule = (rule, ruleName, ignoreJsxNames) => ({
    ...rule,
    create: context => {
        const {sourceCode} = context;
        const source = extend(sourceCode, {
            getJSDocComment: node => getJSDocComment(sourceCode, node)
        });
        const report = (...args) => {
            const descriptor = toDescriptor(args);
            const isJsxName = descriptor.node?.type === 'JSXIdentifier' && Boolean(descriptor.node.parent);
            if (ignoreJsxNames && isJsxName) return;
            const position = descriptor.loc?.start ?? descriptor.loc ?? descriptor.node.loc.start;
            if (!isDisabled(sourceCode, ruleName, position)) context.report(descriptor);
        };
        return rule.create(extend(context, {sourceCode: source, getSourceCode: () => source, report}));
    }
});

export const adaptRules = (pluginName, rules, {prefix = '', ignoreJsxNames = false} = {}) => ({
    meta: {name: pluginName},
    rules: Object.fromEntries(
        Object.entries(rules).map(([name, rule]) => [name, adaptRule(rule, prefix + name, ignoreJsxNames)])
    )
});
