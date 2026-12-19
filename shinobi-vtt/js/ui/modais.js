import { VILLAGES } from '../dados/vilas.js';
import {
    ATTRIBUTE_DEFS,
    COMBAT_SKILL_DEFS,
    COMBAT_SKILL_BASE_DEFAULT,
    SOCIAL_ATTR_DEFS,
    getCombatSkillFinal,
    getSocialCapForLevel,
    getPowerLimitForLevel,
    getRankAndPointsForLevel
} from '../dados/regras.js';
import {
    SKILL_DEFS,
    getSkillCapForLevel,
    getSkillBaseLevel,
    getSkillInvested,
    getSkillFinalLevel,
    canInvestInSkill
} from '../dados/pericias.js';
import {
    getLineageById,
    getLineageClassificationLabel,
    validateLineageSelection
} from '../dados/linhagens.js';
import { COMMON_POWERS, getAvailablePowers } from '../dados/poderes.js';
import {
    FREE_APTITUDES_COUNT,
    APTITUDE_PP_COST,
    APTITUDE_DEFS,
    getAptitudeById,
    isGeninNC4Reachable,
    checkAptitudePrerequisites
} from '../dados/aptidoes.js';
import {
    getPowerProgressionRule,
    getMaxEffectChoicesForPower,
    getEffectsForPower,
    getPowerEffectById,
    getAutoTechniquesForPower,
    checkEffectChoiceEligibility,
    prunePowerEffectChoices,
    buildEffectChoiceKey
} from '../dados/efeitosPoderes.js';
import {
    getUnlockedTechniques,
    getTechniqueShortcutKey
} from '../dados/tecnicas.js';
import { state } from '../estado/estadoGlobal.js';
import { savePowersAndAbilities, savePlayerSkills } from '../servicos/personagem.js';
import { escapeHTML, showToast } from './notificacoes.js';

const MECHANICAL_TYPE_LABELS = {
    dano: 'Dano',
    cura: 'Cura',
    defesa: 'Defesa',
    suporte: 'Suporte',
    especial: 'Especial'
};

let initialPowers = {};
let draftPowers = {};
let draftPowerEffectChoices = {};
let initialPowerEffectChoiceKeys = new Set();
let modalEditingEffectKey = null;

let initialAptitudesCount = 0;
let draftAptitudes = [];
let draftUnspentPowerPoints = 0;
let draftAbilities = [];

let initialLockedSkills = {};
let draftSkills = {};
let draftUnspentSkillPoints = 0;

function getAptItemId(item) {
    return typeof item === 'string' ? item : item?.id;
}

function isCheckOk(check) {
    if (typeof check === 'boolean') return check;
    return Boolean(check && (check.ok ?? check.valid ?? check.met ?? check.passed ?? check.allowed));
}

function clonePowerEffectChoices(source) {
    const out = {};
    if (!source || typeof source !== 'object') return out;
    Object.entries(source).forEach(([powerId, list]) => {
        if (!Array.isArray(list) || !list.length) return;
        out[powerId] = list
            .filter(item => item && typeof item === 'object' && item.id && item.effectId)
            .map(item => ({
                id: String(item.id),
                effectId: String(item.effectId),
                acquiredAtLevel: Number(item.acquiredAtLevel) || 1,
                customName: typeof item.customName === 'string' ? item.customName : '',
                flavorText: typeof item.flavorText === 'string' ? item.flavorText : ''
            }));
    });
    return out;
}

function buildInitialEffectChoiceKeys(choices) {
    const set = new Set();
    Object.entries(choices || {}).forEach(([powerId, list]) => {
        if (!Array.isArray(list)) return;
        list.forEach(choice => {
            if (choice?.id) set.add(buildEffectChoiceKey(powerId, choice.id));
        });
    });
    return set;
}

function generateChoiceId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `eff_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `eff_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getLineageBadgeLabel(lin) {
    if (!lin) return '';
    const input = lin.classification || lin;
    return String(getLineageClassificationLabel(input) || lin.classification || '');
}

function getMechanicalTypeLabel(type) {
    const key = String(type || '').toLowerCase();
    return MECHANICAL_TYPE_LABELS[key] || (type ? String(type) : 'Especial');
}

function getAutomationTag(item) {
    const auto = item?.automation;
    if (!auto) {
        return {
            label: 'Manual',
            color: '#fde68a',
            bg: 'rgba(245,158,11,0.14)',
            border: 'rgba(245,158,11,0.38)'
        };
    }
    const cp = Number(auto.cpCost ?? item?.cpCost ?? 0);
    const applyHp = Boolean(auto.applyHp);
    if (cp > 0 && !applyHp) {
        return {
            label: `${cp} CP + manual`,
            color: '#fdba74',
            bg: 'rgba(249,115,22,0.14)',
            border: 'rgba(249,115,22,0.38)'
        };
    }
    if (cp > 0) {
        return {
            label: `${cp} CP`,
            color: '#c084fc',
            bg: 'rgba(168,85,247,0.16)',
            border: 'rgba(168,85,247,0.38)'
        };
    }
    return {
        label: 'Auto (0 CP)',
        color: '#6ee7b7',
        bg: 'rgba(16,185,129,0.14)',
        border: 'rgba(16,185,129,0.38)'
    };
}

function formatRuleDetails(effDef) {
    if (!effDef) return '';
    const parts = [];
    if (effDef.costText) parts.push(`Custo: ${effDef.costText}`);
    if (effDef.rangeText) parts.push(`Alcance: ${effDef.rangeText}`);
    if (effDef.durationText) parts.push(`Duração: ${effDef.durationText}`);
    if (effDef.damageText) parts.push(`Dano: ${effDef.damageText}`);
    return parts.join(' • ');
}

function getEffectiveCapForPower(powerId, baseCap, lineages, allowCombo) {
    const validation = validateLineageSelection(lineages, allowCombo);
    const lineageCap = validation?.powerCaps?.[powerId];
    if (typeof lineageCap === 'number') {
        return Math.min(baseCap, lineageCap);
    }
    return baseCap;
}

function buildModalPrereqCtx(p, aptsList) {
    const allowCombo = Boolean(p.allowLineageCombo);
    return {
        attrs: p.attributes || {},
        attributes: p.attributes || {},
        combat: p.combatSkills || {},
        combatSkills: p.combatSkills || {},
        powers: draftPowers,
        powerEffectChoices: draftPowerEffectChoices,
        lineages: Array.isArray(p.lineages) ? p.lineages : [],
        allowCombo,
        allowLineageCombo: allowCombo,
        ownedAptitudes: aptsList,
        selectedAptitudes: aptsList,
        aptitudes: aptsList,
        level: p.level || 4
    };
}

function hasChoiceKeyInDraft(targetKey) {
    if (!targetKey) return false;
    return Object.entries(draftPowerEffectChoices).some(([powerId, list]) =>
        Array.isArray(list) && list.some(c => buildEffectChoiceKey(powerId, c.id) === targetKey)
    );
}

