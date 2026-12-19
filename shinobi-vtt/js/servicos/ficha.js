import { VILLAGES } from '../dados/vilas.js';
import {
    ATTRIBUTE_DEFS,
    COMBAT_SKILL_DEFS,
    COMBAT_SKILL_BASE_DEFAULT,
    SOCIAL_ATTR_DEFS,
    createDefaultCombatSkills,
    createDefaultSocialAttributes,
    getCombatSkillTransferStats,
    getSocialCapForLevel,
    getSocialPointsForLevel,
    getPowerLimitForLevel,
    calcMaxHp,
    calcMaxChakra,
    getRankAndPointsForLevel
} from '../dados/regras.js';
import {
    SKILL_DEFS,
    createDefaultSkills,
    getSkillPointsForLevel,
    getSkillCapForLevel,
    getUsedSkillPoints,
    canInvestInSkill
} from '../dados/pericias.js';
import { getLineageById, validateLineageSelection } from '../dados/linhagens.js';
import {
    COMMON_POWERS,
    isPowerAvailableForLineages,
    getEffectivePowerCap,
    getPowerBonuses
} from '../dados/poderes.js';
import { prunePowerEffectChoices } from '../dados/efeitosPoderes.js';
import { getAptitudeById, getAptitudePassiveBonuses } from '../dados/aptidoes.js';
import { findTechniqueByLabel } from '../dados/tecnicas.js';
import { state, clampNum } from '../estado/estadoGlobal.js';
import { showToast } from '../ui/notificacoes.js';

export const FICHA_CAMPOS = [
    'name', 'description', 'village',
    'lineages', 'allowLineageCombo', 'aptitudes',
    'abilities', 'extraAbilitySlots',
    'powers', 'powerEffectChoices', 'unspentPowerPoints',
    'rank', 'level', 'unspentAttrPoints',
    'lockedAttributes', 'attributes', 'combatSkills',
    'skills', 'lockedSkills', 'unspentSkillPoints',
    'socialAttributes', 'lockedSocialAttributes', 'unspentSocialPoints',
    'hp', 'maxHp', 'chakra', 'maxChakra'
];

export function fichaTexto(p) {
    const out = { tipo: 'ficha-shinobi' };
    FICHA_CAMPOS.forEach(k => {
        out[k] = k === 'powerEffectChoices' ? (p[k] || {}) : p[k];
    });
    return JSON.stringify(out);
}

