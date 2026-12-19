import {
    appId,
    fbDb,
    useCloudSync,
    isCloudReady,
    roomDocRef,
    runTransaction,
    doc,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc
} from '../config/firebase.js';
import {
    SOCIAL_ATTR_DEFS,
    calcMaxHp,
    calcMaxChakra,
    createDefaultCombatSkills,
    createDefaultSocialAttributes,
    getCombatSkillTransferStats,
    getRankAndPointsForLevel,
    getMinAttributeForLevel,
    getAttributesBelowMinimum,
    getPowerPointsForLevel,
    getSocialPointsForLevel
} from '../dados/regras.js';
import {
    SKILL_DEFS,
    createDefaultSkills,
    getSkillPointsForLevel,
    getSkillCapForLevel,
    getUsedSkillPoints,
    canInvestInSkill
} from '../dados/pericias.js';
import { validateLineageSelection } from '../dados/linhagens.js';
import {
    getPowerById,
    isPowerAvailableForLineages,
    getUsedPowerPoints,
    getPowerBonuses
} from '../dados/poderes.js';
import { prunePowerEffectChoices } from '../dados/efeitosPoderes.js';
import {
    FREE_APTITUDES_COUNT,
    APTITUDE_PP_COST,
    getAptitudeById,
    checkAptitudePrerequisites,
    getAptitudesSummary,
    getAptitudePassiveBonuses
} from '../dados/aptidoes.js';
import {
    state,
    readStore,
    writeStore,
    scheduleRoomRefresh,
    broadcastRoomUpdate,
    loadLocal,
    saveLocal,
    generateRoomCode
} from '../estado/estadoGlobal.js';
import { parseFicha } from './ficha.js';
import { stopRoomListeners, startCloudRoomListeners } from './sincronizacao.js';
import { showToast } from '../ui/notificacoes.js';
import { showConfirmModal } from '../ui/modais.js';
import { applyFicha } from '../ui/lobbyUI.js';
import {
    renderActiveTechniquesChecklist,
    updateTechniquePreviewUI,
    switchToVTTView,
    switchToLobbyView
} from '../ui/mesaUI.js';

export async function leaveRoom(skipRemoteDelete = false) {
    if (state.pendingDamageTimer) {
        clearTimeout(state.pendingDamageTimer);
        state.pendingDamageTimer = null;
    }
    try {
        localStorage.removeItem('shinobi_sessao');
        sessionStorage.removeItem('shinobi_sessao');
        const url = new URL(window.location.href);
        url.searchParams.delete('sala');
        window.history.replaceState({}, '', url);
    } catch (e) {}

    stopRoomListeners();

    if (state.currentRoomCode && !skipRemoteDelete) {
        if (isCloudReady()) {
            try {
                if (state.isMasterRole) {
                    await updateDoc(roomDocRef(state.currentRoomCode), { masterUid: null });
                } else {
                    const playerRef = doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', `${state.currentRoomCode}_${state.currentUser.uid}`);
                    await deleteDoc(playerRef);
                }
            } catch (e) {}
        } else {
            const store = readStore();
            if (state.isMasterRole && store.rooms[state.currentRoomCode]) {
                store.rooms[state.currentRoomCode].masterUid = null;
            }
            delete store.players[`${state.currentRoomCode}_${state.currentUser.uid}`];
            writeStore(store);
            broadcastRoomUpdate(state.currentRoomCode);
        }
    }

    state.currentRoomCode = null;
    state.currentRoomMeta = null;
    state.currentRoomPlayers = [];
    state.currentRoomRolls = [];
    state.isMasterRole = false;
    state.activeRollTechniques = [];
    switchToLobbyView();
}