function renderEffectChoiceEditor(powerId, choice, effDef) {
    const key = buildEffectChoiceKey(powerId, choice.id);
    const baseName = effDef?.name || choice.effectId;
    const ruleDetails = formatRuleDetails(effDef);
    const ruleSummary = effDef?.ruleSummary || '';

    return `
        <div style="margin-top:6px; padding:8px; border-radius:8px; background:rgba(15,12,28,0.75); border:1px solid rgba(168,85,247,0.45); display:flex; flex-direction:column; gap:6px;">
            <div>
                <label style="display:block; font-size:0.65rem; color:#e9d5ff; font-weight:700; margin-bottom:2px;">
                    Nome personalizado (opcional — base: ${escapeHTML(baseName)})
                </label>
                <input
                    type="text"
                    id="modal-effect-custom-name"
                    maxlength="60"
                    value="${escapeHTML(choice.customName || '')}"
                    placeholder="${escapeHTML(baseName)}"
                    style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:6px; border:1px solid rgba(168,85,247,0.35); background:rgba(30,27,46,0.9); color:#fff; font-size:0.74rem;"
                />
            </div>
            <div>
                <label style="display:block; font-size:0.65rem; color:#e9d5ff; font-weight:700; margin-bottom:2px;">
                    Descrição narrativa (opcional — não altera a regra)
                </label>
                <textarea
                    id="modal-effect-flavor-text"
                    rows="2"
                    maxlength="240"
                    placeholder="Como seu personagem executa este efeito..."
                    style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:6px; border:1px solid rgba(168,85,247,0.35); background:rgba(30,27,46,0.9); color:#fff; font-size:0.72rem; resize:vertical;"
                >${escapeHTML(choice.flavorText || '')}</textarea>
            </div>
            ${(ruleSummary || ruleDetails) ? `
                <div style="font-size:0.64rem; color:#cbd5e1; background:rgba(148,163,184,0.08); border:1px solid rgba(148,163,184,0.2); border-radius:6px; padding:5px 7px;">
                    <strong style="color:#94a3b8;">Regra oficial (somente leitura):</strong>
                    ${ruleDetails ? `<div>${escapeHTML(ruleDetails)}</div>` : ''}
                    ${ruleSummary ? `<div>${escapeHTML(ruleSummary)}</div>` : ''}
                </div>
            ` : ''}
            <div style="display:flex; gap:6px; justify-content:flex-end;">
                <button type="button" data-modal-cancel-effect-edit="1" style="padding:3px 9px; border-radius:6px; border:1px solid rgba(148,163,184,0.35); background:transparent; color:#cbd5e1; font-size:0.68rem; font-weight:700; cursor:pointer;">
                    Cancelar
                </button>
                <button type="button" data-modal-save-effect-edit="${escapeHTML(key)}" style="padding:3px 9px; border-radius:6px; border:1px solid rgba(16,185,129,0.5); background:rgba(16,185,129,0.22); color:#ecfdf5; font-size:0.68rem; font-weight:700; cursor:pointer;">
                    Aplicar
                </button>
            </div>
        </div>
    `;
}

