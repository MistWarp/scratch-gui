import {render} from 'preact';

export const renderToStaticMarkup = element => {
    const container = document.createElement('div');
    render(element, container);
    const markup = container.innerHTML;
    render(null, container);
    return markup;
};