export async function enterRoom(isCreating) {
    if (state.authReadyPromise) await state.authReadyPromise;
    if (!useCloudSync) {
        showToast('Sem conexão com o Firebase. Veja o aviso na tela inicial.', 'error');
        return;
    }

    const chk = document.getElementById('chk-is-master');
    const wantsMaster = !!(chk && chk.checked);
    let roomCode = '';

    if (isCreating) {
        roomCode = generateRoomCode();
        state.isMasterRole = wantsMaster;
    } else {
        roomCode = document.getElementById('invite-code-input').value.trim().toUpperCase();
        if (roomCode.length < 4) {
            showToast('Digite um código de sala válido.', 'error');
            return;
        }
        state.isMasterRole = wantsMaster;
    }

    let ficha = null;
    if (!isCreating && !state.isMasterRole && document.getElementById('chk-have-char').checked) {
        ficha = parseFicha(document.getElementById('ficha-input').value);
        if (!ficha) {
            showToast('Ficha inválida. Cole o código completo ou escolha o arquivo.', 'error');
            return;
        }
    }

    let playerRecord = null;
    if (!state.isMasterRole) {
        const level = state.selectedLevel || 4;
        const lineages = Array.isArray(state.selectedLineages) ? [...state.selectedLineages] : [];
        const allowCombo = Boolean(state.allowLineageCombo);
        const aptitudes = Array.isArray(state.selectedAptitudes) ? [...state.selectedAptitudes] : [];
        const currentSkills = { ...createDefaultSkills(), ...(state.skills || {}) };
        const maxSkillPts = getSkillPointsForLevel(level);
        const skillCap = getSkillCapForLevel(level);
        const usedSkills = getUsedSkillPoints(currentSkills);
        const effectPrune = prunePowerEffectChoices(
            state.powerEffectChoices || {},
            state.characterPowers || {},
            aptitudes
        );

        if (!ficha) {
            const linCheck = validateLineageSelection(lineages, allowCombo);
            if (!(linCheck && (linCheck.valid ?? linCheck.ok))) {
                showToast(linCheck?.reason || linCheck?.message || 'Seleção de Clã / Hijutsu inválida.', 'error');
                return;
            }

            const powerCaps = linCheck.powerCaps || {};
            for (const [pwrId, lvl] of Object.entries(state.characterPowers || {})) {
                if (!lvl) continue;
                const pwrDef = getPowerById(pwrId);
                if (!pwrDef) continue;
                if (!isPowerAvailableForLineages(pwrDef, lineages, allowCombo)) {
                    showToast(`O poder "${pwrDef.name}" não está disponível para o Clã/Hijutsu selecionado.`, 'error');
                    return;
                }
                const specialCap = powerCaps[pwrId];
                if (typeof specialCap === 'number' && lvl > specialCap) {
                    showToast(`"${pwrDef.name}" está limitado ao Nv. ${specialCap} quando combinado com Clã ou outro Hijutsu.`, 'error');
                    return;
                }
            }

            if (effectPrune.removed.length > 0) {
                showToast(`Há escolhas de efeito inválidas nos poderes (${effectPrune.removed.map(r => r.name || r.effectId).join(', ')}).`, 'error');
                return;
            }

            const missingMin = getAttributesBelowMinimum(state.characterAttributes, level);
            if (missingMin.length > 0) {
                const minAttr = getMinAttributeForLevel(level);
                showToast(`No NC ${level}, todos os atributos precisam ter no mínimo ${minAttr} antes de entrar na mesa.`, 'error');
                return;
            }

            if (!getCombatSkillTransferStats(state.combatSkills).isValid) {
                showToast('Finalize a distribuição das Habilidades de Combate (12/12) antes de entrar na mesa.', 'error');
                return;
            }

            if (usedSkills > maxSkillPts) {
                showToast(`Pontos de Perícia excedidos (${usedSkills}/${maxSkillPts}).`, 'error');
                return;
            }

            for (const s of SKILL_DEFS) {
                const val = currentSkills[s.key] || 0;
                if (val > skillCap) {
                    showToast(`A perícia "${s.label}" excede o limite máximo de ${skillCap} ponto(s) no NC ${level}.`, 'error');
                    return;
                }
                if (val > 0) {
                    const invCheck = canInvestInSkill(s.key, aptitudes);
                    if (!invCheck.ok) {
                        showToast(`Perícia "${s.label}": ${invCheck.reason}`, 'error');
                        return;
                    }
                }
            }

            const checkedApts = [];
            for (const item of aptitudes) {
                const aptId = typeof item === 'string' ? item : item?.id;
                const aptDef = getAptitudeById(aptId);
                if (!aptDef) continue;
                const reqCheck = checkAptitudePrerequisites(aptDef, {
                    attributes: state.characterAttributes,
                    combatSkills: state.combatSkills,
                    powers: state.characterPowers,
                    lineages,
                    allowLineageCombo: allowCombo,
                    ownedAptitudes: checkedApts
                });
                const ok = Boolean(reqCheck && (reqCheck.ok ?? reqCheck.valid ?? reqCheck.met ?? reqCheck.passed));
                if (!ok) {
                    showToast(`Aptidão "${aptDef.name}" inválida: ${reqCheck?.reason || reqCheck?.message || 'pré-requisito não atendido.'}`, 'error');
                    return;
                }
                checkedApts.push(item);
            }

            const maxPowerPts = getPowerPointsForLevel(level);
            const usedPowersCheck = getUsedPowerPoints(state.characterPowers);
            const paidCount = Math.max(0, aptitudes.length - FREE_APTITUDES_COUNT);
            if (usedPowersCheck + paidCount * APTITUDE_PP_COST > maxPowerPts) {
                showToast('Pontos de Poder insuficientes para os Poderes e Aptidões extras escolhidos.', 'error');
                return;
            }
        }

        let nameInput = document.getElementById('shinobi-name').value.trim();
        if (!nameInput) nameInput = 'Desconhecido';
        const descriptionInput = (document.getElementById('shinobi-description')?.value || '').trim();
        const pw = getPowerBonuses(state.characterPowers);
        const aptBonus = getAptitudePassiveBonuses(aptitudes);
        const { rank, totalPoints } = getRankAndPointsForLevel(level);
        const usedAttrs = Object.values(state.characterAttributes).reduce((acc, v) => acc + (v || 0), 0);
        const maxPowerPts = getPowerPointsForLevel(level);
        const usedPowers = getUsedPowerPoints(state.characterPowers);
        const aptSummary = getAptitudesSummary(aptitudes, maxPowerPts, usedPowers) || {};
        const paidPP = typeof aptSummary.paidCostPP === 'number'
            ? aptSummary.paidCostPP
            : Math.max(0, aptitudes.length - FREE_APTITUDES_COUNT) * APTITUDE_PP_COST;
        const remainingPP = typeof aptSummary.remainingPP === 'number'
            ? aptSummary.remainingPP
            : Math.max(0, maxPowerPts - usedPowers - paidPP);

        const usedSocial = SOCIAL_ATTR_DEFS.reduce((acc, s) => acc + (state.socialAttributes?.[s.key] || 0), 0);
        const maxHp = calcMaxHp(state.characterAttributes.vigor || 0, level, (pw.hpBonus || 0) + (aptBonus.hpBonus || 0));
        const maxChakra = calcMaxChakra(state.characterAttributes.espirito || 0, aptBonus.cpBonus || 0);
        const pid = `${roomCode}_${state.currentUser.uid}`;

        playerRecord = {
            id: pid,
            uid: state.currentUser.uid,
            roomCode,
            name: nameInput,
            description: descriptionInput,
            village: state.selectedVillage,
            lineages,
            allowLineageCombo: allowCombo,
            aptitudes,
            abilities: [...state.selectedAbilities],
            extraAbilitySlots: 0,
            powers: { ...state.characterPowers },
            powerEffectChoices: effectPrune.choices,
            unspentPowerPoints: Math.max(0, remainingPP),
            rank,
            level,
            unspentAttrPoints: Math.max(0, totalPoints - usedAttrs),
            lockedAttributes: { ...state.characterAttributes },
            attributes: { ...state.characterAttributes },
            combatSkills: { ...createDefaultCombatSkills(), ...state.combatSkills },
            skills: currentSkills,
            lockedSkills: { ...currentSkills },
            unspentSkillPoints: Math.max(0, maxSkillPts - usedSkills),
            socialAttributes: { ...createDefaultSocialAttributes(), ...state.socialAttributes },
            lockedSocialAttributes: { ...createDefaultSocialAttributes(), ...state.socialAttributes },
            unspentSocialPoints: Math.max(0, getSocialPointsForLevel(level) - usedSocial),
            hp: maxHp,
            maxHp,
            chakra: maxChakra,
            maxChakra,
            joinedAt: Date.now()
        };
        if (ficha) {
            Object.assign(playerRecord, ficha);
            applyFicha(ficha);
        }
    }

    if (isCloudReady()) {
        try {
            const roomRef = roomDocRef(roomCode);
            const roomSnap = await getDoc(roomRef);

            if (!roomSnap.exists()) {
                if (!isCreating) {
                    showToast('Sala não encontrada! Verifique o código enviado pelo amigo.', 'error');
                    return;
                }
                await setDoc(roomRef, {
                    code: roomCode,
                    createdAt: Date.now(),
                    masterUid: state.isMasterRole ? state.currentUser.uid : null,
                    ownerUid: state.isMasterRole ? state.currentUser.uid : null,
                    activeChallenge: null
                });
            } else if (wantsMaster) {
                const livre = await runTransaction(fbDb, async (t) => {
                    const sala = (await t.get(roomRef)).data();
                    const dono = sala.ownerUid || sala.masterUid;
                    if (dono && dono !== state.currentUser.uid) return false;
                    t.update(roomRef, { ownerUid: state.currentUser.uid, masterUid: state.currentUser.uid });
                    return true;
                });
                if (!livre) {
                    showToast('Já existe um Mestre nesta mesa. Desmarque a opção e entre como jogador.', 'error');
                    return;
                }
            }

            if (playerRecord) {
                const playerRef = doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerRecord.id);
                const antigo = await getDoc(playerRef);
                if (ficha || !antigo.exists()) await setDoc(playerRef, playerRecord);
                else applyFicha(antigo.data());
            }
        } catch (err) {
            console.error('Erro ao entrar na sala online:', err);
            showToast('Erro de conexão ao entrar na sala.', 'error');
            return;
        }
    } else {
        const store = readStore();
        if (!store.rooms[roomCode]) {
            store.rooms[roomCode] = {
                code: roomCode,
                createdAt: Date.now(),
                masterUid: state.isMasterRole ? state.currentUser.uid : null
            };
        } else if (state.isMasterRole) {
            store.rooms[roomCode].masterUid = state.currentUser.uid;
        }
        if (playerRecord) {
            store.players[playerRecord.id] = playerRecord;
        }
        writeStore(store);
    }

    state.currentRoomCode = roomCode;
    state.currentRoomMeta = null;
    state.enemies = null;
    state.lastTurn = null;
    state.secretRolls = state.isMasterRole ? loadLocal('shinobi_secret_' + roomCode, []) : [];
    state.currentRoomPlayers = playerRecord ? [playerRecord] : [];
    state.currentRoomRolls = [];
    state.activeRollTechniques = [];

    try {
        const url = new URL(window.location.href);
        url.searchParams.set('sala', roomCode);
        window.history.pushState({}, '', url);
    } catch (e) {}

    saveLocal('shinobi_sessao', { code: roomCode, master: state.isMasterRole });
    try {
        sessionStorage.setItem('shinobi_sessao', JSON.stringify({ code: roomCode, master: state.isMasterRole }));
    } catch (e) {}

    renderActiveTechniquesChecklist();
    updateTechniquePreviewUI();
    switchToVTTView();

    if (useCloudSync) {
        startCloudRoomListeners(roomCode, { onKicked: () => leaveRoom(true) });
    } else {
        scheduleRoomRefresh();
        broadcastRoomUpdate(roomCode);
    }

    showToast(
        state.isMasterRole ? `Mesa ${roomCode} aberta no Modo Mestre!` : `Você entrou na mesa ${roomCode}!`,
        'success'
    );
}

