import { VILLAGES } from '../dados/vilas.js';
import {
    ATTRIBUTE_DEFS,
    LEVEL_RANK_TABLE,
    COMBAT_SKILL_DEFS,
    SOCIAL_ATTR_DEFS,
    createDefaultCombatSkills,
    createDefaultSocialAttributes,
    getCombatSkillFinal,
    getCombatSkillTransferStats,
    getSocialPointsForLevel,
    getSocialCapForLevel,
    getRankAndPointsForLevel,
    getMaxAttributeCapForLevel,
    getMinAttributeForLevel,
    getPowerPointsForLevel,
    getPowerLimitForLevel,
    getAttributesBelowMinimum,
    calcMaxHp,
    calcMaxChakra
} from '../dados/regras.js';
import {
    SKILL_DEFS,
    createDefaultSkills,
    getSkillPointsForLevel,
    getSkillCapForLevel,
    getUsedSkillPoints,
    canInvestInSkill
} from '../dados/pericias.js';
import {
    getLineageById,
    getLineageClassificationLabel,
    validateLineageSelection
} from '../dados/linhagens.js';
import {
    isPowerAvailableForLineages,
    getAvailablePowers,
    getEffectivePowerCap,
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
import { getUnlockedTechniques, getTechniqueShortcutKey } from '../dados/tecnicas.js';
import { state } from '../estado/estadoGlobal.js';
import { escapeHTML, showToast } from './notificacoes.js';

export function getAptitudeItemId(item) {
    return typeof item === 'string' ? item : item?.id;
}

export function getUsedAttributePoints(attrsObj = state.characterAttributes) {
    return Object.values(attrsObj || {}).reduce((acc, v) => acc + (v || 0), 0);
}

export function getUsedSocialPoints(socialObj = state.socialAttributes) {
    return SOCIAL_ATTR_DEFS.reduce((acc, s) => acc + (socialObj?.[s.key] || 0), 0);
}

export function buildPrereqContext(selectedApts = state.selectedAptitudes) {
    const allowCombo = Boolean(state.allowLineageCombo);
    return {
        attrs: state.characterAttributes,
        attributes: state.characterAttributes,
        combat: state.combatSkills,
        combatSkills: state.combatSkills,
        powers: state.characterPowers,
        lineages: state.selectedLineages || [],
        allowCombo,
        allowLineageCombo: allowCombo,
        ownedAptitudes: selectedApts,
        selectedAptitudes: selectedApts,
        aptitudes: selectedApts,
        level: state.selectedLevel || 4
    };
}

export function getSafeAptitudesSummary() {
    const level = state.selectedLevel || 4;
    const maxPowerPts = getPowerPointsForLevel(level);
    const usedOnPowers = getUsedPowerPoints(state.characterPowers);
    const list = Array.isArray(state.selectedAptitudes) ? state.selectedAptitudes : [];
    const raw = getAptitudesSummary(list, maxPowerPts, usedOnPowers) || {};

    const freeList = Array.isArray(raw.freeList) ? raw.freeList : list.slice(0, FREE_APTITUDES_COUNT);
    const paidList = Array.isArray(raw.paidList) ? raw.paidList : list.slice(FREE_APTITUDES_COUNT);
    const paidPP = typeof raw.paidPP === 'number'
        ? raw.paidPP
        : (typeof raw.paidCostPP === 'number'
            ? raw.paidCostPP
            : (typeof raw.ppCost === 'number' ? raw.ppCost : paidList.length * APTITUDE_PP_COST));
    const remainingPP = typeof raw.remainingPP === 'number'
        ? raw.remainingPP
        : Math.max(0, maxPowerPts - usedOnPowers - paidPP);

    return {
        ...raw,
        maxPowerPts,
        usedOnPowers,
        freeList,
        paidList,
        freeCount: raw.freeCount ?? freeList.length,
        paidCount: raw.paidCount ?? paidList.length,
        paidPP,
        remainingPP
    };
}

export function pruneInvalidSelections({ silent = false } = {}) {
    const level = state.selectedLevel || 4;
    const powerCap = getPowerLimitForLevel(level);
    const maxPowerPts = getPowerPointsForLevel(level);
    const skillCap = getSkillCapForLevel(level);
    const maxSkillPts = getSkillPointsForLevel(level);
    const lineages = state.selectedLineages || [];
    const allowCombo = Boolean(state.allowLineageCombo);

    const removedPowerNames = [];
    const cappedPowerNotes = [];
    const removedEffectNames = [];
    const removedAptNames = [];
    const removedSkillNames = [];

    const availableMap = new Map(
        getAvailablePowers(lineages, allowCombo).map(pw => [pw.id, pw])
    );

    Object.keys(state.characterPowers).forEach(pid => {
        const pwDef = availableMap.get(pid);
        if (!pwDef || !isPowerAvailableForLineages(pwDef, lineages, allowCombo)) {
            if ((state.characterPowers[pid] || 0) > 0) {
                removedPowerNames.push(pwDef?.name || pid);
            }
            delete state.characterPowers[pid];
            return;
        }
        const prevLvl = state.characterPowers[pid] || 0;
        const effectiveCap = getEffectivePowerCap(pid, powerCap, lineages, allowCombo);
        const nextLvl = Math.min(effectiveCap, prevLvl);
        if (nextLvl < prevLvl) {
            cappedPowerNotes.push(`${pwDef.name} → Nv. ${nextLvl}`);
        }
        state.characterPowers[pid] = nextLvl;
        if (state.characterPowers[pid] <= 0) delete state.characterPowers[pid];
    });

    const keptApts = [];
    const currentApts = Array.isArray(state.selectedAptitudes) ? state.selectedAptitudes : [];
    for (const item of currentApts) {
        const aptId = getAptitudeItemId(item);
        const aptDef = getAptitudeById(aptId);
        if (!aptDef) continue;

        const check = checkAptitudePrerequisites(aptDef, buildPrereqContext(keptApts));
        const ok = Boolean(check && (check.ok ?? check.valid ?? check.met ?? check.passed));
        if (ok) {
            keptApts.push(item);
        } else {
            removedAptNames.push(aptDef.name);
        }
    }
    state.selectedAptitudes = keptApts;

    let usedPowers = getUsedPowerPoints(state.characterPowers);
    let paidCount = Math.max(0, state.selectedAptitudes.length - FREE_APTITUDES_COUNT);
    while (usedPowers + paidCount * APTITUDE_PP_COST > maxPowerPts && state.selectedAptitudes.length > FREE_APTITUDES_COUNT) {
        const popped = state.selectedAptitudes.pop();
        const poppedDef = getAptitudeById(getAptitudeItemId(popped));
        if (poppedDef) removedAptNames.push(poppedDef.name);
        paidCount = Math.max(0, state.selectedAptitudes.length - FREE_APTITUDES_COUNT);
    }

    if (usedPowers > maxPowerPts) {
        state.characterPowers = {};
    }

    // Poda escolhas de efeitos após ajustar poderes e aptidões
    const effectPrune = prunePowerEffectChoices(
        state.powerEffectChoices || {},
        state.characterPowers || {},
        state.selectedAptitudes || []
    );
    state.powerEffectChoices = effectPrune.choices;
    effectPrune.removed.forEach(item => {
        removedEffectNames.push(item.name || item.effectId || item.powerId);
    });

    if (!state.skills) state.skills = createDefaultSkills();
    const keptAptIds = state.selectedAptitudes.map(getAptitudeItemId);
    SKILL_DEFS.forEach(s => {
        const cur = state.skills[s.key] || 0;
        const investCheck = canInvestInSkill(s.key, keptAptIds);
        const canInvest = typeof investCheck === 'boolean'
            ? investCheck
            : Boolean(investCheck && (investCheck.ok ?? investCheck.valid ?? investCheck.allowed));
        if (!canInvest && cur > 0) {
            state.skills[s.key] = 0;
            removedSkillNames.push(s.label);
        } else {
            state.skills[s.key] = Math.max(0, Math.min(skillCap, cur));
        }
    });
    if (getUsedSkillPoints(state.skills) > maxSkillPts) {
        state.skills = createDefaultSkills();
        removedSkillNames.push('distribuição excedeu limite do NC');
    }

    const unlocked = getUnlockedTechniques({
        powers: state.characterPowers,
        powerEffectChoices: state.powerEffectChoices || {},
        aptitudes: state.selectedAptitudes,
        lineages: state.selectedLineages,
        allowCombo
    });
    const unlockedKeys = new Set(unlocked.map(getTechniqueShortcutKey));
    state.selectedAbilities = (state.selectedAbilities || []).filter(lbl => unlockedKeys.has(lbl));

    if (!silent && (removedPowerNames.length > 0 || cappedPowerNotes.length > 0 || removedEffectNames.length > 0 || removedAptNames.length > 0 || removedSkillNames.length > 0)) {
        const msgs = [];
        if (removedPowerNames.length > 0) msgs.push(`Poderes removidos: ${removedPowerNames.join(', ')}`);
        if (cappedPowerNotes.length > 0) msgs.push(`Poderes limitados pela combinação: ${cappedPowerNotes.join(', ')}`);
        if (removedEffectNames.length > 0) msgs.push(`Efeitos removidos: ${removedEffectNames.join(', ')}`);
        if (removedAptNames.length > 0) msgs.push(`Aptidões removidas (pré-requisito/PP): ${removedAptNames.join(', ')}`);
        if (removedSkillNames.length > 0) msgs.push(`Perícias ajustadas: ${removedSkillNames.join(', ')}`);
        showToast(msgs.join(' • '), 'info');
    }
}

export function renderNcBudgetSummary() {
    const el = document.getElementById('nc-budget-summary');
    if (!el) return;

    const level = state.selectedLevel || 4;
    const { totalPoints } = getRankAndPointsForLevel(level);
    const minAttr = getMinAttributeForLevel(level);
    const maxAttr = getMaxAttributeCapForLevel(level);
    const skillPts = getSkillPointsForLevel(level);
    const skillCap = getSkillCapForLevel(level);
    const maxPowerPts = getPowerPointsForLevel(level);
    const powerLimit = getPowerLimitForLevel(level);
    const socialPts = getSocialPointsForLevel(level);
    const socialCap = getSocialCapForLevel(level);

    const cells = [
        { label: 'Atributos', value: `${totalPoints} pts`, sub: `Mín. ${minAttr} • Máx. ${maxAttr}`, color: '#c084fc' },
        { label: 'Perícias', value: `${skillPts} pts`, sub: `Máx. +${skillCap} por perícia`, color: '#22d3ee' },
        { label: 'Pontos de Poder', value: `${maxPowerPts} PP`, sub: `Poder máx. Nv. ${powerLimit}`, color: '#fbbf24' },
        { label: 'Sociais • Comb. • Apt.', value: `${socialPts} soc.`, sub: `Lim. ${socialCap} • 12 comb. • 3 apt.`, color: '#f472b6' }
    ];

    el.innerHTML = cells.map(c => `
        <div style="background:rgba(15,12,28,0.65); border:1px solid var(--border-color); border-radius:9px; padding:7px 9px;">
            <div style="font-size:0.65rem; color:#94a3b8; font-weight:700; text-transform:uppercase;">${c.label}</div>
            <div class="font-mono" style="font-size:0.9rem; font-weight:800; color:${c.color}; margin-top:1px;">${c.value}</div>
            <div style="font-size:0.64rem; color:#cbd5e1;">${c.sub}</div>
        </div>
    `).join('');
}

export function updateSharedPPBanner() {
    const banner = document.getElementById('shared-pp-banner');
    if (!banner) return;
    const summary = getSafeAptitudesSummary();
    const totalUsed = summary.usedOnPowers + summary.paidPP;
    const balColor = summary.remainingPP === 0 ? '#34d399' : '#fbbf24';

    banner.innerHTML = `
        <span><i class="fa-solid fa-coins" style="color:#fbbf24; margin-right:6px;"></i><strong>Orçamento Compartilhado de PP:</strong> ${summary.usedOnPowers} PP em Poderes + ${summary.paidPP} PP em Aptidões extras = <strong>${totalUsed} / ${summary.maxPowerPts} PP</strong></span>
        <span class="font-mono" style="font-weight:800; color:${balColor};">Saldo livre: ${summary.remainingPP} / ${summary.maxPowerPts} PP</span>
    `;
}

export function renderDerivedValuesPanel() {
    const level = state.selectedLevel || 4;
    const pw = getPowerBonuses(state.characterPowers);
    const aptBonus = getAptitudePassiveBonuses(state.selectedAptitudes || []);
    const vigor = state.characterAttributes.vigor || 0;
    const espirito = state.characterAttributes.espirito || 0;

    const maxHp = calcMaxHp(vigor, level, (pw.hpBonus || 0) + (aptBonus.hpBonus || 0));
    const maxCp = calcMaxChakra(espirito, aptBonus.cpBonus || 0);

    const hpEl = document.getElementById('preview-max-hp');
    if (hpEl) hpEl.textContent = maxHp;

    const cpEl = document.getElementById('preview-max-chakra');
    if (cpEl) cpEl.textContent = maxCp;

    const hpBreak = document.getElementById('derived-hp-breakdown');
    if (hpBreak) {
        const extraHp = (pw.hpBonus || 0) + (aptBonus.hpBonus || 0);
        hpBreak.textContent = extraHp > 0
            ? `Base + Vigor ${vigor} + Bônus ${extraHp}`
            : `Base NC ${level} + Vigor ${vigor}`;
    }

    const cpBreak = document.getElementById('derived-cp-breakdown');
    if (cpBreak) {
        cpBreak.textContent = (aptBonus.cpBonus || 0) > 0
            ? `Base + Espírito ${espirito} + Aptidões ${aptBonus.cpBonus}`
            : `Base + Espírito ${espirito}`;
    }

    const combatBox = document.getElementById('derived-combat-summary');
    if (combatBox) {
        combatBox.innerHTML = COMBAT_SKILL_DEFS.map(s => {
            const finalVal = getCombatSkillFinal(s.key, state.combatSkills, state.characterAttributes);
            return `
                <div style="background:rgba(15,12,28,0.65); border:1px solid var(--border-color); border-radius:8px; padding:6px 4px; text-align:center;">
                    <div style="font-size:0.65rem; font-weight:700; color:#94a3b8;">${s.short}</div>
                    <div class="font-mono" style="font-size:0.95rem; font-weight:800; color:#34d399;">${finalVal}</div>
                </div>
            `;
        }).join('');
    }
}

export function renderSheetReviewPanel() {
    const listEl = document.getElementById('sheet-review-list');
    const badgeEl = document.getElementById('sheet-review-badge');
    if (!listEl) return;

    const level = state.selectedLevel || 4;
    const { rank, totalPoints } = getRankAndPointsForLevel(level);
    const usedAttrs = getUsedAttributePoints();
    const minAttr = getMinAttributeForLevel(level);
    const missingMin = getAttributesBelowMinimum(state.characterAttributes, level);
    const combatStats = getCombatSkillTransferStats(state.combatSkills || createDefaultCombatSkills());

    const skills = state.skills || createDefaultSkills();
    const maxSkillPts = getSkillPointsForLevel(level);
    const skillCap = getSkillCapForLevel(level);
    const usedSkills = getUsedSkillPoints(skills);
    const aptIds = (state.selectedAptitudes || []).map(getAptitudeItemId);
    const overCapSkill = SKILL_DEFS.find(s => (skills[s.key] || 0) > skillCap);
    const blockedInvestSkill = SKILL_DEFS.find(s => {
        if ((skills[s.key] || 0) <= 0) return false;
        const c = canInvestInSkill(s.key, aptIds);
        return !(typeof c === 'boolean' ? c : Boolean(c && (c.ok ?? c.valid ?? c.allowed)));
    });
    const skillError = usedSkills > maxSkillPts
        ? `Excedeu ${usedSkills}/${maxSkillPts} pts`
        : (overCapSkill ? `${overCapSkill.label} acima do teto +${skillCap}` : (blockedInvestSkill ? `${blockedInvestSkill.label} exige aptidão Químico` : null));

    const lineages = state.selectedLineages || [];
    const linCheck = validateLineageSelection(lineages, Boolean(state.allowLineageCombo));
    const linOk = Boolean(linCheck && (linCheck.valid ?? linCheck.ok));
    const linWarnings = Array.isArray(linCheck?.warnings) ? linCheck.warnings : [];
    const linDetail = !linOk
        ? (linCheck?.reason || 'Seleção inválida')
        : (lineages.length
            ? `${lineages.map(id => {
                const l = getLineageById(id);
                return `${l.name} (${getLineageClassificationLabel(l)})`;
            }).join(' + ')}${linWarnings.length ? ` • ${linWarnings.join(' ')}` : ''}`
            : 'Sem Clã ou Hijutsu (válido)');

    const summary = getSafeAptitudesSummary();
    const chosenEffectsCount = Object.values(state.powerEffectChoices || {})
        .reduce((acc, list) => acc + (Array.isArray(list) ? list.length : 0), 0);
    const totalSocial = getSocialPointsForLevel(level);
    const usedSocial = getUsedSocialPoints();
    const rawName = (document.getElementById('shinobi-name')?.value || '').trim();
    const village = VILLAGES.find(v => v.id === state.selectedVillage) || VILLAGES[0];
    const unlockedCount = getUnlockedTechniques({
        powers: state.characterPowers,
        powerEffectChoices: state.powerEffectChoices || {},
        aptitudes: state.selectedAptitudes || [],
        lineages,
        allowCombo: Boolean(state.allowLineageCombo)
    }).length;

    const checks = [
        {
            ok: true,
            label: '1–2. Conceito & NC',
            detail: `${rawName || 'Desconhecido'} (${village.name}) • NC ${level} (${rank})`
        },
        {
            ok: linOk,
            warn: linOk && linWarnings.length > 0,
            label: '3. Clã / Hijutsu',
            detail: linDetail
        },
        {
            ok: missingMin.length === 0 && usedAttrs === totalPoints,
            warn: missingMin.length === 0 && usedAttrs < totalPoints,
            label: '4. Atributos',
            detail: missingMin.length > 0
                ? `Falta atingir o mínimo ${minAttr} em ${missingMin.length} atributo(s)`
                : (usedAttrs < totalPoints ? `${usedAttrs}/${totalPoints} gastos (${totalPoints - usedAttrs} livre(s))` : `${usedAttrs}/${totalPoints} pontos distribuídos`)
        },
        {
            ok: combatStats.isValid,
            label: '5. Habilidades de Combate',
            detail: combatStats.isValid ? '12/12 bases distribuídas' : `Soma ${combatStats.total}/12 (ajuste para fechar 12)`
        },
        {
            ok: !skillError && usedSkills === maxSkillPts,
            warn: !skillError && usedSkills < maxSkillPts,
            label: '6. Perícias',
            detail: skillError
                ? skillError
                : (usedSkills < maxSkillPts ? `${usedSkills}/${maxSkillPts} pts (${maxSkillPts - usedSkills} livre(s) • teto +${skillCap})` : `${usedSkills}/${maxSkillPts} pontos distribuídos (teto +${skillCap})`)
        },
        {
            ok: summary.freeCount >= FREE_APTITUDES_COUNT,
            warn: summary.freeCount < FREE_APTITUDES_COUNT,
            label: '7–8. Aptidões & Poderes',
            detail: `${summary.freeCount}/${FREE_APTITUDES_COUNT} gratuitas • ${summary.usedOnPowers + summary.paidPP}/${summary.maxPowerPts} PP usados (${summary.remainingPP} PP livre)${chosenEffectsCount > 0 ? ` • ${chosenEffectsCount} efeito(s)` : ''}`
        },
        {
            ok: true,
            label: '9–10. Sociais & Derivados',
            detail: `Sociais ${usedSocial}/${totalSocial} • ${unlockedCount} técnica(s) • ${(state.selectedAbilities || []).length} atalho(s)`
        }
    ];

    const blocking = checks.some(c => !c.ok && !c.warn);
    const hasPending = checks.some(c => c.warn);
    if (badgeEl) {
        if (blocking) {
            badgeEl.textContent = 'Ajuste pendente';
            badgeEl.style.color = '#f87171';
        } else if (hasPending) {
            badgeEl.textContent = 'Atenção / Livres';
            badgeEl.style.color = '#fbbf24';
        } else {
            badgeEl.textContent = 'Pronta para mesa';
            badgeEl.style.color = '#34d399';
        }
    }

    listEl.innerHTML = checks.map(c => {
        const icon = !c.ok && !c.warn ? '✖' : (c.warn ? '!' : '✓');
        const color = !c.ok && !c.warn ? '#f87171' : (c.warn ? '#fbbf24' : '#34d399');
        return `
            <div style="display:flex; align-items:flex-start; gap:8px; background:rgba(15,12,28,0.58); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:7px 9px;">
                <span style="font-weight:900; color:${color}; width:14px; text-align:center; flex-shrink:0;">${icon}</span>
                <div style="min-width:0; flex:1;">
                    <div style="font-size:0.74rem; font-weight:700; color:#fff;">${c.label}</div>
                    <div style="font-size:0.68rem; color:${color === '#f87171' ? '#fca5a5' : '#cbd5e1'};">${escapeHTML(c.detail)}</div>
                </div>
            </div>
        `;
    }).join('');
}

export function updateResourcePreviews() {
    renderNcBudgetSummary();
    updateSharedPPBanner();
    renderDerivedValuesPanel();
    renderSheetReviewPanel();
}

export function bindConceptReviewListeners() {
    ['shinobi-name', 'shinobi-description'].forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.dataset.reviewBound) {
            el.dataset.reviewBound = '1';
            el.addEventListener('input', () => renderSheetReviewPanel());
        }
    });
}

