import {
    appId,
    fbDb,
    isCloudReady,
    roomDocRef,
    onSnapshot,
    collection
} from '../config/firebase.js';
import {
    STORAGE_KEY,
    localChannel,
    state,
    scheduleRoomRefresh
} from '../estado/estadoGlobal.js';
import { showToast } from '../ui/notificacoes.js';

export function stopRoomListeners() {
    if (state.unsubRoom) { state.unsubRoom(); state.unsubRoom = null; }
    if (state.unsubPlayers) { state.unsubPlayers(); state.unsubPlayers = null; }
    if (state.unsubRolls) { state.unsubRolls(); state.unsubRolls = null; }
}

export function startCloudRoomListeners(roomCode, { onKicked } = {}) {
    stopRoomListeners();
    if (!isCloudReady()) return;

    const roomRef = roomDocRef(roomCode);
    state.unsubRoom = onSnapshot(roomRef, (snap) => {
        state.currentRoomMeta = snap.exists() ? snap.data() : null;
        scheduleRoomRefresh();
    }, (err) => {
        console.error('Erro sync sala:', err);
        showToast('Erro ao sincronizar sala: ' + err.code, 'error');
    });

    const playersCol = collection(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players');
    state.unsubPlayers = onSnapshot(playersCol, (snapshot) => {
        const list = [];
        let iAmStillHere = false;
        snapshot.forEach(docSnap => {
            const data = docSnap.data();
            if (data && data.roomCode === roomCode) {
                list.push({ id: docSnap.id, ...data });
                if (data.uid === state.currentUser.uid) iAmStillHere = true;
            }
        });
        list.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
        state.currentRoomPlayers = list;

        if (!state.isMasterRole && state.currentRoomCode && !iAmStillHere && state.currentRoomMeta) {
            showToast('Você foi removido da mesa pelo Mestre.', 'error');
            if (onKicked) onKicked();
            return;
        }
        scheduleRoomRefresh();
    }, (err) => {
        console.error('Erro sync jogadores:', err);
        showToast('Erro ao sincronizar jogadores: ' + err.code, 'error');
    });

    const rollsCol = collection(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_rolls');
    state.unsubRolls = onSnapshot(rollsCol, (snapshot) => {
        const list = [];
        snapshot.forEach(docSnap => {
            const data = docSnap.data();
            if (data && data.roomCode === roomCode) {
                list.push({ id: docSnap.id, ...data });
            }
        });
        list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        state.currentRoomRolls = list;
        scheduleRoomRefresh();
    }, (err) => {
        console.error('Erro sync rolagens:', err);
        showToast('Erro ao sincronizar rolagens: ' + err.code, 'error');
    });
}

export function setupLocalSyncListeners() {
    if (localChannel) {
        localChannel.onmessage = (ev) => {
            if (ev.data && ev.data.type === 'ROOM_SYNC' && ev.data.roomCode === state.currentRoomCode) {
                scheduleRoomRefresh();
            }
        };
    }

    window.addEventListener('storage', (ev) => {
        if (ev.key === STORAGE_KEY && state.currentRoomCode) {
            scheduleRoomRefresh();
        }
    });
}