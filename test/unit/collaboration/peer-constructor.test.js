import PeerModule from 'peerjs';
import {resolvePeerConstructor} from '../../../src/lib/collaboration/peer-constructor';

test('uses the installed PeerJS constructor', () => {
    const Peer = resolvePeerConstructor(PeerModule);
    expect(typeof Peer).toBe('function');
    expect(Peer.prototype.connect).toBeInstanceOf(Function);
});

test('leaves the page globals alone', () => {
    expect(window.Peer).toBeUndefined();
    expect(window.peerjs).toBeUndefined();
});

test('accepts direct, default, and named constructor exports', () => {
    class Peer {}
    for (const module of [Peer, {default: Peer}, {Peer}, {default: {}, peerjs: {Peer}}]) {
        expect(new (resolvePeerConstructor(module))()).toBeInstanceOf(Peer);
    }
});

test('rejects unusable module exports with a recovery message', () => {
    expect(() => resolvePeerConstructor({default: {}})).toThrow('Please reload');
});
