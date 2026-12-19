import { useCloudSync } from "../config/firebase.js";
import { createDefaultSkills } from "../dados/pericias.js";

export const STORAGE_KEY = 'shinobi_vtt_full_state_v2';
export const localChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('shinobi_vtt_full_channel_v2')
    : null;

export const state = {
    currentUser: { uid: 'shinobi_' + Math.random().toString(36).substring(2, 10) },
    currentRoomCode: null,
    currentRoomMeta: null,
    currentRoomPlayers: [],
    currentRoomRolls: [],
    secretRolls: [],
    enemies: null,
    lastTurn: null,

    isMasterRole: false,
    selectedLevel: 4,
    selectedVillage: 'konoha',
    selectedLineages: [],
    allowLineageCombo: false,
    selectedAptitudes: [],
    selectedAbilities: [],
    soundEnabled: true,

    dicePool: { 20: 1 },
    selectedExtraBonus: 0,
    activeRollTechniques: [],
    appliedChallengeId: null,

    characterAttributes: {
        forca: 0,
        destreza: 0,
        agilidade: 0,
        percepcao: 0,
        inteligencia: 0,
        vigor: 0,
        espirito: 0
    },
    combatSkills: {
        cc: 3,
        cd: 3,
        esq: 3,
        lm: 3
    },
    skills: createDefaultSkills(),
    socialAttributes: {
        carisma: 0,
        manipulacao: 0
    },
    characterPowers: {},
    powerEffectChoices: {},

    animatedRollIds: new Set(),
    refreshScheduled: false,
    pendingDamageTimer: null,
    authReadyPromise: null,

    unsubRoom: null,
    unsubPlayers: null,
    unsubRolls: null
};

let refreshHandler = null;

export function registerRefreshHandler(fn) {
    refreshHandler = fn;
}

export function scheduleRoomRefresh() {
    if (state.refreshScheduled || !refreshHandler) return;
    state.refreshScheduled = true;
    requestAnimationFrame(() => {
        state.refreshScheduled = false;
        refreshHandler();
    });
}

export function readStore() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { rooms: {}, players: {}, rolls: [], challenges: {} };
}

export function writeStore(data) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {}
}

export function broadcastRoomUpdate(roomCode) {
    if (localChannel && roomCode) {
        localChannel.postMessage({ type: 'ROOM_SYNC', roomCode, ts: Date.now() });
    }
}

export function loadLocal(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch (e) {
        return fallback;
    }
}

export function saveLocal(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
}

export const clampNum = (v, min, max, def) =>
    Number.isFinite(+v) ? Math.max(min, Math.min(max, Math.round(+v))) : def;

export const d20 = () => Math.floor(Math.random() * 20) + 1;

export function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
}

export function getActiveChallenge() {
    if (!state.currentRoomCode) return null;
    if (useCloudSync) {
        const ch = state.currentRoomMeta && state.currentRoomMeta.activeChallenge;
        if (!ch || ch.fulfilled) return null;
        return ch;
    }
    const store = readStore();
    const ch = store.challenges && store.challenges[state.currentRoomCode];
    if (!ch || ch.fulfilled) return null;
    return ch;
}