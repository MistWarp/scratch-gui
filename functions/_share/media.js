const VIDEO_URL = /\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i;

export const imageUrl = value => {
    if (typeof value !== 'string' || VIDEO_URL.test(value)) return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch (e) {
        return null;
    }
};

export const postImage = post => {
    const attachments = post.attachments?.length && Array.isArray(post.attachments) ?
        post.attachments : [post.attachment];
    return attachments.map(imageUrl).find(Boolean) || imageUrl(post.made_with?.image);
};