export function parseFicha(text) {
    try {
        const f = JSON.parse(String(text).trim());
        if (f.tipo !== 'ficha-shinobi') return null;
        const level = clampNum(f.level, 4, 20, 4);
        const powerCap = getPowerLimitForLevel(level);
        const attrs = src => Object.fromEntries(
            ATTRIBUTE_DEFS.map(a => [a.key, clampNum(src?.[a.key], 0, 30, 0)])
        );
        const parsedAttrs = attrs(f.attributes);
        const parsedCombatSkills = Object.fromEntries(
            COMBAT_SKILL_DEFS.map(s => [
                s.key,
                clampNum(f.combatSkills?.[s.key], 1, 5, COMBAT_SKILL_BASE_DEFAULT)
            ])
        );
        const safeCombatSkills = getCombatSkillTransferStats(parsedCombatSkills).isValid
            ? parsedCombatSkills
            : createDefaultCombatSkills();

        const socialCap = getSocialCapForLevel(level);
        const socialTotal = getSocialPointsForLevel(level);
        const parsedSocial = Object.fromEntries(
            SOCIAL_ATTR_DEFS.map(s => [
                s.key,
                clampNum(f.socialAttributes?.[s.key], 0, socialCap, 0)
            ])
        );
        const usedSocial = SOCIAL_ATTR_DEFS.reduce((acc, s) => acc + parsedSocial[s.key], 0);
        const safeSocial = usedSocial <= socialTotal ? parsedSocial : createDefaultSocialAttributes();
        const safeUsedSocial = SOCIAL_ATTR_DEFS.reduce((acc, s) => acc + safeSocial[s.key], 0);

        const allowLineageCombo = Boolean(f.allowLineageCombo);
        const parsedLineages = (Array.isArray(f.lineages) ? f.lineages : [])
            .map(id => String(id))
            .filter(id => {
                const def = getLineageById(id);
                return Boolean(def && def.id !== 'nenhum');
            });
        const linCheck = validateLineageSelection(parsedLineages, allowLineageCombo);
        const safeLineages = (linCheck && (linCheck.valid ?? linCheck.ok))
            ? linCheck.normalized
            : (linCheck?.normalized || []);

        const parsedAptitudes = (Array.isArray(f.aptitudes) ? f.aptitudes : [])
            .map(item => (typeof item === 'string' ? item : item?.id))
            .filter(id => Boolean(id && getAptitudeById(id)));

        const skillCap = getSkillCapForLevel(level);
        const skillTotal = getSkillPointsForLevel(level);
        const parsedSkills = Object.fromEntries(
            SKILL_DEFS.map(s => {
                const rawVal = clampNum(f.skills?.[s.key], 0, skillCap, 0);
                return [s.key, canInvestInSkill(s.key, parsedAptitudes).ok ? rawVal : 0];
            })
        );
        const usedSkills = getUsedSkillPoints(parsedSkills);
        const safeSkills = usedSkills <= skillTotal ? parsedSkills : createDefaultSkills();
        const safeUsedSkills = getUsedSkillPoints(safeSkills);

        const parsedPowers = Object.fromEntries(
            COMMON_POWERS
                .filter(p => f.powers?.[p.id] && isPowerAvailableForLineages(p, safeLineages, allowLineageCombo))
                .map(p => {
                    const effCap = getEffectivePowerCap(p.id, powerCap, safeLineages, allowLineageCombo);
                    return [p.id, clampNum(f.powers[p.id], 0, effCap, 0)];
                })
                .filter(([, lvl]) => lvl > 0)
        );

        const { choices: safePowerEffectChoices } = prunePowerEffectChoices(
            f.powerEffectChoices && typeof f.powerEffectChoices === 'object' ? f.powerEffectChoices : {},
            parsedPowers,
            parsedAptitudes
        );

        const pwBonus = getPowerBonuses(parsedPowers);
        const aptBonus = getAptitudePassiveBonuses(parsedAptitudes);
        const calcHp = calcMaxHp(parsedAttrs.vigor, level, (pwBonus.hpBonus || 0) + (aptBonus.hpBonus || 0));
        const calcCp = calcMaxChakra(parsedAttrs.espirito, aptBonus.cpBonus || 0);

        const maxHp = f.maxHp ? clampNum(f.maxHp, 1, 9999, calcHp) : calcHp;
        const maxChakra = f.maxChakra ? clampNum(f.maxChakra, 0, 9999, calcCp) : calcCp;

        return {
            name: String(f.name || 'Desconhecido').slice(0, 24),
            description: String(f.description || '').slice(0, 240),
            village: VILLAGES.some(v => v.id === f.village) ? f.village : 'konoha',
            lineages: safeLineages,
            allowLineageCombo,
            aptitudes: parsedAptitudes,
            abilities: (Array.isArray(f.abilities) ? f.abilities : []).slice(0, 60).map(x => String(x).slice(0, 100)),
            extraAbilitySlots: clampNum(f.extraAbilitySlots, 0, 20, 0),
            powers: parsedPowers,
            powerEffectChoices: safePowerEffectChoices,
            unspentPowerPoints: clampNum(f.unspentPowerPoints, 0, 80, 0),
            level,
            rank: getRankAndPointsForLevel(level).rank,
            unspentAttrPoints: clampNum(f.unspentAttrPoints, 0, 108, 0),
            attributes: parsedAttrs,
            lockedAttributes: attrs(f.lockedAttributes || f.attributes),
            combatSkills: safeCombatSkills,
            skills: safeSkills,
            lockedSkills: { ...safeSkills },
            unspentSkillPoints: f.unspentSkillPoints !== undefined
                ? clampNum(f.unspentSkillPoints, 0, skillTotal, 0)
                : Math.max(0, skillTotal - safeUsedSkills),
            socialAttributes: safeSocial,
            lockedSocialAttributes: { ...safeSocial },
            unspentSocialPoints: f.unspentSocialPoints !== undefined
                ? clampNum(f.unspentSocialPoints, 0, socialTotal, 0)
                : Math.max(0, socialTotal - safeUsedSocial),
            maxHp,
            hp: clampNum(f.hp, 0, maxHp, maxHp),
            maxChakra,
            chakra: clampNum(f.chakra, 0, maxChakra, maxChakra)
        };
    } catch (e) {
        return null;
    }
}

export function myRecord() {
    return state.currentRoomPlayers.find(p => p.uid === state.currentUser.uid);
}

