import {
    appId,
    fbDb,
    useCloudSync,
    isCloudReady,
    doc,
    updateDoc
} from '../config/firebase.js';
import {
    calcMaxHp,
    calcMaxChakra,
    getRankAndPointsForLevel,
    getMaxAttributeCapForLevel,
    getMinAttributeForLevel,
    getAttributesBelowMinimum,
    getPowerLimitForLevel,
    getSocialPointsForLevel,
    getSocialCapForLevel
} from '../dados/regras.js';
import {
    SKILL_DEFS,
    createDefaultSkills,
    getSkillPointsForLevel,
    getSkillCapForLevel,
    canInvestInSkill
} from '../dados/pericias.js';
import {
    getPowerById,
    isPowerAvailableForLineages,
    getEffectivePowerCap,
    getPowerBonuses
} from '../dados/poderes.js';
import { prunePowerEffectChoices } from '../dados/efeitosPoderes.js';
import { getAptitudePassiveBonuses } from '../dados/aptidoes.js';
import {
    state,
    readStore,
    writeStore,
    scheduleRoomRefresh,
    broadcastRoomUpdate
} from '../estado/estadoGlobal.js';
import { showToast } from '../ui/notificacoes.js';

export async function adjustStat(playerDocId, field, delta) {
    if (!state.currentRoomCode || !state.isMasterRole) return;
    const maxField = field === 'hp' ? 'maxHp' : 'maxChakra';

    if (isCloudReady()) {
        const p = state.currentRoomPlayers.find(item => item.id === playerDocId);
        if (!p) return;
        const newVal = Math.max(0, Math.min(p[maxField] || 10, (p[field] || 0) + delta));
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerDocId), {
                [field]: newVal
            });
        } catch (e) {}
        return;
    }

    const store = readStore();
    const p = store.players[playerDocId];
    if (!p) return;
    p[field] = Math.max(0, Math.min(p[maxField] || 10, (p[field] || 0) + delta));
    writeStore(store);
    scheduleRoomRefresh();
    broadcastRoomUpdate(state.currentRoomCode);
}

export async function adjustPlayerLevel(playerDocId, delta) {
    if (!state.isMasterRole || !state.currentRoomCode) return;
    const pSource = useCloudSync
        ? state.currentRoomPlayers.find(item => item.id === playerDocId)
        : readStore().players[playerDocId];
    if (!pSource) return;

    const oldLvl = pSource.level || 4;
    const newLvl = Math.max(4, Math.min(20, oldLvl + delta));
    const diff = newLvl - oldLvl;
    if (diff === 0) return;

    const oldInfo = getRankAndPointsForLevel(oldLvl);
    const newInfo = getRankAndPointsForLevel(newLvl);
    const pointDiff = newInfo.totalPoints - oldInfo.totalPoints;
    const socialDiff = getSocialPointsForLevel(newLvl) - getSocialPointsForLevel(oldLvl);
    const skillDiff = getSkillPointsForLevel(newLvl) - getSkillPointsForLevel(oldLvl);

    let unspentAttrPoints = pSource.unspentAttrPoints || 0;
    let unspentPowerPoints = pSource.unspentPowerPoints || 0;
    const unspentSocialPoints = Math.max(0, (pSource.unspentSocialPoints || 0) + socialDiff);
    const unspentSkillPoints = Math.max(0, (pSource.unspentSkillPoints || 0) + skillDiff);
    const pwBonuses = getPowerBonuses(pSource.powers || {});
    const aptBonuses = getAptitudePassiveBonuses(pSource.aptitudes || []);

    if (pointDiff > 0) {
        unspentAttrPoints += pointDiff;
        unspentPowerPoints += diff * 2;
    } else {
        unspentAttrPoints = Math.max(0, unspentAttrPoints + pointDiff);
        unspentPowerPoints = Math.max(0, unspentPowerPoints + diff * 2);
    }

    const maxHp = calcMaxHp(
        pSource.attributes?.vigor || 0,
        newLvl,
        (pwBonuses.hpBonus || 0) + (aptBonuses.hpBonus || 0)
    );
    const maxChakra = calcMaxChakra(
        pSource.attributes?.espirito || 0,
        aptBonuses.cpBonus || 0
    );
    const hp = Math.min(maxHp, Math.max(0, (pSource.hp || maxHp) + (diff > 0 ? diff * 5 : 0)));
    const chakra = Math.min(maxChakra, Math.max(0, pSource.chakra || maxChakra));

    const updates = {
        level: newLvl,
        rank: newInfo.rank,
        unspentAttrPoints,
        unspentPowerPoints,
        unspentSocialPoints,
        unspentSkillPoints,
        extraAbilitySlots: 0,
        maxHp,
        hp,
        maxChakra,
        chakra
    };

    if (isCloudReady()) {
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerDocId), updates);
        } catch (e) {}
    } else {
        const store = readStore();
        Object.assign(store.players[playerDocId], updates);
        writeStore(store);
        scheduleRoomRefresh();
        broadcastRoomUpdate(state.currentRoomCode);
    }

    const minNew = getMinAttributeForLevel(newLvl);
    const socialTxt = socialDiff > 0 ? `, +${socialDiff} pts sociais` : '';
    const skillTxt = skillDiff > 0 ? `, +${skillDiff} pts perícia` : '';
    showToast(
        diff > 0
            ? `${pSource.name} subiu para Nv. ${newLvl} (${newInfo.rank}) • +${pointDiff} pts atrib. (Mín. ${minNew})${skillTxt}${socialTxt} e +${diff * 2} PP!`
            : `${pSource.name} ajustado para Nv. ${newLvl} (${newInfo.rank})`,
        'master'
    );
}

