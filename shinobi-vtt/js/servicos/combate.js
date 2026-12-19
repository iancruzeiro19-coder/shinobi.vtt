import {
    appId,
    fbDb,
    isCloudReady,
    roomDocRef,
    doc,
    setDoc,
    updateDoc,
    deleteDoc
} from '../config/firebase.js';
import {
    state,
    readStore,
    writeStore,
    scheduleRoomRefresh,
    broadcastRoomUpdate,
    loadLocal,
    saveLocal,
    clampNum,
    d20
} from '../estado/estadoGlobal.js';
import { adjustStat } from './personagem.js';
import { showToast } from '../ui/notificacoes.js';
import { showConfirmModal } from '../ui/modais.js';

export const turnOrder = ini =>
    Object.entries(ini?.entries || {}).sort((a, b) => b[1].value - a[1].value || a[0].localeCompare(b[0]));

export async function publishEnemies(extra = {}) {
    saveLocal('shinobi_enemies_' + state.currentRoomCode, state.enemies);
    const publicos = state.enemies.map(e => e.hidden
        ? { id: e.id, name: e.name, hidden: true, down: e.hp <= 0 }
        : { id: e.id, name: e.name, hidden: false, hp: e.hp, maxHp: e.maxHp, down: e.hp <= 0 });

    if (isCloudReady()) {
        try {
            await updateDoc(roomDocRef(state.currentRoomCode), { enemies: publicos, ...extra });
        } catch (e) {
            showToast('Erro ao salvar inimigos: ' + (e.code || e.message), 'error');
        }
    }
    scheduleRoomRefresh();
}

export function addEnemy() {
    if (!state.isMasterRole || !state.enemies) return;
    const name = document.getElementById('enemy-name').value.trim();
    if (!name) {
        showToast('Dê um nome ao inimigo.', 'error');
        return;
    }
    const hp = clampNum(document.getElementById('enemy-hp').value || 20, 1, 9999, 20);
    const enemy = {
        id: 'en_' + Date.now().toString(36),
        name,
        hp,
        maxHp: hp,
        hidden: document.getElementById('enemy-hidden').checked
    };
    state.enemies.push(enemy);
    document.getElementById('enemy-name').value = '';
    const extra = state.currentRoomMeta?.initiative
        ? { [`initiative.entries.${enemy.id}`]: { name, value: d20() } }
        : {};
    publishEnemies(extra);
}

export async function enemyAction(id, action) {
    const e = state.enemies?.find(x => x.id === id);
    if (!e || !state.isMasterRole) return;
    const extra = {};
    if (action.startsWith('hp')) e.hp = clampNum(e.hp + Number(action.slice(2)), 0, e.maxHp, e.hp);
    if (action === 'eye') e.hidden = !e.hidden;
    if (action === 'del') {
        state.enemies = state.enemies.filter(x => x.id !== id);
        const ini = state.currentRoomMeta?.initiative;
        if (ini) {
            const entries = { ...ini.entries };
            delete entries[id];
            extra.initiative = { ...ini, entries, turn: ini.turn === id ? null : ini.turn };
        }
    }
    publishEnemies(extra);
}

export async function startInitiative() {
    if (!state.isMasterRole) return;
    const entries = {};
    (state.enemies || []).forEach(e => {
        entries[e.id] = { name: e.name, value: d20() };
    });
    if (isCloudReady()) {
        await updateDoc(roomDocRef(state.currentRoomCode), {
            initiative: { id: Date.now(), entries, turn: null, round: 1 }
        });
    }
    showToast('Iniciativa pedida aos jogadores!', 'master');
}