export async function restoreSession() {
    let sessao = null;
    try {
        sessao = JSON.parse(sessionStorage.getItem('shinobi_sessao'));
    } catch (e) {}
    sessao = sessao || loadLocal('shinobi_sessao', null);
    const url = new URL(window.location.href);
    if (!sessao || url.searchParams.get('sala') !== sessao.code) return;

    await state.authReadyPromise;
    if (!useCloudSync || state.currentRoomCode) return;

    try {
        const room = await getDoc(roomDocRef(sessao.code));
        if (!room.exists()) return;
        let record = null;
        if (sessao.master) {
            if ((room.data().ownerUid || room.data().masterUid) !== state.currentUser.uid) return;
            await updateDoc(roomDocRef(sessao.code), { masterUid: state.currentUser.uid });
        } else {
            const id = `${sessao.code}_${state.currentUser.uid}`;
            const snap = await getDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', id));
            if (!snap.exists()) return;
            record = { id, ...snap.data() };
        }

        state.isMasterRole = !!sessao.master;
        state.currentRoomCode = sessao.code;
        state.currentRoomMeta = null;
        state.enemies = null;
        state.lastTurn = null;
        state.secretRolls = state.isMasterRole ? loadLocal('shinobi_secret_' + sessao.code, []) : [];
        state.currentRoomPlayers = record ? [record] : [];
        state.currentRoomRolls = [];
        if (record) applyFicha(record);

        renderActiveTechniquesChecklist();
        updateTechniquePreviewUI();
        switchToVTTView();
        startCloudRoomListeners(sessao.code, { onKicked: () => leaveRoom(true) });
    } catch (err) {
        console.error('Erro ao voltar para a mesa:', err);
        showToast('Não consegui voltar para a mesa: ' + (err.code || err.message), 'error');
    }
}