export function exportSheet() {
    const p = myRecord();
    if (!p) return;
    const text = fichaTexto(p);
    navigator.clipboard?.writeText(text).catch(() => {});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = `ficha-${p.name.replace(/[^\p{L}\p{N}]+/gu, '-') || 'ninja'}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast('Ficha copiada e baixada. Guarde esse arquivo!', 'success');
}

export function getPlayerSelectedTechniqueDefs(playerRecord) {
    const list = Array.isArray(playerRecord?.abilities) ? playerRecord.abilities : state.selectedAbilities;
    const ctx = {
        powers: playerRecord?.powers || state.characterPowers || {},
        powerEffectChoices: playerRecord?.powerEffectChoices || state.powerEffectChoices || {},
        aptitudes: playerRecord?.aptitudes || state.selectedAptitudes || [],
        lineages: playerRecord?.lineages || state.selectedLineages || []
    };
    return list.map(label => ({
        label,
        tech: findTechniqueByLabel(label, ctx)
    }));
}

export function getActiveTechniquesSummary(playerRecord) {
    let cpCost = 0;
    let rollBonus = 0;
    let dmgBonus = 0;
    let hpBonus = 0;
    const names = [];
    const myDefs = getPlayerSelectedTechniqueDefs(playerRecord);

    state.activeRollTechniques.forEach(label => {
        const found = myDefs.find(item => item.label === label);
        if (found && found.tech) {
            const t = found.tech;
            if (t.automation) {
                const tCost = t.automation.cpCost || 0;
                cpCost += tCost;
                rollBonus += t.automation.rollBonus || 0;
                dmgBonus += t.automation.dmgBonus || 0;
                hpBonus += t.automation.hpBonus || 0;
                names.push(`${t.name} (${tCost} CP)`);
            } else {
                const mType = t.mechanicalType && t.mechanicalType !== 'especial'
                    ? `${t.mechanicalType} • regra manual`
                    : 'regra manual';
                names.push(`${t.name} (${mType})`);
            }
        }
    });
    return { cpCost, rollBonus, dmgBonus, hpBonus, names };
}

/**
 * Separa a natureza mecânica real da técnica (mechanicalType)
 * da ação automática permitida na bandeja de dados (autoApplyEffect).
 */
export function getCurrentActionInfo(playerRecord = null) {
    const mine = playerRecord || state.currentRoomPlayers.find(p => p.uid === state.currentUser.uid);
    const myDefs = getPlayerSelectedTechniqueDefs(mine);
    const selectedTechs = state.activeRollTechniques
        .map(lbl => myDefs.find(d => d.label === lbl)?.tech)
        .filter(Boolean);

    if (selectedTechs.length === 0) {
        return { mechanicalType: 'dano', hasManual: false, autoApplyEffect: 'dano' };
    }

    const hasManual = selectedTechs.some(t => !t.automation);
    const types = selectedTechs.map(t => t.mechanicalType || 'especial');

    let mechanicalType = 'especial';
    if (types.includes('cura')) mechanicalType = 'cura';
    else if (types.includes('dano')) mechanicalType = 'dano';
    else if (types.includes('defesa')) mechanicalType = 'defesa';
    else if (types.every(tp => tp === 'suporte')) mechanicalType = 'suporte';

    // Apenas técnicas com automation.applyHp alteram HP automaticamente
    const autoEffects = selectedTechs
        .filter(t => t.automation && t.automation.applyHp)
        .map(t => t.mechanicalType);

    let autoApplyEffect = 'suporte';
    if (autoEffects.includes('cura')) autoApplyEffect = 'cura';
    else if (autoEffects.includes('dano')) autoApplyEffect = 'dano';

    return { mechanicalType, hasManual, autoApplyEffect };
}

/**
 * Mantém compatibilidade com mesaUI.js / rolagens.js atuais:
 * retorna apenas o efeito seguro para aplicação automática de HP.
 * (A natureza real da técnica permanece intacta em `tech.mechanicalType` e `getCurrentActionInfo()`.)
 */
export function currentEffect() {
    return getCurrentActionInfo().autoApplyEffect;
}

export function getPoolFormulaString(totalModifier = 0) {
    const orderedSides = Object.keys(state.dicePool).map(Number).sort((a, b) => a - b);
    if (orderedSides.length === 0) return '1d20';
    const base = orderedSides.map(s => `${state.dicePool[s]}d${s}`).join(' + ');
    if (totalModifier > 0) return `${base} + ${totalModifier}`;
    if (totalModifier < 0) return `${base} - ${Math.abs(totalModifier)}`;
    return base;
}