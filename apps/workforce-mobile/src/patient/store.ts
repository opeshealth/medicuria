import type { RoomInfo } from './types';

/** Last known room, shared between home and room-changed screens. */
let lastRoom: RoomInfo | null = null;
export const getLastRoom = () => lastRoom;
export const setLastRoom = (r: RoomInfo | null) => { lastRoom = r; };
