import {aiLevelOf, aiUsesOf, asksBeforeSharing} from '../../../modules/ai-disclosure';
import {parseTags} from '../../../modules/project-tags';

const DEFAULT_ACCENT = '#855cd6';

const clampShare = value => Math.max(0, Math.min(50, Number(value) || 0));
const trimmed = value => value.trim();

export const normalizeCollaborators = team => team
    .filter(member => member.username.trim())
    .map(member => ({
        ...member,
        username: member.username.trim(),
        share: clampShare(member.share)
    }));

const cleanCredits = credits => credits.filter(credit => credit.who && credit.who.trim());

const cleanAi = ({level, uses}) => (level === null ? null : {
    level,
    uses: level === 'assisted' || level === 'generated' ? uses : []
});

const CLEANERS = {
    title: trimmed,
    vanitySlug: trimmed,
    brandingTagline: trimmed,
    tagsText: parseTags,
    credits: cleanCredits,
    remixShare: clampShare,
    ai: cleanAi,
    team: normalizeCollaborators
};

const PATCH_NAMES = {
    tagsText: 'tags',
    ai: 'aiDisclosure',
    team: 'collaborators'
};

export const FORM_SECTIONS = {
    title: 'page',
    vanitySlug: 'page',
    brandingAccent: 'page',
    brandingTagline: 'page',
    instructions: 'page',
    notes: 'page',
    tagsText: 'page',
    credits: 'page',
    compatibility: 'page',
    visibility: 'publishing',
    ai: 'publishing',
    remixable: 'publishing',
    seeInside: 'publishing',
    commentsOff: 'publishing',
    issuesOff: 'publishing',
    remixShare: 'products',
    team: 'collaboration'
};

export const formFromProject = project => ({
    title: project.title || '',
    vanitySlug: project.vanitySlug || project.vanityReserved || '',
    brandingAccent: project.branding?.accentColor || DEFAULT_ACCENT,
    brandingTagline: project.branding?.tagline || '',
    instructions: project.instructions || '',
    notes: project.notes || '',
    tagsText: (project.tags || []).join(' '),
    credits: project.credits || [],
    compatibility: {mobile: false, keyboard: false, controller: false, ...project.compatibility},
    visibility: project.visibility || (project.shared ? 'public' : 'private'),
    ai: {level: asksBeforeSharing(project) ? null : aiLevelOf(project), uses: aiUsesOf(project)},
    remixable: project.remixable !== false,
    seeInside: project.seeInside !== false,
    commentsOff: Boolean(project.commentsOff),
    issuesOff: Boolean(project.issuesOff),
    remixShare: project.remixShare || 0,
    team: project.collaborators || []
});

const cleaned = (key, value) => (CLEANERS[key] ? CLEANERS[key](value) : value);

export const changedFields = (saved, form) => Object.keys(saved).filter(key => (
    JSON.stringify(cleaned(key, saved[key])) !== JSON.stringify(cleaned(key, form[key]))
));

export const projectPatch = (saved, form) => {
    const patch = {};
    for (const key of changedFields(saved, form)) {
        if (key === 'visibility') continue;
        if (key === 'brandingAccent' || key === 'brandingTagline') {
            const tagline = form.brandingTagline.trim();
            patch.branding = tagline || form.brandingAccent !== DEFAULT_ACCENT ?
                {accentColor: form.brandingAccent, tagline} : {};
            continue;
        }
        patch[PATCH_NAMES[key] || key] = cleaned(key, form[key]);
    }
    return patch;
};
