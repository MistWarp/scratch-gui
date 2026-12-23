/** @jest-environment-options {"url": "https://mistwarp.org/"} */
import React from 'react';
import ReactDOM from 'react-dom';
import {act} from 'react-dom/test-utils';
import {projectUrl} from '../../src/community/api';
import useProjectExposure from '../../src/community/use-project-exposure.js';

const PROJECTS = [{id: 'p1', title: 'Rat Clicker'}, {id: 'p2', title: 'Pong'}, {id: 'p3', title: 'Maze'}];
let container;
let observers;
let sent;

class FakeObserver {
    constructor (callback) {
        this.callback = callback;
        this.watched = new Set();
        observers.push(this);
    }
    observe (card) {
        this.watched.add(card);
    }
    unobserve (card) {
        this.watched.delete(card);
    }
    disconnect () {
        this.watched.clear();
    }
}

const List = ({surface, projects}) => (
    <div {...useProjectExposure(surface, projects)}>
        {(projects || []).map(project => (
            <article key={project.id}>
                <a href={projectUrl(project)}>{project.title}</a>
                <a href="/users/mist">{`${project.title} creator`}</a>
            </article>
        ))}
    </div>
);

const show = (surface, projects) => act(() => {
    ReactDOM.render(<List {...{surface, projects}} />, container);
});

const leave = () => act(() => {
    ReactDOM.unmountComponentAtNode(container);
});

const linkTo = text => [...container.querySelectorAll('a')].find(link => link.textContent === text);

const click = text => act(() => {
    linkTo(text).dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
});

const passASecond = () => act(() => {
    jest.advanceTimersByTime(1000);
});

const scrollTo = (...titles) => {
    const observer = observers[observers.length - 1];
    const cards = titles.map(title => linkTo(title).closest('article')).filter(card => observer.watched.has(card));
    act(() => {
        observer.callback(cards.map(target => ({target, isIntersecting: true})));
    });
};

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    jest.useFakeTimers();
    localStorage.clear();
    observers = [];
    sent = [];
    global.IntersectionObserver = FakeObserver;
    global.fetch = jest.fn((url, options) => {
        sent.push({url, body: JSON.parse(options.body)});
        return Promise.resolve();
    });
});

afterEach(() => {
    leave();
    container.remove();
    jest.useRealTimers();
    delete global.IntersectionObserver;
    delete global.fetch;
});

test('counts the cards that came into view once, together', () => {
    show('related', PROJECTS.slice(0, 2));
    scrollTo('Rat Clicker');
    scrollTo('Pong');
    expect(sent).toEqual([]);
    passASecond();
    expect(sent).toEqual([{url: expect.stringMatching(/\/events\/projects$/), body: {surface: 'related', shown: ['p1', 'p2'], opened: ''}}]);
    show('related', PROJECTS);
    scrollTo('Rat Clicker', 'Maze');
    passASecond();
    expect(sent.length).toBe(2);
    expect(sent[1].body.shown).toEqual(['p3']);
    show('related', null);
    show('related', PROJECTS);
    scrollTo('Rat Clicker');
    passASecond();
    expect(sent[2].body.shown).toEqual(['p1']);
});

test('sends what was seen when the list goes away', () => {
    show('featured', PROJECTS);
    scrollTo('Maze');
    leave();
    expect(sent.map(event => event.body.shown)).toEqual([['p3']]);
});

test('counts opening a project, not its creator', () => {
    show('trending', PROJECTS);
    click('Pong creator');
    expect(sent).toEqual([]);
    click('Pong');
    expect(sent.map(event => event.body)).toEqual([{surface: 'trending', shown: [], opened: 'p2'}]);
});

test('counts nothing without a place or when analytics are off', () => {
    show('', PROJECTS);
    expect(observers).toEqual([]);
    leave();
    localStorage.setItem('mw:anonymous-analytics', 'off');
    show('related', PROJECTS);
    scrollTo('Maze');
    passASecond();
    click('Pong');
    expect(sent).toEqual([]);
});
