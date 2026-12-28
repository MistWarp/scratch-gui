import PropTypes from 'prop-types';
import React from 'react';
import {openUpdates} from '../../modules/updates';
import {Link} from 'react-router-dom';

const SectionLink = React.forwardRef(({children, page, ...props}, ref) => (page.key === 'updates' ? (
    <button
        {...props}
        ref={ref}
        type="button"
        onClick={event => {
            props.onClick(event);
            requestAnimationFrame(openUpdates);
        }}
    >{children}</button>
) : page.href ? (
    <a
        {...props}
        ref={ref}
        href={page.href}
        rel={page.external ? 'noreferrer' : null}
        target={page.external ? '_blank' : null}
    >{children}</a>
) : (
    <Link
        {...props}
        ref={ref}
        to={page.to}
    >{children}</Link>
)));

SectionLink.displayName = 'SectionLink';

SectionLink.propTypes = {
    children: PropTypes.node,
    onClick: PropTypes.func,
    page: PropTypes.shape({
        key: PropTypes.string,
        external: PropTypes.bool,
        href: PropTypes.string,
        to: PropTypes.string
    }).isRequired
};

export default SectionLink;