export async function rollInitiative(uid = state.currentUser.uid) {
    if (uid !== state.currentUser.uid && !state.isMasterRole) return;
    const p = state.currentRoomPlayers.find(x => x.uid === uid);
    if (!p || !state.currentRoomMeta?.initiative) return;
    const die = d20();
    const bonus = p.attributes?.agilidade || 0;
    const total = die + bonus;
    const rollId = 'roll_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

    if (isCloudReady()) {
        await updateDoc(roomDocRef(state.currentRoomCode), {
            [`initiative.entries.${uid}`]: { name: p.name, value: total }
        });
        await setDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_rolls', rollId), {
            id: rollId,
            roomCode: state.currentRoomCode,
            uid,
            playerName: p.name,
            village: p.village,
            jutsu: 'Iniciativa (Agilidade)',
            formula: bonus ? `1d20 + ${bonus}` : '1d20',
            diceDetails: [{ sides: 20, value: die }],
            breakdownText: `d20: [${die}]`,
            modifier: bonus,
            total,
            dc: null,
            dcPassed: null,
            timestamp: Date.now()
        });
    }
}

export async function nextTurn() {
    const ini = state.currentRoomMeta?.initiative;
    const order = turnOrder(ini).filter(([k]) => !(state.enemies || []).some(e => e.id === k && e.hp <= 0));
    if (!state.isMasterRole || !order.length) return;
    const next = (order.findIndex(([k]) => k === ini.turn) + 1) % order.length;
    const round = ini.turn && next === 0 ? ini.round + 1 : ini.round;
    if (isCloudReady()) {
        await updateDoc(roomDocRef(state.currentRoomCode), {
            'initiative.turn': order[next][0],
            'initiative.round': round
        });
    }
}

export async function endInitiative() {
    if (!state.isMasterRole || !state.currentRoomCode) return;
    if (isCloudReady()) {
        await updateDoc(roomDocRef(state.currentRoomCode), { initiative: null });
    }
}

export function applyDamage() {
    if (!state.isMasterRole || !state.enemies) return;
    const room = state.currentRoomCode;
    const done = loadLocal('shinobi_applied_' + room, []);
    const novos = [...state.currentRoomRolls, ...state.secretRolls].filter(
        r => (r.npcTarget || r.playerTarget) && r.damage > 0 && !done.includes(r.id)
    );
    if (!novos.length) return;

    saveLocal('shinobi_applied_' + room, [...done, ...novos.map(r => r.id)].slice(-300));
    if (state.pendingDamageTimer) clearTimeout(state.pendingDamageTimer);
    state.pendingDamageTimer = setTimeout(async () => {
        state.pendingDamageTimer = null;
        if (state.currentRoomCode !== room) return;
        let mudouNpc = false;
        for (const r of novos) {
            if (r.npcTarget) {
                const e = state.enemies.find(x => x.id === r.npcTarget);
                if (!e || (!r.heal && e.hp <= 0)) continue;
                e.hp = Math.max(0, Math.min(e.maxHp, e.hp + (r.heal ? r.damage : -r.damage)));
                mudouNpc = true;
                if (!r.heal && e.hp === 0) showToast(`${e.name} foi derrotado!`, 'master');
            } else {
                const p = state.currentRoomPlayers.find(x => x.uid === r.playerTarget);
                if (p) await adjustStat(p.id, 'hp', r.heal ? r.damage : -r.damage);
            }
        }
        if (mudouNpc) publishEnemies();
    }, 2200);
}

export function clearHistory() {
    if (!state.isMasterRole) return;
    showConfirmModal({
        title: 'Limpar Pergaminho de Registros',
        message: 'Deseja apagar todo o histórico de rolagens desta mesa?',
        confirmLabel: 'Limpar Histórico',
        danger: true,
        onConfirm: async () => {
            state.secretRolls = [];
            saveLocal('shinobi_secret_' + state.currentRoomCode, []);
            try {
                if (isCloudReady()) {
                    await Promise.all(
                        state.currentRoomRolls.map(r =>
                            deleteDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_rolls', r.id))
                        )
                    );
                } else {
                    const store = readStore();
                    store.rolls = (store.rolls || []).filter(r => r.roomCode !== state.currentRoomCode);
                    writeStore(store);
                    broadcastRoomUpdate(state.currentRoomCode);
                }
                showToast('Pergaminho limpo.', 'master');
            } catch (e) {
                showToast('Erro ao limpar: ' + (e.code || e.message), 'error');
            }
            scheduleRoomRefresh();
        }
    });
}