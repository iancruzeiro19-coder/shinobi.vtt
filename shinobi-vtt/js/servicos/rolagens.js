import {
    appId,
    fbDb,
    isCloudReady,
    roomDocRef,
    doc,
    setDoc,
    updateDoc
} from '../config/firebase.js';
import { getTestTypeBonusAndLabel } from '../dados/regras.js';
import { getPowerBonuses } from '../dados/poderes.js';
import {
    state,
    readStore,
    writeStore,
    scheduleRoomRefresh,
    broadcastRoomUpdate,
    saveLocal,
    getActiveChallenge
} from '../estado/estadoGlobal.js';
import { animateRollOnStage } from '../motor3d/cena3d.js';
import {
    getPlayerSelectedTechniqueDefs,
    getActiveTechniquesSummary,
    getCurrentActionInfo,
    getPoolFormulaString
} from './ficha.js';
import { showToast } from '../ui/notificacoes.js';
import {
    renderActiveTechniquesChecklist,
    updateTechniquePreviewUI,
    updateDiceTrayUI
} from '../ui/mesaUI.js';

export function addDieToTray(sides) {
    if (!state.isMasterRole) {
        showToast('Somente o Mestre define os dados da bandeja.', 'error');
        return;
    }
    const totalDice = Object.values(state.dicePool).reduce((a, b) => a + b, 0);
    if (totalDice >= 12) {
        showToast('Máximo de 12 dados simultâneos.', 'error');
        return;
    }
    state.dicePool[sides] = (state.dicePool[sides] || 0) + 1;
    updateDiceTrayUI();
}

export function removeOneDieFromTray(sides) {
    if (!state.isMasterRole || !state.dicePool[sides]) return;
    state.dicePool[sides]--;
    if (state.dicePool[sides] <= 0) delete state.dicePool[sides];
    updateDiceTrayUI();
}

export function clearDiceTray() {
    if (!state.isMasterRole) return;
    state.dicePool = {};
    updateDiceTrayUI();
}

export async function masterRequestRoll() {
    if (!state.isMasterRole || !state.currentRoomCode) return;
    const targetUid = document.getElementById('master-target-select').value;
    if (targetUid === 'MASTER') {
        showToast('Selecione um jogador no alvo para liberar os dados!', 'error');
        return;
    }
    const orderedSides = Object.keys(state.dicePool).map(Number);
    if (orderedSides.length === 0) {
        showToast('Escolha quais dados o jogador vai rolar na bandeja!', 'error');
        return;
    }

    const targetPlayer = state.currentRoomPlayers.find(p => p.uid === targetUid);
    const dcRaw = document.getElementById('master-dc-input').value.trim();
    const dc = dcRaw ? parseInt(dcRaw, 10) : null;
    const hasRestriction = !isNaN(dc) && dc > 0;
    const formula = getPoolFormulaString(0);

    const testSelect = document.getElementById('master-test-type-select');
    const testType = testSelect ? testSelect.value : 'none';
    const testCheck = getTestTypeBonusAndLabel(
        testType,
        targetPlayer?.attributes || {},
        targetPlayer?.combatSkills || {},
        targetPlayer?.socialAttributes || {},
        targetPlayer?.skills || {}
    );
    const testLabel = testCheck.label;

    if (testCheck.isSkill && testCheck.canTest === false) {
        showToast(
            `${targetPlayer ? targetPlayer.name : 'Este jogador'} não pode testar ${testLabel}: exige treinamento (mín. 1 ponto investido).`,
            'error'
        );
        return;
    }

    const challengeObj = {
        id: 'ch_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        targetUid,
        targetName: targetPlayer ? targetPlayer.name : 'Shinobi',
        dicePool: { ...state.dicePool },
        formula,
        testType,
        testLabel,
        dc: hasRestriction ? dc : null,
        label: hasRestriction
            ? `Dados ${formula} liberados • Tirar ${dc} ou mais`
            : `Dados ${formula} liberados • Sem restrição`,
        fulfilled: false,
        createdAt: Date.now()
    };

    if (isCloudReady()) {
        try {
            await updateDoc(roomDocRef(state.currentRoomCode), {
                activeChallenge: challengeObj
            });
        } catch (e) {}
    } else {
        const store = readStore();
        if (!store.challenges) store.challenges = {};
        store.challenges[state.currentRoomCode] = challengeObj;
        writeStore(store);
        scheduleRoomRefresh();
        broadcastRoomUpdate(state.currentRoomCode);
    }

    showToast(`Teste (${testLabel}) com ${formula} liberado para ${targetPlayer ? targetPlayer.name : 'jogador'}!`, 'master');
}