export async function draftAttributePoint(playerDocId, attrKey, delta) {
    if (!state.currentRoomCode) return;
    const pSource = useCloudSync
        ? state.currentRoomPlayers.find(item => item.id === playerDocId)
        : readStore().players[playerDocId];
    if (!pSource || pSource.uid !== state.currentUser.uid) return;

    const lockedAttributes = pSource.lockedAttributes ? { ...pSource.lockedAttributes } : { ...pSource.attributes };
    const attributes = { ...pSource.attributes };
    let unspentAttrPoints = pSource.unspentAttrPoints || 0;

    const curVal = attributes[attrKey] || 0;
    const minLocked = lockedAttributes[attrKey] !== undefined ? lockedAttributes[attrKey] : curVal;
    const level = pSource.level || 4;
    const minAttr = getMinAttributeForLevel(level);
    const maxCap = getMaxAttributeCapForLevel(level);
    const missingMin = getAttributesBelowMinimum(attributes, level);

    if (delta > 0 && missingMin.length > 0 && curVal >= minAttr) {
        showToast(`No NC ${level}, eleve primeiro todos os atributos ao mínimo ${minAttr}.`, 'error');
        return;
    }

    if (delta > 0 && unspentAttrPoints > 0 && curVal < maxCap) {
        attributes[attrKey] = curVal + 1;
        unspentAttrPoints -= 1;
    } else if (delta < 0 && curVal > minLocked) {
        attributes[attrKey] = curVal - 1;
        unspentAttrPoints += 1;
    } else {
        return;
    }

    if (isCloudReady()) {
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerDocId), {
                attributes,
                lockedAttributes,
                unspentAttrPoints
            });
        } catch (e) {}
    } else {
        const store = readStore();
        store.players[playerDocId].attributes = attributes;
        store.players[playerDocId].lockedAttributes = lockedAttributes;
        store.players[playerDocId].unspentAttrPoints = unspentAttrPoints;
        writeStore(store);
        scheduleRoomRefresh();
        broadcastRoomUpdate(state.currentRoomCode);
    }
}

export async function draftSocialPoint(playerDocId, socialKey, delta) {
    if (!state.currentRoomCode) return;
    const pSource = useCloudSync
        ? state.currentRoomPlayers.find(item => item.id === playerDocId)
        : readStore().players[playerDocId];
    if (!pSource || pSource.uid !== state.currentUser.uid) return;

    const lockedSocialAttributes = pSource.lockedSocialAttributes
        ? { ...pSource.lockedSocialAttributes }
        : { carisma: 0, manipulacao: 0, ...(pSource.socialAttributes || {}) };
    const socialAttributes = { carisma: 0, manipulacao: 0, ...(pSource.socialAttributes || {}) };
    let unspentSocialPoints = pSource.unspentSocialPoints || 0;

    const curVal = socialAttributes[socialKey] || 0;
    const minLocked = lockedSocialAttributes[socialKey] !== undefined ? lockedSocialAttributes[socialKey] : curVal;
    const socialCap = getSocialCapForLevel(pSource.level || 4);

    if (delta > 0 && unspentSocialPoints > 0 && curVal < socialCap) {
        socialAttributes[socialKey] = curVal + 1;
        unspentSocialPoints -= 1;
    } else if (delta < 0 && curVal > minLocked) {
        socialAttributes[socialKey] = curVal - 1;
        unspentSocialPoints += 1;
    } else {
        return;
    }

    if (isCloudReady()) {
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerDocId), {
                socialAttributes,
                lockedSocialAttributes,
                unspentSocialPoints
            });
        } catch (e) {}
    } else {
        const store = readStore();
        store.players[playerDocId].socialAttributes = socialAttributes;
        store.players[playerDocId].lockedSocialAttributes = lockedSocialAttributes;
        store.players[playerDocId].unspentSocialPoints = unspentSocialPoints;
        writeStore(store);
        scheduleRoomRefresh();
        broadcastRoomUpdate(state.currentRoomCode);
    }
}