export function kickPlayerFromRoom(playerDocId, targetUid, targetName) {
    if (!state.isMasterRole || !state.currentRoomCode) return;
    showConfirmModal({
        title: 'Remover Jogador da Mesa',
        message: `Deseja remover "${targetName}" desta sala?`,
        confirmLabel: 'Remover Jogador',
        danger: true,
        onConfirm: async () => {
            try {
                if (isCloudReady()) {
                    await deleteDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerDocId));
                    if (state.currentRoomMeta?.initiative?.entries?.[targetUid]) {
                        const entries = { ...state.currentRoomMeta.initiative.entries };
                        delete entries[targetUid];
                        await updateDoc(roomDocRef(state.currentRoomCode), {
                            'initiative.entries': entries,
                            'initiative.turn': state.currentRoomMeta.initiative.turn === targetUid
                                ? null
                                : state.currentRoomMeta.initiative.turn
                        });
                    }
                } else {
                    const store = readStore();
                    delete store.players[playerDocId];
                    writeStore(store);
                    scheduleRoomRefresh();
                    broadcastRoomUpdate(state.currentRoomCode);
                }
                showToast(`${targetName} foi removido da mesa.`, 'master');
            } catch (e) {
                showToast('Erro ao remover jogador: ' + (e.code || e.message), 'error');
            }
        }
    });
}