export async function executePoolRoll(forcedMasterMode = false) {
    if (!state.currentRoomCode) return;
    const orderedSides = Object.keys(state.dicePool).map(Number);
    if (orderedSides.length === 0) return;

    const challenge = getActiveChallenge();
    if (!state.isMasterRole && (!challenge || challenge.targetUid !== state.currentUser.uid)) {
        showToast('Aguarde o Mestre selecionar você e os dados da rolagem!', 'error');
        return;
    }

    let actorName = state.isMasterRole && forcedMasterMode ? 'Mestre da Mesa' : 'Desconhecido';
    let actorVillage = state.isMasterRole && forcedMasterMode ? 'desconhecido' : state.selectedVillage;
    let actorUid = state.currentUser.uid;
    let attrBonus = 0;
    let attrLabel = '';
    let autoBonus = 0;
    let techLabel = '';

    if (state.isMasterRole && forcedMasterMode) {
        const targetUid = document.getElementById('master-target-select').value;
        if (targetUid !== 'MASTER') {
            const tp = state.currentRoomPlayers.find(p => p.uid === targetUid);
            if (tp) {
                actorName = `${tp.name} (via Mestre)`;
                actorVillage = tp.village || 'konoha';
                actorUid = tp.uid;

                const testSelect = document.getElementById('master-test-type-select');
                const testType = testSelect ? testSelect.value : 'none';
                if (testType !== 'none') {
                    const res = getTestTypeBonusAndLabel(
                        testType,
                        tp.attributes || {},
                        tp.combatSkills || {},
                        tp.socialAttributes || {},
                        tp.skills || {}
                    );
                    if (res.isSkill && res.canTest === false) {
                        showToast(`${tp.name} não pode testar ${res.label}: exige treinamento.`, 'error');
                        return;
                    }
                    attrBonus = res.bonus;
                    attrLabel = `Teste de ${res.label} (+${attrBonus})`;
                }
            }
        }
    } else {
        const myPlayer = state.currentRoomPlayers.find(p => p.uid === state.currentUser.uid);
        const activeAttrs = (myPlayer && myPlayer.attributes) ? myPlayer.attributes : state.characterAttributes;
        const activeCombatSkills = (myPlayer && myPlayer.combatSkills) ? myPlayer.combatSkills : state.combatSkills;
        const activeSocial = (myPlayer && myPlayer.socialAttributes) ? myPlayer.socialAttributes : state.socialAttributes;
        const activeSkills = (myPlayer && myPlayer.skills) ? myPlayer.skills : state.skills;
        actorName = myPlayer ? myPlayer.name : (document.getElementById('shinobi-name').value.trim() || 'Desconhecido');

        const testType = (challenge && challenge.targetUid === state.currentUser.uid) ? (challenge.testType || 'none') : 'none';
        if (testType !== 'none') {
            const res = getTestTypeBonusAndLabel(testType, activeAttrs, activeCombatSkills, activeSocial, activeSkills);
            if (res.isSkill && res.canTest === false) {
                showToast(res.reason || `Você não possui treinamento em ${res.label}.`, 'error');
                return;
            }
            attrBonus = res.bonus;
            attrLabel = `Teste de ${res.label} (+${attrBonus})`;
        }

        const pw = getPowerBonuses(myPlayer?.powers || state.characterPowers);
        const techSum = getActiveTechniquesSummary(myPlayer);

        // Verifica incompatibilidade pela natureza mecânica real (mesmo se manual)
        const myDefs = getPlayerSelectedTechniqueDefs(myPlayer);
        const mechTypes = state.activeRollTechniques.map(
            lbl => myDefs.find(d => d.label === lbl)?.tech?.mechanicalType || 'especial'
        );
        if (mechTypes.includes('cura') && mechTypes.includes('dano')) {
            showToast('Escolha cura OU ataque, não os dois na mesma rolagem.', 'error');
            return;
        }

        if (myPlayer && techSum.cpCost > (myPlayer.chakra || 0)) {
            showToast(`Chakra insuficiente! Necessário ${techSum.cpCost} CP (você tem ${myPlayer.chakra || 0} CP).`, 'error');
            return;
        }

        autoBonus = pw.atkBonus + techSum.rollBonus + techSum.dmgBonus;
        if (techSum.names.length > 0) techLabel = techSum.names.join(' + ');

        if (myPlayer && (techSum.cpCost > 0 || techSum.hpBonus > 0)) {
            const newChakra = Math.max(0, (myPlayer.chakra || 0) - techSum.cpCost);
            const newMaxHp = (myPlayer.maxHp || 10) + techSum.hpBonus;
            const newHp = Math.min(newMaxHp, (myPlayer.hp || 0) + techSum.hpBonus);

            if (isCloudReady()) {
                try {
                    await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', myPlayer.id), {
                        chakra: newChakra,
                        maxHp: newMaxHp,
                        hp: newHp
                    });
                } catch (e) {}
            } else {
                const storeTmp = readStore();
                const pRec = storeTmp.players[myPlayer.id];
                if (pRec) {
                    pRec.chakra = newChakra;
                    pRec.maxHp = newMaxHp;
                    pRec.hp = newHp;
                    writeStore(storeTmp);
                }
            }
        }
    }

    const totalModifier = (state.isMasterRole ? state.selectedExtraBonus : 0) + attrBonus + autoBonus;
    const diceDetails = [];
    const groupedStrings = [];
    let sum = 0;

    orderedSides.sort((a, b) => a - b).forEach(sides => {
        const count = state.dicePool[sides];
        const vals = [];
        for (let i = 0; i < count; i++) {
            const v = Math.floor(Math.random() * sides) + 1;
            vals.push(v);
            diceDetails.push({ sides, value: v });
            sum += v;
        }
        groupedStrings.push(`d${sides}: [${vals.join(', ')}]`);
    });

    const total = sum + totalModifier;
    const formula = getPoolFormulaString(totalModifier);

    let dc = null;
    let dcPassed = null;
    if (state.isMasterRole) {
        const dcVal = parseInt(document.getElementById('master-dc-input').value, 10);
        if (!isNaN(dcVal) && dcVal > 0) {
            dc = dcVal;
            dcPassed = total >= dc;
        }
    } else if (challenge && challenge.targetUid === state.currentUser.uid && challenge.dc) {
        dc = challenge.dc;
        dcPassed = total >= dc;
    }

    const jutsuInput = !state.isMasterRole ? document.getElementById('jutsu-input').value.trim() : '';
    const actionText = [jutsuInput, techLabel, attrLabel].filter(Boolean).join(' • ');

    const rollId = 'roll_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const rollPayload = {
        id: rollId,
        roomCode: state.currentRoomCode,
        uid: actorUid,
        playerName: actorName,
        village: actorVillage,
        jutsu: actionText,
        formula,
        diceDetails,
        breakdownText: groupedStrings.join(' | '),
        modifier: totalModifier,
        total,
        dc,
        dcPassed,
        timestamp: Date.now()
    };

    const attackSelect = document.getElementById(state.isMasterRole ? 'attack-master' : 'attack-npc');
    const [kind, targetId] = (attackSelect.value || '').split(':');
    if (targetId) {
        const actionInfo = state.isMasterRole
            ? { autoApplyEffect: document.getElementById('attack-effect').value, hasManual: false, mechanicalType: document.getElementById('attack-effect').value }
            : getCurrentActionInfo();
        const effect = actionInfo.autoApplyEffect;
        const amount = dcPassed === false ? 0 : Math.max(0, total);
        const targetName = attackSelect.selectedOptions[0].dataset.name;
        if (kind === 'npc') rollPayload.npcTarget = targetId;
        else rollPayload.playerTarget = targetId;
        rollPayload.heal = effect === 'cura';
        rollPayload.damage = effect === 'suporte' ? 0 : amount;

        let resultado = '';
        if (actionInfo.hasManual && effect === 'suporte') {
            resultado = `📋 ${actionInfo.mechanicalType} em ${targetName} (resolução manual)`;
        } else if (effect === 'suporte') {
            resultado = `✨ em ${targetName}`;
        } else if (!amount) {
            resultado = `Falhou em ${targetName}`;
        } else if (effect === 'cura') {
            resultado = `💚 ${targetName}: +${amount} HP`;
        } else {
            resultado = `⚔️ ${targetName}: -${amount} HP`;
        }
        rollPayload.jutsu = [rollPayload.jutsu, resultado].filter(Boolean).join(' • ');
        attackSelect.value = '';
    }

    if (state.isMasterRole && document.getElementById('chk-secret-roll').checked) {
        rollPayload.secret = true;
        state.secretRolls = [rollPayload, ...state.secretRolls].slice(0, 50);
        saveLocal('shinobi_secret_' + state.currentRoomCode, state.secretRolls);
        state.animatedRollIds.add(rollId);
        animateRollOnStage(rollPayload);
        scheduleRoomRefresh();
        return;
    }

    state.animatedRollIds.add(rollId);
    animateRollOnStage(rollPayload);

    if (!state.isMasterRole) {
        state.activeRollTechniques = [];
        renderActiveTechniquesChecklist();
        updateTechniquePreviewUI();
    }

    if (isCloudReady()) {
        try {
            await setDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_rolls', rollId), rollPayload);
            if (!state.isMasterRole && challenge && challenge.targetUid === state.currentUser.uid) {
                await updateDoc(roomDocRef(state.currentRoomCode), {
                    activeChallenge: { ...challenge, fulfilled: true }
                });
            }
        } catch (e) {}
        state.dicePool = state.isMasterRole ? state.dicePool : {};
        state.appliedChallengeId = null;
    } else {
        const store = readStore();
        store.rolls = store.rolls || [];
        store.rolls.unshift(rollPayload);
        if (!state.isMasterRole && store.challenges && store.challenges[state.currentRoomCode] && store.challenges[state.currentRoomCode].targetUid === state.currentUser.uid) {
            store.challenges[state.currentRoomCode].fulfilled = true;
        }
        writeStore(store);
        state.dicePool = state.isMasterRole ? state.dicePool : {};
        state.appliedChallengeId = null;
        scheduleRoomRefresh();
        broadcastRoomUpdate(state.currentRoomCode);
    }
}