export async function confirmAttributeUpgrade(playerDocId) {
    if (!state.currentRoomCode) return;
    const pSource = useCloudSync
        ? state.currentRoomPlayers.find(item => item.id === playerDocId)
        : readStore().players[playerDocId];
    if (!pSource || pSource.uid !== state.currentUser.uid) return;

    const lvl = pSource.level || 4;
    const missingMin = getAttributesBelowMinimum(pSource.attributes, lvl);
    if (missingMin.length > 0) {
        const minAttr = getMinAttributeForLevel(lvl);
        showToast(`No NC ${lvl}, todos os atributos precisam estar em pelo menos ${minAttr} para confirmar.`, 'error');
        return;
    }

    const prevLocked = pSource.lockedAttributes || { ...pSource.attributes };
    const vigorGain = Math.max(0, (pSource.attributes.vigor || 0) - (prevLocked.vigor || 0));
    const espiritoGain = Math.max(0, (pSource.attributes.espirito || 0) - (prevLocked.espirito || 0));
    const pwBonuses = getPowerBonuses(pSource.powers || {});
    const aptBonuses = getAptitudePassiveBonuses(pSource.aptitudes || []);

    const newMaxHp = calcMaxHp(
        pSource.attributes.vigor || 0,
        lvl,
        (pwBonuses.hpBonus || 0) + (aptBonuses.hpBonus || 0)
    );
    const newMaxChakra = calcMaxChakra(
        pSource.attributes.espirito || 0,
        aptBonuses.cpBonus || 0
    );
    const hp = Math.min(newMaxHp, Math.max(0, (pSource.hp || 0) + (vigorGain * 3)));
    const chakra = Math.min(newMaxChakra, Math.max(0, (pSource.chakra || 0) + (espiritoGain * 3)));

    const lockedAttributes = { ...pSource.attributes };
    const lockedSocialAttributes = { carisma: 0, manipulacao: 0, ...(pSource.socialAttributes || {}) };
    state.characterAttributes = { ...pSource.attributes };
    state.socialAttributes = { ...lockedSocialAttributes };

    if (isCloudReady()) {
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerDocId), {
                maxHp: newMaxHp,
                hp,
                maxChakra: newMaxChakra,
                chakra,
                lockedAttributes,
                lockedSocialAttributes
            });
        } catch (e) {}
    } else {
        const store = readStore();
        Object.assign(store.players[playerDocId], {
            maxHp: newMaxHp,
            hp,
            maxChakra: newMaxChakra,
            chakra,
            lockedAttributes,
            lockedSocialAttributes
        });
        writeStore(store);
        scheduleRoomRefresh();
        broadcastRoomUpdate(state.currentRoomCode);
    }
    showToast('Atributos confirmados e Vitalidade/Chakra recalculados!', 'success');
}

