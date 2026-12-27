const checkSyntax = async source => {
    const {parse} = await import('@babel/parser');
    parse(source, {sourceType: 'script'});
};

const toDataURL = source => `data:application/javascript,${encodeURIComponent(source)}`;

export {checkSyntax, toDataURL};