export function renderNcSelector() {
    const select = document.getElementById('nc-selector');
    if (!select) return;

    bindConceptReviewListeners();

    select.innerHTML = Object.entries(LEVEL_RANK_TABLE).map(([lvl, info]) =>
        `<option value="${lvl}">NC ${lvl} — ${info.rank} (${info.totalPoints} pts | Mín. ${getMinAttributeForLevel(Number(lvl))})</option>`
    ).join('');
    select.value = String(state.selectedLevel || 4);

    renderNcBudgetSummary();

    if (!select.dataset.bound) {
        select.dataset.bound = '1';
        select.addEventListener('change', () => {
            const newLevel = parseInt(select.value, 10) || 4;
            state.selectedLevel = newLevel;

            const { totalPoints } = getRankAndPointsForLevel(newLevel);
            const maxAttr = getMaxAttributeCapForLevel(newLevel);
            ATTRIBUTE_DEFS.forEach(a => {
                state.characterAttributes[a.key] = Math.min(maxAttr, state.characterAttributes[a.key] || 0);
            });
            if (getUsedAttributePoints() > totalPoints) {
                ATTRIBUTE_DEFS.forEach(a => { state.characterAttributes[a.key] = 0; });
            }

            const socialCap = getSocialCapForLevel(newLevel);
            const maxSocialPts = getSocialPointsForLevel(newLevel);
            SOCIAL_ATTR_DEFS.forEach(s => {
                state.socialAttributes[s.key] = Math.min(socialCap, state.socialAttributes[s.key] || 0);
            });
            if (getUsedSocialPoints() > maxSocialPts) {
                state.socialAttributes = createDefaultSocialAttributes();
            }

            pruneInvalidSelections();
            updateResourcePreviews();
            if (typeof document !== 'undefined') {
                document.dispatchEvent(new CustomEvent('shinobi:lobby-nc-changed'));
            }
        });
    }
}

export function renderVillageSelector() {
    const container = document.getElementById('village-selector');
    if (!container) return;
    container.innerHTML = VILLAGES.map(v => `
        <button type="button" data-village="${v.id}" class="village-btn ${v.id === state.selectedVillage ? 'active' : ''}">
            <span>${v.symbol}</span>
            <span>${v.name}</span>
        </button>
    `).join('');

    container.querySelectorAll('.village-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.selectedVillage = btn.dataset.village;
            renderVillageSelector();
            renderSheetReviewPanel();
        });
    });
}

export function updateMasterLobbyToggle() {
    const chk = document.getElementById('chk-is-master');
    const charSec = document.getElementById('character-creation-section');
    const notice = document.getElementById('master-lobby-notice');
    if (!chk || !charSec || !notice) return;
    if (chk.checked) {
        charSec.classList.add('hidden');
        notice.classList.remove('hidden');
    } else {
        charSec.classList.remove('hidden');
        notice.classList.add('hidden');
    }
}