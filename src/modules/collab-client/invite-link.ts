export interface RoomInvite {
    roomId: string;
    invite: string | null;
}

export const parseInvite = (text: string): RoomInvite => {
    const trimmed = text.trim();
    const query = trimmed.indexOf('?');
    if (query < 0) return {roomId: trimmed, invite: null};
    const params = new URLSearchParams(trimmed.slice(query).replace(/#.*$/, ''));
    return {roomId: params.get('room')?.trim() ?? trimmed, invite: params.get('invite')};
};
