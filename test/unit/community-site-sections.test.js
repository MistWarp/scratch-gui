import SECTIONS, {currentPage, currentSection, sectionOfPage} from '../../src/community/site-sections.js';
import {nextFace} from '../../src/community/components/RollingDice.jsx';
import {findPages} from '../../src/community/site-pages.js';

const names = (query, options) => findPages(query, options).map(page => page.label);

describe('site sections', () => {
    test('gives every page one section, an icon and a destination', () => {
        const pages = SECTIONS.flatMap(section => section.pages);
        expect(new Set(pages.map(page => page.key)).size).toBe(pages.length);
        for (const page of pages) {
            expect(page.icon).toBeTruthy();
            expect(Boolean(page.to) !== Boolean(page.href)).toBe(true);
            expect(sectionOfPage(page.key).pages).toContain(page);
        }
    });

    test('recognises the page a link opens', () => {
        for (const page of SECTIONS.flatMap(section => section.pages).filter(entry => entry.to)) {
            const [pathname, search] = page.to.split('?');
            expect(currentPage(pathname, search ? `?${search}` : '')).toBe(page.key);
        }
    });

    test('keeps the section marked on detail pages', () => {
        expect(currentSection('/p/cool-project')).toBe('projects');
        expect(currentSection('/spaces/abc')).toBe('projects');
        expect(currentSection('/posts/abc')).toBe('community');
        expect(currentSection('/news')).toBeNull();
        expect(currentSection('/roadmap/entry/abc')).toBe('community');
        expect(currentSection('/themes/abc')).toBe('workshop');
        expect(currentSection('/extensions/abc')).toBe('workshop');
        expect(currentSection('/')).toBeNull();
        expect(currentSection('/settings')).toBeNull();
        expect(currentPage('/themes/abc')).toBeNull();
    });
});

describe('page search', () => {
    test('matches the start of words, names before keywords', () => {
        expect(names('ext')).toEqual(['Extensions']);
        expect(names('report bug')).toEqual(['Report a bug']);
        expect(names('leaderboard')).toEqual(['Creators']);
        expect(names('news')).toEqual(['Posts']);
        expect(names('help')[0]).toBe('Documentation');
        expect(names('hemes')).toEqual([]);
        expect(names('  ')).toEqual([]);
    });

    test('leaves out pages the visitor cannot use', () => {
        expect(names('wallet')).toEqual([]);
        expect(names('wallet', {signedIn: true})).toEqual(['Wallet']);
        expect(names('classroom')).toEqual([]);
        expect(names('classroom', {classroom: true})).toEqual(['Classroom for schools']);
    });

    test('finds a page by its translated or English name', () => {
        const translate = label => (label === 'Themes' ? 'Motifs' : label);
        expect(findPages('motifs', {translate})[0]).toMatchObject({key: 'themes', name: 'Motifs'});
        expect(findPages('themes', {translate})[0]).toMatchObject({key: 'themes', name: 'Motifs'});
    });
});

describe('dice', () => {
    test('always rolls a different face', () => {
        for (let face = 0; face < 6; face++) {
            for (let i = 0; i < 20; i++) {
                const next = nextFace(face);
                expect(next).not.toBe(face);
                expect(next).toBeGreaterThanOrEqual(0);
                expect(next).toBeLessThan(6);
            }
        }
    });
});
