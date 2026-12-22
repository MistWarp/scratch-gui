module.exports = api => {
    const jest = api.caller(caller => Boolean(caller && caller.name === 'babel-jest'));
    return {
        presets: [
            // Tests run in the installed Node.js, so only transform what it lacks.
            ['@babel/preset-env', jest ? {targets: {node: 'current'}} : {}],
            '@babel/preset-react',
            '@babel/preset-typescript'
        ],
        plugins: [
            '@babel/plugin-syntax-dynamic-import',
            '@babel/plugin-transform-object-rest-spread'
        ]
    };
};