function renderPowerProgressionBlock(pw, curLevel, p) {
    const prog = getPowerProgressionRule(pw.id);
    const autoTechs = prog?.hasAutoTechniques ? (getAutoTechniquesForPower(pw.id, curLevel) || []) : [];
    const catalogEffects = getEffectsForPower(pw.id) || [];
    const existingChoices = Array.isArray(draftPowerEffectChoices[pw.id]) ? draftPowerEffectChoices[pw.id] : [];
    const maxChoices = prog?.hasEffectChoices ? (getMaxEffectChoicesForPower(pw.id, curLevel) || 0) : 0;

    const shouldShow =
        autoTechs.length > 0 ||
        (prog?.hasEffectChoices && (catalogEffects.length > 0 || maxChoices > 0)) ||
        existingChoices.length > 0;

    if (!shouldShow) return '';

    const ctxBase = buildModalPrereqCtx(p, draftAptitudes);
    const chosenEffectIds = new Set(existingChoices.map(c => c.effectId));

    const autoTechsHtml = autoTechs.length ? `
        <div style="margin-top:5px;">
            <div style="font-size:0.65rem; font-weight:700; color:#7dd3fc; margin-bottom:3px;">
                Técnicas concedidas automaticamente (Nv.${curLevel}):
            </div>
            <div style="display:flex; flex-direction:column; gap:3px;">
                ${autoTechs.map(t => {
                    const tag = getAutomationTag(t);
                    const mechLabel = getMechanicalTypeLabel(t.mechanicalType);
                    return `
                        <div style="font-size:0.66rem; color:#e2e8f0; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.22); border-radius:6px; padding:4px 7px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
                            <span><strong>${escapeHTML(t.name)}</strong> • ${escapeHTML(mechLabel)}</span>
                            <span style="font-size:0.61rem; font-weight:700; padding:1px 5px; border-radius:5px; color:${tag.color}; background:${tag.bg}; border:1px solid ${tag.border};">${escapeHTML(tag.label)}</span>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    ` : '';

    const chosenHtml = existingChoices.length ? `
        <div style="margin-top:5px; display:flex; flex-direction:column; gap:4px;">
            ${existingChoices.map(choice => {
                const effDef = getPowerEffectById(pw.id, choice.effectId);
                const choiceKey = buildEffectChoiceKey(pw.id, choice.id);
                const displayName = (choice.customName || '').trim() || effDef?.name || choice.effectId;
                const isRenamed = Boolean((choice.customName || '').trim() && effDef?.name && choice.customName.trim() !== effDef.name);
                const isLocked = initialPowerEffectChoiceKeys.has(choiceKey);
                const isEditing = modalEditingEffectKey === choiceKey;
                const tag = getAutomationTag(effDef);
                const mechLabel = getMechanicalTypeLabel(effDef?.mechanicalType);
                const ruleDetails = formatRuleDetails(effDef);

                return `
                    <div style="background:rgba(168,85,247,0.09); border:1px solid rgba(168,85,247,0.28); border-radius:7px; padding:5px 7px;">
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap;">
                            <div style="min-width:0; flex:1;">
                                <span style="font-size:0.71rem; font-weight:700; color:#fff;">${escapeHTML(displayName)}</span>
                                ${isRenamed ? `<span style="font-size:0.62rem; color:#94a3b8;"> (base: ${escapeHTML(effDef.name)})</span>` : ''}
                                <span style="font-size:0.62rem; color:#cbd5e1;"> • Nv.${choice.acquiredAtLevel} • ${escapeHTML(mechLabel)}</span>
                                ${!effDef ? `<span style="font-size:0.61rem; color:#fde68a;"> • Catálogo pendente</span>` : ''}
                            </div>
                            <div style="display:flex; align-items:center; gap:4px;">
                                <span style="font-size:0.6rem; font-weight:700; padding:1px 5px; border-radius:5px; color:${tag.color}; background:${tag.bg}; border:1px solid ${tag.border};">${escapeHTML(tag.label)}</span>
                                <button type="button" data-modal-edit-effect="${escapeHTML(choiceKey)}" style="padding:2px 6px; border-radius:5px; border:1px solid rgba(148,163,184,0.35); background:rgba(30,27,46,0.6); color:#e2e8f0; font-size:0.61rem; font-weight:700; cursor:pointer;">
                                    ${isEditing ? 'Editando' : 'Editar'}
                                </button>
                                ${!isLocked ? `
                                    <button type="button" data-modal-remove-effect="${escapeHTML(choiceKey)}" style="padding:2px 6px; border-radius:5px; border:1px solid rgba(248,113,113,0.45); background:rgba(220,38,38,0.16); color:#fca5a5; font-size:0.61rem; font-weight:700; cursor:pointer;">
                                        Remover
                                    </button>
                                ` : ''}
                            </div>
                        </div>
                        ${(ruleDetails || effDef?.ruleSummary) ? `
                            <div style="font-size:0.62rem; color:#94a3b8; margin-top:2px;">
                                ${ruleDetails ? `<span>${escapeHTML(ruleDetails)}</span>` : ''}
                                ${ruleDetails && effDef?.ruleSummary ? ' • ' : ''}
                                ${effDef?.ruleSummary ? `<span>${escapeHTML(effDef.ruleSummary)}</span>` : ''}
                            </div>
                        ` : ''}
                        ${choice.flavorText ? `
                            <div style="font-size:0.63rem; color:#cbd5e1; font-style:italic; margin-top:2px;">
                                ${escapeHTML(choice.flavorText)}
                            </div>
                        ` : ''}
                        ${isEditing ? renderEffectChoiceEditor(pw.id, choice, effDef) : ''}
                    </div>
                `;
            }).join('')}
        </div>
    ` : '';

    const canAddMore = maxChoices > 0 && existingChoices.length < maxChoices;
    const availableHtml = (prog?.hasEffectChoices && catalogEffects.length > 0) ? `
        <div style="margin-top:6px;">
            <div style="font-size:0.64rem; color:#cbd5e1; font-weight:700; margin-bottom:3px;">
                Efeitos do catálogo (${existingChoices.length}/${maxChoices} escolhidos):
            </div>
            <div style="display:flex; flex-direction:column; gap:3px; max-height:130px; overflow-y:auto;">
                ${catalogEffects.map(eff => {
                    const alreadyOwned = chosenEffectIds.has(eff.id);
                    const blockedDup = alreadyOwned && !eff.repeatable;
                    const check = checkEffectChoiceEligibility(pw.id, eff.id, {
                        ...ctxBase,
                        powerLevel: curLevel,
                        existingChoices
                    });
                    const ok = isCheckOk(check);
                    const reason = check?.reason || check?.message || '';
                    const canAdd = ok && !blockedDup && canAddMore;
                    const tag = getAutomationTag(eff);
                    const mechLabel = getMechanicalTypeLabel(eff.mechanicalType);
                    const ruleDetails = formatRuleDetails(eff);

                    return `
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; padding:4px 6px; border-radius:6px; background:rgba(15,12,28,0.45); border:1px solid rgba(255,255,255,0.08); opacity:${canAdd || blockedDup ? '1' : '0.7'};">
                            <div style="min-width:0; flex:1;">
                                <div style="font-size:0.68rem; font-weight:700; color:#f8fafc;">
                                    ${escapeHTML(eff.name)}
                                    <span style="font-size:0.6rem; font-weight:600; color:#cbd5e1;"> • ${escapeHTML(mechLabel)}</span>
                                    <span style="font-size:0.59rem; font-weight:700; padding:0 4px; border-radius:4px; color:${tag.color}; background:${tag.bg}; border:1px solid ${tag.border}; margin-left:3px;">${escapeHTML(tag.label)}</span>
                                </div>
                                ${(ruleDetails || eff.ruleSummary || (!ok && reason)) ? `
                                    <div style="font-size:0.61rem; color:${!ok && reason ? '#fca5a5' : '#94a3b8'};">
                                        ${!ok && reason ? escapeHTML(reason) : escapeHTML(ruleDetails || eff.ruleSummary)}
                                    </div>
                                ` : ''}
                            </div>
                            <button
                                type="button"
                                data-modal-add-effect-power="${escapeHTML(pw.id)}"
                                data-modal-add-effect-id="${escapeHTML(eff.id)}"
                                ${!canAdd ? 'disabled' : ''}
                                style="padding:2px 7px; border-radius:5px; border:1px solid ${canAdd ? 'rgba(168,85,247,0.55)' : 'rgba(255,255,255,0.1)'}; background:${canAdd ? 'rgba(168,85,247,0.22)' : 'rgba(15,12,28,0.5)'}; color:${canAdd ? '#f3e8ff' : '#64748b'}; font-size:0.62rem; font-weight:700; cursor:${canAdd ? 'pointer' : 'not-allowed'}; flex-shrink:0;"
                            >
                                ${blockedDup ? 'Escolhido' : (canAddMore ? '+ Escolher' : 'Limite')}
                            </button>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    ` : '';

    return `
        <div style="margin-top:6px; padding-top:6px; border-top:1px dashed rgba(168,85,247,0.28);">
            ${autoTechsHtml}
            ${chosenHtml}
            ${availableHtml}
        </div>
    `;
}

export function closeModal() {
    modalEditingEffectKey = null;
    document.getElementById('character-sheet-modal')?.classList.add('hidden');
}

export function showConfirmModal({ title, message, confirmLabel = 'Confirmar', danger = false, onConfirm }) {
    document.getElementById('sheet-modal-content').innerHTML = `
        <div class="font-ninja" style="font-weight:800; font-size:1.1rem; color:#fff; margin-bottom:8px;">
            ${escapeHTML(title)}
        </div>
        <p style="font-size:0.84rem; color:#cbd5e1; margin-bottom:16px; line-height:1.45;">
            ${escapeHTML(message)}
        </p>
        <div style="display:flex; gap:8px; justify-content:flex-end;">
            <button type="button" id="btn-modal-cancel" class="btn-secondary-ninja">Cancelar</button>
            <button type="button" id="btn-modal-ok" class="btn-primary-ninja" style="width:auto; ${danger ? 'background:linear-gradient(90deg, #dc2626, #991b1b);' : ''}">
                ${escapeHTML(confirmLabel)}
            </button>
        </div>
    `;
    document.getElementById('character-sheet-modal').classList.remove('hidden');
    document.getElementById('btn-modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('btn-modal-ok')?.addEventListener('click', async () => {
        closeModal();
        if (onConfirm) await onConfirm();
    });
}

export function openCharacterSheet(uid) {
    const player = state.currentRoomPlayers.find(p => p.uid === uid);
    if (!player) return;

    const village = VILLAGES.find(v => v.id === player.village) || VILLAGES[0];
    const attrs = player.attributes || {};
    const skills = player.skills || {};
    const lvl = player.level || 4;
    const rankLabel = player.rank || getRankAndPointsForLevel(lvl).rank;
    const maxPts = getRankAndPointsForLevel(lvl).totalPoints;
    const spent = Object.values(attrs).reduce((a, b) => a + b, 0);
    const powerCap = getPowerLimitForLevel(lvl);

    const lineages = Array.isArray(player.lineages) ? player.lineages : [];
    const allowCombo = Boolean(player.allowLineageCombo);
    const lineageText = lineages.length
        ? lineages.map(id => {
            const lin = getLineageById(id);
            if (!lin) return escapeHTML(id);
            const badge = getLineageBadgeLabel(lin);
            return badge
                ? `${escapeHTML(lin.name)} <span style="font-size:0.63rem; color:#fde68a; font-weight:600;">[${escapeHTML(badge)}]</span>`
                : escapeHTML(lin.name);
        }).join(' + ')
        : 'Sem Clã ou Hijutsu';

    const powersList = Object.entries(player.powers || {})
        .filter(([, v]) => v > 0)
        .map(([pid, v]) => {
            const def = COMMON_POWERS.find(item => item.id === pid);
            const effCap = getEffectiveCapForPower(pid, powerCap, lineages, allowCombo);
            return def ? `${def.name} (Nv.${v}/${effCap})` : `${pid} (Nv.${v})`;
        });

    const effectChoices = player.powerEffectChoices && typeof player.powerEffectChoices === 'object'
        ? player.powerEffectChoices
        : {};
    const effectSummaryItems = [];
    Object.entries(effectChoices).forEach(([powerId, list]) => {
        if (!Array.isArray(list) || !list.length) return;
        const pDef = COMMON_POWERS.find(item => item.id === powerId);
        const pName = pDef?.name || powerId;
        list.forEach(choice => {
            if (!choice?.id || !choice?.effectId) return;
            const effDef = getPowerEffectById(powerId, choice.effectId);
            const displayName = (choice.customName || '').trim() || effDef?.name || choice.effectId;
            const isRenamed = Boolean((choice.customName || '').trim() && effDef?.name && choice.customName.trim() !== effDef.name);
            const tag = getAutomationTag(effDef);
            const mechLabel = getMechanicalTypeLabel(effDef?.mechanicalType);
            const ruleDetails = formatRuleDetails(effDef);
            effectSummaryItems.push({
                pName,
                displayName,
                baseName: isRenamed ? effDef.name : '',
                level: choice.acquiredAtLevel || 1,
                mechLabel,
                tag,
                ruleDetails,
                ruleSummary: effDef?.ruleSummary || '',
                flavorText: choice.flavorText || '',
                missingCatalog: !effDef
            });
        });
    });

    const apts = Array.isArray(player.aptitudes) ? player.aptitudes : [];
    const freeApts = apts.slice(0, FREE_APTITUDES_COUNT).map(item => getAptitudeById(getAptItemId(item))?.name || getAptItemId(item));
    const paidApts = apts.slice(FREE_APTITUDES_COUNT).map(item => getAptitudeById(getAptItemId(item))?.name || getAptItemId(item));

    const unlockedTechs = getUnlockedTechniques({
        powers: player.powers || {},
        powerEffectChoices: effectChoices,
        aptitudes: apts,
        lineages,
        allowCombo
    });

    const techByShortcutKey = new Map();
    unlockedTechs.forEach(t => {
        techByShortcutKey.set(getTechniqueShortcutKey(t), t);
    });

    const shortcutList = Array.isArray(player.abilities) ? player.abilities : [];
    const formattedShortcuts = shortcutList.map(rawKey => {
        const matched = techByShortcutKey.get(rawKey);
        if (!matched) return escapeHTML(rawKey);
        const tag = getAutomationTag(matched);
        return `${escapeHTML(matched.name)} <span style="font-size:0.62rem; color:${tag.color};">(${escapeHTML(tag.label)})</span>`;
    });

    document.getElementById('sheet-modal-content').innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; border-bottom:1px solid var(--border-color); padding-bottom:14px; margin-bottom:14px;">
            <div style="width:46px; height:46px; border-radius:12px; background:rgba(147,51,234,0.22); border:1px solid rgba(168,85,247,0.5); display:flex; align-items:center; justify-content:center; font-size:1.5rem;">
                ${village.symbol}
            </div>
            <div>
                <div class="font-ninja" style="font-weight:800; font-size:1.2rem; color:#fff;">${escapeHTML(player.name)}</div>
                <div style="font-size:0.78rem; font-weight:600; color:${village.color};">${village.name} • ${escapeHTML(rankLabel)} (Nv.${lvl}) • ${spent}/${maxPts} Pts Atrib.</div>
                <div style="font-size:0.72rem; color:#7dd3fc; margin-top:2px;">🧬 Clã / Hijutsu: <strong>${lineageText}</strong></div>
            </div>
        </div>

        ${player.description ? `<p style="font-size:0.78rem; color:#cbd5e1; background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:9px 11px; margin-bottom:12px;">${escapeHTML(player.description)}</p>` : ''}

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px;">
            <div style="background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:10px; text-align:center;">
                <div style="font-size:0.72rem; color:#f87171; font-weight:700;">Vitalidade (HP)</div>
                <div class="font-mono" style="font-weight:800; font-size:1rem; color:#fff;">${player.hp} / ${player.maxHp}</div>
            </div>
            <div style="background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:10px; text-align:center;">
                <div style="font-size:0.72rem; color:#c084fc; font-weight:700;">Chakra (CP)</div>
                <div class="font-mono" style="font-weight:800; font-size:1rem; color:#fff;">${player.chakra} / ${player.maxChakra}</div>
            </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:7px; margin-bottom:12px;">
            ${ATTRIBUTE_DEFS.map(a => {
                const val = attrs[a.key] || 0;
                return `
                    <div style="background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:7px 12px; display:flex; align-items:center; justify-content:space-between;">
                        <div style="font-size:0.8rem; font-weight:700; color:#fff;">
                            <i class="fa-solid ${a.icon}" style="color:${a.color}; margin-right:6px;"></i>${a.label}
                        </div>
                        <span class="font-mono" style="font-weight:800; color:#c084fc;">${val}</span>
                    </div>
                `;
            }).join('')}
        </div>

        <div style="font-size:0.74rem; font-weight:700; color:#e9d5ff; margin-bottom:6px;">Habilidades de Combate</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:7px; margin-bottom:12px;">
            ${COMBAT_SKILL_DEFS.map(s => {
                const baseVal = player.combatSkills?.[s.key] ?? COMBAT_SKILL_BASE_DEFAULT;
                const attrVal = attrs[s.attrKey] || 0;
                const finalVal = getCombatSkillFinal(s.key, player.combatSkills, attrs);
                return `
                    <div style="background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:7px 10px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
                        <div style="font-size:0.74rem; font-weight:700; color:#fff;">
                            <i class="fa-solid ${s.icon}" style="color:${s.color}; margin-right:4px;"></i>${s.short}
                            <span style="display:block; font-size:0.64rem; font-weight:500; color:#94a3b8;">Base ${baseVal} + ${s.attrLabel} ${attrVal}</span>
                        </div>
                        <span class="font-mono" style="font-weight:800; color:#34d399;">${finalVal}</span>
                    </div>
                `;
            }).join('')}
        </div>

        <div style="font-size:0.74rem; font-weight:700; color:#67e8f9; margin-bottom:6px;">
            Perícias (${SKILL_DEFS.length})
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; max-height:220px; overflow-y:auto; padding-right:2px; margin-bottom:12px;">
            ${SKILL_DEFS.map(s => {
                const baseVal = getSkillBaseLevel(s.key, attrs);
                const invested = getSkillInvested(s.key, skills);
                const finalVal = getSkillFinalLevel(s.key, skills, attrs);
                const blockedUntrained = Boolean(s.requiresTraining && invested === 0);
                return `
                    <div style="background:var(--bg-panel); border:1px solid ${blockedUntrained ? 'rgba(248,113,113,0.3)' : 'var(--border-color)'}; border-radius:9px; padding:6px 9px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
                        <div style="min-width:0;">
                            <div style="font-size:0.72rem; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                ${escapeHTML(s.label)}
                            </div>
                            <div style="font-size:0.62rem; color:#94a3b8;">
                                ${escapeHTML(s.attrLabel || s.attrKey.toUpperCase())} • Base ${baseVal} + ${invested}
                                ${s.requiresTraining ? `<span style="color:${blockedUntrained ? '#fca5a5' : '#34d399'}; font-weight:700;"> • ${blockedUntrained ? 'Bloq. sem treino' : 'Treinada'}</span>` : ''}
                                ${s.armorPenalty ? '<span style="color:#fde68a;"> • Pen. Armadura</span>' : ''}
                            </div>
                        </div>
                        <span class="font-mono" style="font-weight:800; font-size:0.78rem; color:${blockedUntrained ? '#fca5a5' : '#22d3ee'}; flex-shrink:0;">
                            ${finalVal}
                        </span>
                    </div>
                `;
            }).join('')}
        </div>

        <div style="font-size:0.74rem; font-weight:700; color:#f9a8d4; margin-bottom:6px;">Atributos Sociais (Limite ${getSocialCapForLevel(lvl)})</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:7px; margin-bottom:12px;">
            ${SOCIAL_ATTR_DEFS.map(s => {
                const val = player.socialAttributes?.[s.key] || 0;
                return `
                    <div style="background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:7px 10px; display:flex; align-items:center; justify-content:space-between;">
                        <span style="font-size:0.76rem; font-weight:700; color:#fff;">
                            <i class="fa-solid ${s.icon}" style="color:${s.color}; margin-right:5px;"></i>${s.label}
                        </span>
                        <span class="font-mono" style="font-weight:800; color:#f472b6;">${val}</span>
                    </div>
                `;
            }).join('')}
        </div>

        <div style="margin-bottom:8px; font-size:0.75rem; color:#e9d5ff;">
            <strong style="color:#c084fc;">Poderes (Limite Nv.${powerCap}):</strong> ${powersList.length ? powersList.map(escapeHTML).join(', ') : 'Nenhum'}
        </div>

        ${effectSummaryItems.length ? `
            <div style="margin-bottom:10px;">
                <div style="font-size:0.74rem; font-weight:700; color:#d8b4fe; margin-bottom:5px;">
                    Efeitos de Poderes Escolhidos (${effectSummaryItems.length})
                </div>
                <div style="display:flex; flex-direction:column; gap:5px;">
                    ${effectSummaryItems.map(item => `
                        <div style="background:var(--bg-panel); border:1px solid var(--border-color); border-radius:8px; padding:6px 9px; font-size:0.71rem; color:#e2e8f0;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                                <div>
                                    <strong style="color:#fff;">${escapeHTML(item.displayName)}</strong>
                                    ${item.baseName ? `<span style="font-size:0.63rem; color:#94a3b8;"> (base: ${escapeHTML(item.baseName)})</span>` : ''}
                                    <span style="font-size:0.63rem; color:#c084fc;"> • ${escapeHTML(item.pName)} Nv.${item.level}</span>
                                    <span style="font-size:0.63rem; color:#cbd5e1;"> • ${escapeHTML(item.mechLabel)}</span>
                                    ${item.missingCatalog ? `<span style="font-size:0.62rem; color:#fde68a;"> • Catálogo pendente</span>` : ''}
                                </div>
                                <span style="font-size:0.61rem; font-weight:700; padding:1px 6px; border-radius:5px; color:${item.tag.color}; background:${item.tag.bg}; border:1px solid ${item.tag.border};">${escapeHTML(item.tag.label)}</span>
                            </div>
                            ${(item.ruleDetails || item.ruleSummary) ? `
                                <div style="font-size:0.64rem; color:#94a3b8; margin-top:2px;">
                                    ${item.ruleDetails ? `<span>${escapeHTML(item.ruleDetails)}</span>` : ''}
                                    ${item.ruleDetails && item.ruleSummary ? ' • ' : ''}
                                    ${item.ruleSummary ? `<span>${escapeHTML(item.ruleSummary)}</span>` : ''}
                                </div>
                            ` : ''}
                            ${item.flavorText ? `
                                <div style="font-size:0.65rem; color:#cbd5e1; font-style:italic; margin-top:2px;">
                                    ${escapeHTML(item.flavorText)}
                                </div>
                            ` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : ''}

        <div style="margin-bottom:8px; font-size:0.75rem; color:#fde68a;">
            <strong style="color:#fbbf24;">Aptidões Gratuitas (${freeApts.length}/${FREE_APTITUDES_COUNT}):</strong> ${freeApts.length ? freeApts.map(escapeHTML).join(', ') : 'Nenhuma'}
            ${paidApts.length ? `<div style="margin-top:3px; color:#e9d5ff;"><strong style="color:#c084fc;">Aptidões Adicionais (${paidApts.length} × ${APTITUDE_PP_COST} PP):</strong> ${paidApts.map(escapeHTML).join(', ')}</div>` : ''}
        </div>
        <div style="margin-bottom:8px; font-size:0.75rem; color:#cbd5e1;">
            <strong style="color:#7dd3fc;">Técnicas Disponíveis (${unlockedTechs.length}):</strong> ${unlockedTechs.length ? unlockedTechs.map(t => {
                const tag = getAutomationTag(t);
                return t.automation ? escapeHTML(t.name) : `${escapeHTML(t.name)} <span style="font-size:0.64rem; color:${tag.color};">[${escapeHTML(tag.label)}]</span>`;
            }).join(', ') : 'Nenhuma'}
        </div>
        <div style="font-size:0.75rem; color:#cbd5e1;">
            <strong style="color:#c084fc;">Atalhos da Mesa:</strong> ${formattedShortcuts.length ? formattedShortcuts.join(', ') : 'Nenhum atalho fixado'}
        </div>
    `;

    document.getElementById('character-sheet-modal').classList.remove('hidden');
}

function renderPowersModalContent(p) {
    const lvl = p.level || 4;
    const powerCap = getPowerLimitForLevel(lvl);
    const lineages = Array.isArray(p.lineages) ? p.lineages : [];
    const allowCombo = Boolean(p.allowLineageCombo);
    const availablePowers = getAvailablePowers(lineages, allowCombo);

    if (modalEditingEffectKey && !hasChoiceKeyInDraft(modalEditingEffectKey)) {
        modalEditingEffectKey = null;
    }

    const powersRows = availablePowers.map(pw => {
        const cur = draftPowers[pw.id] || 0;
        const minLocked = initialPowers[pw.id] || 0;
        const effectiveCap = getEffectiveCapForPower(pw.id, powerCap, lineages, allowCombo);
        const canInc = cur < effectiveCap && draftUnspentPowerPoints > 0;
        const canDec = cur > minLocked;
        const capNote = effectiveCap < powerCap
            ? `<span style="color:#fde68a;">Limite: Nv.${effectiveCap} (regra de combinação)</span>`
            : `Limite: Nv.${effectiveCap}`;

        return `
            <div class="attr-row" style="flex-direction:column; align-items:stretch;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <div style="min-width:0; flex:1;">
                        <div style="font-weight:700; font-size:0.82rem; color:#fff;">${escapeHTML(pw.name)} <span style="font-size:0.68rem; color:#c084fc;">(${escapeHTML(pw.subtitle || '')})</span></div>
                        <div style="font-size:0.68rem; color:#94a3b8;">${capNote} • +${pw.atkBonus} Prec. / +${pw.dmgBonus} Dano / +${pw.hpBonus} HP</div>
                    </div>
                    <div class="attr-controls">
                        <button type="button" class="step-btn" data-modal-pwr="${escapeHTML(pw.id)}" data-d="-1" ${!canDec ? 'disabled' : ''}>-</button>
                        <span class="font-mono" style="font-weight:800; color:#c084fc; width:18px; text-align:center;">${cur}</span>
                        <button type="button" class="step-btn" data-modal-pwr="${escapeHTML(pw.id)}" data-d="1" ${!canInc ? 'disabled' : ''}>+</button>
                    </div>
                </div>
                ${cur > 0 ? renderPowerProgressionBlock(pw, cur, p) : ''}
            </div>
        `;
    }).join('');

    const countsById = {};
    draftAptitudes.forEach(item => {
        const id = getAptItemId(item);
        countsById[id] = (countsById[id] || 0) + 1;
    });
    const isFreeMode = draftAptitudes.length < FREE_APTITUDES_COUNT;
    const canAffordNextApt = isFreeMode || draftUnspentPowerPoints >= APTITUDE_PP_COST;
    const ctx = buildModalPrereqCtx(p, draftAptitudes);

    const selectedAptChips = draftAptitudes.map((item, idx) => {
        const apt = getAptitudeById(getAptItemId(item));
        const name = apt?.name || getAptItemId(item);
        const canRemove = idx >= initialAptitudesCount;
        const isPaid = idx >= FREE_APTITUDES_COUNT;
        return `
            <span style="display:inline-flex; align-items:center; gap:5px; font-size:0.7rem; font-weight:700; padding:3px 7px; border-radius:6px; background:${isPaid ? 'rgba(168,85,247,0.2)' : 'rgba(16,185,129,0.16)'}; border:1px solid ${isPaid ? 'rgba(168,85,247,0.4)' : 'rgba(16,185,129,0.35)'}; color:#f8fafc;">
                <span>${escapeHTML(name)}${isPaid ? ` (${APTITUDE_PP_COST} PP)` : ' (Grátis)'}</span>
                ${canRemove ? `<button type="button" data-modal-remove-apt="${idx}" style="background:none; border:none; color:#f87171; cursor:pointer; font-weight:800; padding:0;">×</button>` : ''}
            </span>
        `;
    }).join('');

    const aptCatalogRows = APTITUDE_DEFS.map(apt => {
        const owned = countsById[apt.id] || 0;
        const check = checkAptitudePrerequisites(apt, ctx);
        const ok = isCheckOk(check);
        const reason = check?.reason || check?.message || '';
        const blockedDup = owned > 0 && !apt.repeatable;
        const canAdd = ok && !blockedDup && canAffordNextApt;
        const extraTag = (apt.restricted || apt.lineageReq || apt.reqText) && isGeninNC4Reachable(apt)
            ? ' • Elegível Genin NC4'
            : '';

        return `
            <div class="attr-row" style="opacity:${!ok && !owned ? '0.68' : '1'};">
                <div style="min-width:0; flex:1; padding-right:6px;">
                    <div style="font-weight:700; font-size:0.78rem; color:#fff;">
                        ${escapeHTML(apt.name)}${owned > 1 ? ` ×${owned}` : ''}
                        <span style="font-size:0.63rem; color:#fde68a; font-weight:600;">${escapeHTML(extraTag)}</span>
                    </div>
                    <div style="font-size:0.66rem; color:${ok ? '#94a3b8' : '#f87171'};">
                        ${escapeHTML(apt.reqText ? `Req: ${apt.reqText}` : (apt.desc || apt.detail || ''))}${!ok && reason ? ` — ${escapeHTML(reason)}` : ''}
                    </div>
                </div>
                <button type="button" data-modal-add-apt="${escapeHTML(apt.id)}" ${!canAdd ? 'disabled' : ''} style="padding:3px 8px; border-radius:6px; border:1px solid ${canAdd ? 'rgba(168,85,247,0.55)' : 'rgba(255,255,255,0.1)'}; background:${canAdd ? 'rgba(168,85,247,0.22)' : 'rgba(15,12,28,0.5)'}; color:${canAdd ? '#f3e8ff' : '#64748b'}; font-size:0.68rem; font-weight:700; cursor:${canAdd ? 'pointer' : 'not-allowed'};">
                    ${blockedDup ? 'Adquirida' : (isFreeMode ? 'Grátis' : `+ ${APTITUDE_PP_COST} PP`)}
                </button>
            </div>
        `;
    }).join('');

    const unlockedTechs = getUnlockedTechniques({
        powers: draftPowers,
        powerEffectChoices: draftPowerEffectChoices,
        aptitudes: draftAptitudes,
        lineages,
        allowCombo
    });
    const unlockedKeys = new Set(unlockedTechs.map(t => getTechniqueShortcutKey(t)));
    draftAbilities = draftAbilities.filter(key => unlockedKeys.has(key));

    const abilityOptions = unlockedTechs.map(ab => {
        const shortcutKey = getTechniqueShortcutKey(ab);
        const owned = draftAbilities.includes(shortcutKey);
        const tag = getAutomationTag(ab);
        const mechLabel = getMechanicalTypeLabel(ab.mechanicalType);
        const showBase = Boolean(ab.baseEffectName && ab.baseEffectName !== ab.name);

        return `
            <button type="button" data-modal-ab="${escapeHTML(shortcutKey)}" class="village-btn ${owned ? 'active' : ''}" style="padding:6px 8px; justify-content:space-between; align-items:flex-start; text-align:left;">
                <span style="min-width:0; flex:1; padding-right:6px;">
                    <span style="display:block; font-size:0.74rem; font-weight:700; color:#fff;">
                        ${owned ? '☑ ' : '☐ '}${escapeHTML(ab.name)}
                        ${showBase ? `<span style="font-size:0.62rem; color:#94a3b8; font-weight:500;"> (base: ${escapeHTML(ab.baseEffectName)})</span>` : ''}
                    </span>
                    ${ab.flavorText ? `<span style="display:block; font-size:0.62rem; color:#cbd5e1; font-style:italic; margin-top:1px;">${escapeHTML(ab.flavorText)}</span>` : ''}
                </span>
                <span style="font-size:0.64rem; color:${tag.color}; flex-shrink:0; text-align:right;">
                    ${escapeHTML(tag.label)} • ${escapeHTML(mechLabel)}
                    <span style="display:block; color:${owned ? '#6ee7b7' : '#94a3b8'};">${owned ? 'Na Mesa' : '+ Fixar'}</span>
                </span>
            </button>
        `;
    }).join('');

    const lineageBadgesHtml = lineages.length
        ? lineages.map(id => {
            const lin = getLineageById(id);
            if (!lin) return escapeHTML(id);
            const badge = getLineageBadgeLabel(lin);
            return badge
                ? `${escapeHTML(lin.name)} <span style="color:#fde68a;">[${escapeHTML(badge)}]</span>`
                : escapeHTML(lin.name);
        }).join(' + ')
        : 'Sem Clã ou Hijutsu';

    document.getElementById('sheet-modal-content').innerHTML = `
        <div class="font-ninja" style="font-weight:800; font-size:1.15rem; color:#fff; margin-bottom:4px;">
            <i class="fa-solid fa-sparkles" style="color:#c084fc;"></i> Poderes, Aptidões &amp; Atalhos da Mesa
        </div>
        <div style="font-size:0.75rem; color:#cbd5e1; margin-bottom:4px;">
            Nível <strong>${lvl}</strong> • Limite de Poder: <strong style="color:#fbbf24;">Nv. ${powerCap}</strong> (metade do NC)
        </div>
        <div style="font-size:0.71rem; color:#7dd3fc; margin-bottom:10px;">
            🧬 ${lineageBadgesHtml}
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:8px 12px; margin-bottom:10px; font-size:0.78rem;">
            <span>Pontos de Poder (PP) Disponíveis:</span>
            <strong class="font-mono" style="color:#34d399; font-size:0.92rem;">${draftUnspentPowerPoints} PP</strong>
        </div>

        <div style="font-size:0.74rem; font-weight:700; color:#e9d5ff; margin-bottom:4px;">Poderes (1 PP por nível)</div>
        <div style="max-height:220px; overflow-y:auto; margin-bottom:12px;">${powersRows}</div>

        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:5px; font-size:0.74rem; font-weight:700; color:#fde68a;">
            <span>Aptidões (${Math.min(draftAptitudes.length, FREE_APTITUDES_COUNT)}/${FREE_APTITUDES_COUNT} gratuitas • Extras: ${APTITUDE_PP_COST} PP)</span>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:8px;">
            ${selectedAptChips || '<span style="font-size:0.7rem; color:#64748b;">Nenhuma aptidão selecionada.</span>'}
        </div>
        <div style="max-height:145px; overflow-y:auto; margin-bottom:12px;">${aptCatalogRows}</div>

        <div style="font-size:0.74rem; font-weight:700; color:#7dd3fc; margin-bottom:5px;">
            Atalhos de Técnicas na Mesa (${unlockedTechs.length} disponíveis • sem limite)
        </div>
        <div style="max-height:150px; overflow-y:auto; display:flex; flex-direction:column; gap:5px; margin-bottom:14px;">
            ${abilityOptions || '<span style="font-size:0.72rem; color:#64748b;">Nenhuma técnica disponível.</span>'}
        </div>

        <button type="button" id="btn-save-powers-modal" class="btn-primary-ninja">
            <i class="fa-solid fa-check"></i> Salvar Poderes, Aptidões e Atalhos
        </button>
    `;

    document.querySelectorAll('[data-modal-pwr]').forEach(btn => {
        btn.addEventListener('click', () => {
            const pid = btn.dataset.modalPwr;
            const d = parseInt(btn.dataset.d, 10);
            const cur = draftPowers[pid] || 0;
            const minLocked = initialPowers[pid] || 0;
            const effectiveCap = getEffectiveCapForPower(pid, powerCap, lineages, allowCombo);
            if (d > 0 && draftUnspentPowerPoints > 0 && cur < effectiveCap) {
                draftPowers[pid] = cur + 1;
                draftUnspentPowerPoints--;
            } else if (d < 0 && cur > minLocked) {
                draftPowers[pid] = cur - 1;
                if (draftPowers[pid] === 0) delete draftPowers[pid];
                draftUnspentPowerPoints++;
                draftPowerEffectChoices = prunePowerEffectChoices(
                    draftPowerEffectChoices,
                    draftPowers,
                    draftAptitudes
                );
            }
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-add-effect-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            const powerId = btn.dataset.modalAddEffectPower;
            const effectId = btn.dataset.modalAddEffectId;
            const curLevel = draftPowers[powerId] || 0;
            if (!powerId || !effectId || curLevel <= 0) return;

            const prog = getPowerProgressionRule(powerId);
            const maxChoices = prog?.hasEffectChoices ? (getMaxEffectChoicesForPower(powerId, curLevel) || 0) : 0;
            const existing = Array.isArray(draftPowerEffectChoices[powerId]) ? draftPowerEffectChoices[powerId] : [];
            if (existing.length >= maxChoices) {
                showToast('Você já atingiu o limite de efeitos para este nível.', 'error');
                return;
            }

            const effDef = getPowerEffectById(powerId, effectId);
            if (!effDef) return;
            if (existing.some(c => c.effectId === effectId) && !effDef.repeatable) {
                showToast('Este efeito já foi escolhido.', 'error');
                return;
            }

            const check = checkEffectChoiceEligibility(powerId, effectId, {
                ...buildModalPrereqCtx(p, draftAptitudes),
                powerLevel: curLevel,
                existingChoices: existing
            });
            if (!isCheckOk(check)) {
                showToast(check?.reason || check?.message || 'Pré-requisitos do efeito não atendidos.', 'error');
                return;
            }

            const newChoice = {
                id: generateChoiceId(),
                effectId,
                acquiredAtLevel: curLevel,
                customName: '',
                flavorText: ''
            };
            draftPowerEffectChoices[powerId] = [...existing, newChoice];
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-remove-effect]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetKey = btn.dataset.modalRemoveEffect;
            if (!targetKey || initialPowerEffectChoiceKeys.has(targetKey)) return;

            Object.entries(draftPowerEffectChoices).forEach(([powerId, list]) => {
                if (!Array.isArray(list)) return;
                const filtered = list.filter(c => buildEffectChoiceKey(powerId, c.id) !== targetKey);
                if (filtered.length) draftPowerEffectChoices[powerId] = filtered;
                else delete draftPowerEffectChoices[powerId];
            });

            draftAbilities = draftAbilities.filter(key => key !== targetKey);
            if (modalEditingEffectKey === targetKey) modalEditingEffectKey = null;
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-edit-effect]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetKey = btn.dataset.modalEditEffect;
            modalEditingEffectKey = modalEditingEffectKey === targetKey ? null : targetKey;
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-cancel-effect-edit]').forEach(btn => {
        btn.addEventListener('click', () => {
            modalEditingEffectKey = null;
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-save-effect-edit]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetKey = btn.dataset.modalSaveEffectEdit;
            const customNameEl = document.getElementById('modal-effect-custom-name');
            const flavorEl = document.getElementById('modal-effect-flavor-text');
            const customName = (customNameEl?.value || '').trim().slice(0, 60);
            const flavorText = (flavorEl?.value || '').trim().slice(0, 240);

            Object.entries(draftPowerEffectChoices).forEach(([powerId, list]) => {
                if (!Array.isArray(list)) return;
                list.forEach(c => {
                    if (buildEffectChoiceKey(powerId, c.id) === targetKey) {
                        c.customName = customName;
                        c.flavorText = flavorText;
                    }
                });
            });

            modalEditingEffectKey = null;
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-add-apt]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.modalAddApt;
            const apt = getAptitudeById(id);
            if (!apt) return;
            const needPP = draftAptitudes.length >= FREE_APTITUDES_COUNT;
            if (needPP && draftUnspentPowerPoints < APTITUDE_PP_COST) {
                showToast(`Você precisa de ${APTITUDE_PP_COST} PP para comprar uma aptidão extra.`, 'error');
                return;
            }
            const check = checkAptitudePrerequisites(apt, buildModalPrereqCtx(p, draftAptitudes));
            if (!isCheckOk(check)) {
                showToast(check?.reason || check?.message || 'Pré-requisitos não atendidos.', 'error');
                return;
            }
            if (needPP) draftUnspentPowerPoints -= APTITUDE_PP_COST;
            draftAptitudes.push(apt.id);
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-remove-apt]').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = parseInt(btn.dataset.modalRemoveApt, 10);
            if (Number.isNaN(idx) || idx < initialAptitudesCount) return;
            const paidBefore = Math.max(0, draftAptitudes.length - FREE_APTITUDES_COUNT);
            draftAptitudes.splice(idx, 1);
            const paidAfter = Math.max(0, draftAptitudes.length - FREE_APTITUDES_COUNT);
            draftUnspentPowerPoints += (paidBefore - paidAfter) * APTITUDE_PP_COST;
            draftPowerEffectChoices = prunePowerEffectChoices(
                draftPowerEffectChoices,
                draftPowers,
                draftAptitudes
            );
            renderPowersModalContent(p);
        });
    });

    document.querySelectorAll('[data-modal-ab]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.modalAb;
            if (draftAbilities.includes(key)) {
                draftAbilities = draftAbilities.filter(x => x !== key);
            } else {
                draftAbilities.push(key);
            }
            renderPowersModalContent(p);
        });
    });

    document.getElementById('btn-save-powers-modal')?.addEventListener('click', async () => {
        const ok = await savePowersAndAbilities(p, {
            draftPowers,
            draftPowerEffectChoices,
            draftAptitudes,
            draftUnspentPowerPoints,
            draftAbilities
        });
        if (ok !== false) closeModal();
    });
}

export function openPowersModal() {
    const p = state.currentRoomPlayers.find(x => x.uid === state.currentUser.uid);
    if (!p || state.isMasterRole) return;

    initialPowers = { ...(p.powers || {}) };
    draftPowers = { ...initialPowers };
    draftPowerEffectChoices = clonePowerEffectChoices(p.powerEffectChoices);
    initialPowerEffectChoiceKeys = buildInitialEffectChoiceKeys(draftPowerEffectChoices);
    modalEditingEffectKey = null;

    draftAptitudes = Array.isArray(p.aptitudes) ? [...p.aptitudes] : [];
    initialAptitudesCount = draftAptitudes.length;
    draftUnspentPowerPoints = p.unspentPowerPoints || 0;
    draftAbilities = [...(p.abilities || [])];

    renderPowersModalContent(p);
    document.getElementById('character-sheet-modal').classList.remove('hidden');
}

function renderSkillsModalContent(p) {
    const lvl = p.level || 4;
    const skillCap = getSkillCapForLevel(lvl);
    const attrs = p.attributes || {};
    const aptIds = (Array.isArray(p.aptitudes) ? p.aptitudes : []).map(getAptItemId);

    const rows = SKILL_DEFS.map(s => {
        const baseVal = getSkillBaseLevel(s.key, attrs);
        const cur = draftSkills[s.key] || 0;
        const minLocked = initialLockedSkills[s.key] !== undefined ? initialLockedSkills[s.key] : (p.skills?.[s.key] || 0);
        const finalVal = baseVal + cur;
        const investCheck = canInvestInSkill(s.key, aptIds);
        const canInvest = isCheckOk(investCheck);

        const canDec = cur > minLocked;
        const canInc = canInvest && cur < skillCap && draftUnspentSkillPoints > 0;
        const lockText = !canInvest
            ? ((typeof investCheck === 'object' && investCheck?.reason) || 'Exige Químico (INT 8)')
            : '';

        return `
            <div class="attr-row" style="opacity:${!canInvest ? '0.68' : '1'};">
                <div style="min-width:0; flex:1; padding-right:6px;">
                    <div style="font-weight:700; font-size:0.8rem; color:#fff;">
                        ${escapeHTML(s.label)}
                        <span style="font-size:0.64rem; color:#94a3b8;">(${escapeHTML(s.attrLabel || s.attrKey.toUpperCase())})</span>
                    </div>
                    <div style="font-size:0.67rem; color:#94a3b8;">
                        Base ${baseVal} + ${cur}/${skillCap} = <strong style="color:#22d3ee;">${finalVal}</strong>
                        ${s.requiresTraining && cur === 0 ? ' • <span style="color:#fca5a5;">Treino obrig.</span>' : ''}
                        ${s.armorPenalty ? ' • <span style="color:#fde68a;">Pen. Armadura</span>' : ''}
                        ${lockText ? ` • <span style="color:#e9d5ff;">${escapeHTML(lockText)}</span>` : ''}
                    </div>
                </div>
                <div class="attr-controls">
                    <button type="button" class="step-btn" data-modal-skill="${s.key}" data-d="-1" ${!canDec ? 'disabled' : ''}>-</button>
                    <span class="font-mono" style="font-weight:800; color:#22d3ee; width:18px; text-align:center;">${cur}</span>
                    <button type="button" class="step-btn" data-modal-skill="${s.key}" data-d="1" ${!canInc ? 'disabled' : ''}>+</button>
                </div>
            </div>
        `;
    }).join('');

    document.getElementById('sheet-modal-content').innerHTML = `
        <div class="font-ninja" style="font-weight:800; font-size:1.15rem; color:#fff; margin-bottom:4px;">
            <i class="fa-solid fa-book-open" style="color:#22d3ee;"></i> Distribuir Pontos de Perícia
        </div>
        <div style="font-size:0.75rem; color:#cbd5e1; margin-bottom:10px;">
            Nível <strong>${lvl}</strong> • Teto investido por perícia: <strong style="color:#22d3ee;">+${skillCap}</strong>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-panel); border:1px solid var(--border-color); border-radius:10px; padding:8px 12px; margin-bottom:10px; font-size:0.78rem;">
            <span>Pontos de Perícia Disponíveis:</span>
            <strong class="font-mono" style="color:#34d399; font-size:0.92rem;">${draftUnspentSkillPoints} pts</strong>
        </div>

        <div style="max-height:330px; overflow-y:auto; margin-bottom:14px;">${rows}</div>

        <button type="button" id="btn-save-skills-modal" class="btn-primary-ninja">
            <i class="fa-solid fa-check"></i> Confirmar Perícias
        </button>
    `;

    document.querySelectorAll('[data-modal-skill]').forEach(btn => {
        btn.addEventListener('click', () => {
            const skey = btn.dataset.modalSkill;
            const d = parseInt(btn.dataset.d, 10);
            const cur = draftSkills[skey] || 0;
            const minLocked = initialLockedSkills[skey] !== undefined ? initialLockedSkills[skey] : (p.skills?.[skey] || 0);
            const investCheck = canInvestInSkill(skey, aptIds);
            const canInvest = isCheckOk(investCheck);

            if (d > 0 && canInvest && cur < skillCap && draftUnspentSkillPoints > 0) {
                draftSkills[skey] = cur + 1;
                draftUnspentSkillPoints--;
            } else if (d < 0 && cur > minLocked) {
                draftSkills[skey] = cur - 1;
                draftUnspentSkillPoints++;
            }
            renderSkillsModalContent(p);
        });
    });

    document.getElementById('btn-save-skills-modal')?.addEventListener('click', async () => {
        await savePlayerSkills(p, {
            draftSkills,
            draftUnspentSkillPoints
        });
        closeModal();
    });
}

export function openSkillsModal() {
    const p = state.currentRoomPlayers.find(x => x.uid === state.currentUser.uid);
    if (!p || state.isMasterRole) return;

    initialLockedSkills = { ...(p.lockedSkills || p.skills || {}) };
    draftSkills = { ...(p.skills || {}) };
    draftUnspentSkillPoints = p.unspentSkillPoints || 0;

    renderSkillsModalContent(p);
    document.getElementById('character-sheet-modal').classList.remove('hidden');
}