export async function savePowersAndAbilities(playerRecord, {
    draftPowers,
    draftPowerEffectChoices,
    draftAptitudes,
    draftUnspentPowerPoints,
    draftAbilities
}) {
    const level = playerRecord.level || 4;
    const basePowerCap = getPowerLimitForLevel(level);
    const lineages = Array.isArray(playerRecord.lineages) ? playerRecord.lineages : [];
    const allowCombo = Boolean(playerRecord.allowLineageCombo);
    const prevPowers = playerRecord.powers || {};

    for (const [pwrId, lvl] of Object.entries(draftPowers || {})) {
        if (!lvl) continue;
        const pwrDef = getPowerById(pwrId);
        if (!pwrDef) continue;
        if (!isPowerAvailableForLineages(pwrDef, lineages, allowCombo) && lvl > (prevPowers[pwrId] || 0)) {
            showToast(`O poder "${pwrDef.name}" não está disponível para o Clã/Hijutsu atual.`, 'error');
            return false;
        }
        const effectiveCap = getEffectivePowerCap(pwrId, basePowerCap, lineages, allowCombo);
        if (lvl > effectiveCap && lvl > (prevPowers[pwrId] || 0)) {
            showToast(`"${pwrDef.name}" está limitado ao Nv. ${effectiveCap} quando combinado com Clã ou outro Hijutsu.`, 'error');
            return false;
        }
    }

    const safeAptitudes = Array.isArray(draftAptitudes) ? [...draftAptitudes] : [];
    const { choices: safePowerEffectChoices } = prunePowerEffectChoices(
        draftPowerEffectChoices !== undefined ? draftPowerEffectChoices : (playerRecord.powerEffectChoices || {}),
        draftPowers || {},
        safeAptitudes
    );

    const oldPw = getPowerBonuses(prevPowers);
    const newPw = getPowerBonuses(draftPowers || {});
    const oldApt = getAptitudePassiveBonuses(playerRecord.aptitudes || []);
    const newApt = getAptitudePassiveBonuses(safeAptitudes);

    const hpDiff = ((newPw.hpBonus || 0) + (newApt.hpBonus || 0)) - ((oldPw.hpBonus || 0) + (oldApt.hpBonus || 0));
    const cpDiff = (newApt.cpBonus || 0) - (oldApt.cpBonus || 0);

    const newMaxHp = Math.max(10, (playerRecord.maxHp || 10) + hpDiff);
    const newHp = Math.min(newMaxHp, Math.max(0, (playerRecord.hp || 0) + Math.max(0, hpDiff)));
    const newMaxChakra = Math.max(0, (playerRecord.maxChakra || 0) + cpDiff);
    const newChakra = Math.min(newMaxChakra, Math.max(0, (playerRecord.chakra || 0) + Math.max(0, cpDiff)));

    state.characterPowers = { ...draftPowers };
    state.powerEffectChoices = safePowerEffectChoices;
    state.selectedAptitudes = safeAptitudes;
    state.selectedAbilities = [...draftAbilities];

    const updates = {
        powers: draftPowers,
        powerEffectChoices: safePowerEffectChoices,
        aptitudes: safeAptitudes,
        unspentPowerPoints: draftUnspentPowerPoints,
        abilities: draftAbilities,
        extraAbilitySlots: 0,
        maxHp: newMaxHp,
        hp: newHp,
        maxChakra: newMaxChakra,
        chakra: newChakra
    };

    if (isCloudReady()) {
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerRecord.id), updates);
        } catch (e) {}
    } else {
        const store = readStore();
        if (store.players[playerRecord.id]) {
            Object.assign(store.players[playerRecord.id], updates);
            writeStore(store);
            broadcastRoomUpdate(state.currentRoomCode);
        }
    }

    scheduleRoomRefresh();
    showToast('Poderes, efeitos, aptidões e atalhos atualizados!', 'success');
    return true;
}

export async function savePlayerSkills(playerRecord, { draftSkills, draftUnspentSkillPoints }) {
    const level = playerRecord.level || 4;
    const cap = getSkillCapForLevel(level);
    const apts = playerRecord.aptitudes || [];
    const safeSkills = createDefaultSkills();

    for (const s of SKILL_DEFS) {
        const val = Math.max(0, Math.min(cap, draftSkills?.[s.key] || 0));
        safeSkills[s.key] = (val > 0 && canInvestInSkill(s.key, apts).ok) ? val : 0;
    }

    state.skills = { ...safeSkills };

    const updates = {
        skills: safeSkills,
        lockedSkills: { ...safeSkills },
        unspentSkillPoints: Math.max(0, draftUnspentSkillPoints || 0)
    };

    if (isCloudReady()) {
        try {
            await updateDoc(doc(fbDb, 'artifacts', appId, 'public', 'data', 'vtt_players', playerRecord.id), updates);
        } catch (e) {}
    } else {
        const store = readStore();
        if (store.players[playerRecord.id]) {
            Object.assign(store.players[playerRecord.id], updates);
            writeStore(store);
            broadcastRoomUpdate(state.currentRoomCode);
        }
    }

    scheduleRoomRefresh();
    showToast('Perícias atualizadas!', 'success');
}