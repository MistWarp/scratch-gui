const checkSyntax = async source => {
    const {parse} = await import('@babel/parser');
    parse(source, {sourceType: 'script'});
};

const toDataURL = source => `data:application/javascript,${encodeURIComponent(source)}`;

const readDataURL = async url => (await fetch(url)).text();

export {checkSyntax, readDataURL, toDataURL};
