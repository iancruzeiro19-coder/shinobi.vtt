import {
    ATTRIBUTE_DEFS,
    COMBAT_SKILL_DEFS,
    COMBAT_SKILL_BASE_DEFAULT,
    COMBAT_SKILL_MAX_TRANSFER,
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
    getAttributesBelowMinimum
} from '../dados/regras.js';
import {
    SKILL_DEFS,
    createDefaultSkills,
    getSkillPointsForLevel,
    getSkillCapForLevel,
    getSkillBaseLevel,
    getSkillInvested,
    getSkillFinalLevel,
    getUsedSkillPoints,
    canInvestInSkill
} from '../dados/pericias.js';
import {
    LINEAGE_NONE,
    CLAN_DEFS,
    HIJUTSU_DEFS,
    getLineageById,
    getLineageClassificationLabel,
    validateLineageSelection
} from '../dados/linhagens.js';
import {
    getAvailablePowers,
    getEffectivePowerCap
} from '../dados/poderes.js';
import {
    getPowerProgressionRule,
    getMaxEffectChoicesForPower,
    getEffectsForPower,
    getPowerEffectById,
    getAutoTechniquesForPower,
    checkEffectChoiceEligibility,
    sanitizePowerEffectChoice
} from '../dados/efeitosPoderes.js';
import {
    FREE_APTITUDES_COUNT,
    APTITUDE_PP_COST,
    APTITUDE_DEFS,
    getAptitudeById,
    isGeninNC4Reachable,
    checkAptitudePrerequisites
} from '../dados/aptidoes.js';
import { getUnlockedTechniques, getTechniqueShortcutKey } from '../dados/tecnicas.js';
import { state } from '../estado/estadoGlobal.js';
import { escapeHTML, showToast } from './notificacoes.js';
import {
    renderActiveTechniquesChecklist,
    updateTechniquePreviewUI,
    updateDiceTrayUI
} from './mesaUI.js';
import {
    getAptitudeItemId,
    getUsedAttributePoints,
    getUsedSocialPoints,
    buildPrereqContext,
    getSafeAptitudesSummary,
    pruneInvalidSelections,
    renderDerivedValuesPanel,
    renderSheetReviewPanel,
    updateSharedPPBanner,
    updateResourcePreviews,
    renderNcSelector,
    renderVillageSelector,
    updateMasterLobbyToggle
} from './lobbyResumo.js';

export {
    getUsedAttributePoints,
    getUsedSocialPoints,
    renderNcSelector,
    renderVillageSelector,
    updateMasterLobbyToggle
};

let aptitudeFilter = 'all';
let skillFilter = 'all';
let editingEffectKey = null; // `${powerId}:${choiceId}`

function getClassificationBadgeStyle(classification) {
    switch (classification) {
        case 'Kinjutsu':
            return { bg: 'rgba(248,113,113,0.16)', color: '#fca5a5' };
        case 'Senjutsu':
            return { bg: 'rgba(16,185,129,0.16)', color: '#6ee7b7' };
        case 'Condição Especial':
            return { bg: 'rgba(245,158,11,0.18)', color: '#fde68a' };
        case 'Kekkei Genkai':
            return { bg: 'rgba(56,189,248,0.16)', color: '#7dd3fc' };
        case 'Hijutsu de Clã':
            return { bg: 'rgba(168,85,247,0.18)', color: '#d8b4fe' };
        case 'Hijutsu':
            return { bg: 'rgba(249,115,22,0.16)', color: '#fdba74' };
        default:
            return { bg: 'rgba(148,163,184,0.18)', color: '#cbd5e1' };
    }
}

function getAutomationTag(automation) {
    if (!automation) return { text: 'Manual', bg: 'rgba(245,158,11,0.16)', color: '#fde68a' };
    const cp = Number(automation.cpCost) || 0;
    if (!automation.applyHp && cp > 0) {
        return { text: `${cp} CP + manual`, bg: 'rgba(56,189,248,0.16)', color: '#7dd3fc' };
    }
    return { text: cp > 0 ? `${cp} CP` : '0 CP', bg: 'rgba(168,85,247,0.22)', color: '#e9d5ff' };
}

if (typeof document !== 'undefined' && !window.__shinobiLobbyNcListenerBound) {
    window.__shinobiLobbyNcListenerBound = true;
    document.addEventListener('shinobi:lobby-nc-changed', () => {
        renderPowersBuilder();
        renderAptitudesBuilder();
        renderAttributesBuilder();
        renderCombatSkillsBuilder();
        renderSkillsBuilder();
        renderSocialBuilder();
        renderAbilitiesSelector();
        renderActiveTechniquesChecklist();
        updateResourcePreviews();
        updateTechniquePreviewUI();
        updateDiceTrayUI();
    });
}

export function renderLineageSelector() {
    const container = document.getElementById('lineage-selector');
    if (!container) return;

    if (!Array.isArray(state.selectedLineages)) state.selectedLineages = [];
    const allowCombo = Boolean(state.allowLineageCombo);

    const chkCombo = document.getElementById('chk-allow-lineage-combo');
    if (chkCombo) {
        chkCombo.checked = allowCombo;
        if (!chkCombo.dataset.bound) {
            chkCombo.dataset.bound = '1';
            chkCombo.addEventListener('change', () => {
                state.allowLineageCombo = chkCombo.checked;
                if (!state.allowLineageCombo) {
                    const recheck = validateLineageSelection(state.selectedLineages, false);
                    if (!recheck.valid) {
                        state.selectedLineages = recheck.normalized;
                        showToast(recheck.reason || 'Combinação ajustada para a regra padrão.', 'info');
                    } else {
                        state.selectedLineages = recheck.normalized;
                    }
                }
                pruneInvalidSelections();
                renderLineageSelector();
                renderPowersBuilder();
                renderAptitudesBuilder();
                renderSkillsBuilder();
                renderAbilitiesSelector();
                renderActiveTechniquesChecklist();
                updateResourcePreviews();
                updateTechniquePreviewUI();
            });
        }
    }

    const badge = document.getElementById('lineage-badge');
    if (badge) {
        if (state.selectedLineages.length === 0) {
            badge.textContent = 'Nenhum';
            badge.style.color = '#94a3b8';
        } else {
            badge.textContent = state.selectedLineages
                .map(id => getLineageById(id)?.name || id)
                .join(' + ');
            badge.style.color = '#38bdf8';
        }
    }

    const statusEl = document.getElementById('lineage-status');
    const valCheck = validateLineageSelection(state.selectedLineages, allowCombo);
    const valOk = Boolean(valCheck && (valCheck.valid ?? valCheck.ok));
    const warnings = Array.isArray(valCheck?.warnings) ? valCheck.warnings : [];
    if (statusEl) {
        if (!valOk) {
            statusEl.textContent = valCheck?.reason || valCheck?.message || 'Combinação inválida pela regra padrão.';
            statusEl.style.color = '#f87171';
        } else if (state.selectedLineages.length === 0) {
            statusEl.textContent = 'Sem Clã ou Hijutsu selecionado (padrão válido, 0 PP).';
            statusEl.style.color = '#94a3b8';
        } else {
            const names = state.selectedLineages.map(id => {
                const l = getLineageById(id);
                const clsLabel = getLineageClassificationLabel(l);
                return `${l?.name || id} (${clsLabel})`;
            }).join(' + ');
            statusEl.textContent = warnings.length > 0
                ? `Ativo: ${names} • ${warnings.join(' ')}`
                : `Ativo: ${names} • 0 PP • Acesso exclusivo liberado`;
            statusEl.style.color = warnings.length > 0 ? '#fbbf24' : '#34d399';
        }
    }

    const noneLabel = LINEAGE_NONE?.name || 'Sem Clã ou Hijutsu';
    const noneDesc = LINEAGE_NONE?.desc || LINEAGE_NONE?.subtitle || 'Shinobi sem linhagem sanguínea ou técnica secreta exclusiva.';

    const renderGroup = (title, items, accentColor) => `
        <div style="margin-top:8px;">
            <div style="font-size:0.66rem; font-weight:800; text-transform:uppercase; letter-spacing:0.06em; color:${accentColor}; margin-bottom:4px;">
                ${title}
            </div>
            <div style="display:flex; flex-direction:column; gap:5px;">
                ${items.map(lin => {
                    const active = state.selectedLineages.includes(lin.id);
                    const desc = lin.desc || lin.subtitle || lin.detail || '';
                    const clsLabel = getLineageClassificationLabel(lin);
                    const clsStyle = getClassificationBadgeStyle(clsLabel);

                    const extraBadges = [];
                    if (lin.rules?.complementary) {
                        extraBadges.push({ text: 'Complementar', bg: 'rgba(16,185,129,0.14)', color: '#6ee7b7' });
                    }
                    if (lin.rules?.requires?.length) {
                        const reqText = allowCombo
                            ? 'Liberado (Mestre)'
                            : `Requer ${lin.rules.requires.map(id => getLineageById(id).name).join(', ')}`;
                        extraBadges.push({
                            text: reqText,
                            bg: allowCombo ? 'rgba(56,189,248,0.14)' : 'rgba(245,158,11,0.16)',
                            color: allowCombo ? '#7dd3fc' : '#fde68a'
                        });
                    }

                    return `
                        <button type="button" data-lineage-id="${escapeHTML(lin.id)}" class="village-btn ${active ? 'active' : ''}" style="justify-content:space-between; align-items:flex-start; flex-direction:column; gap:3px;">
                            <div style="display:flex; justify-content:space-between; width:100%; align-items:center; gap:6px; flex-wrap:wrap;">
                                <span style="font-weight:700; color:#fff;">${escapeHTML(lin.name)}</span>
                                <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">
                                    <span style="font-size:0.61rem; font-weight:700; padding:1px 6px; border-radius:6px; background:${clsStyle.bg}; color:${clsStyle.color};">${escapeHTML(clsLabel)}</span>
                                    ${extraBadges.map(b => `<span style="font-size:0.6rem; font-weight:700; padding:1px 6px; border-radius:6px; background:${b.bg}; color:${b.color};">${escapeHTML(b.text)}</span>`).join('')}
                                </div>
                            </div>
                            ${desc ? `<span style="font-size:0.68rem; color:#94a3b8; font-weight:400; text-align:left;">${escapeHTML(desc)}</span>` : ''}
                            ${lin.source ? `<span style="font-size:0.61rem; color:#64748b; font-weight:600;">Origem: ${escapeHTML(lin.source)}</span>` : ''}
                        </button>
                    `;
                }).join('')}
            </div>
        </div>
    `;

    container.innerHTML = `
        <button type="button" data-lineage-id="NONE" class="village-btn ${state.selectedLineages.length === 0 ? 'active' : ''}" style="justify-content:space-between; align-items:flex-start; flex-direction:column; gap:2px; width:100%;">
            <div style="display:flex; justify-content:space-between; width:100%; align-items:center; gap:6px;">
                <span style="font-weight:700; color:#fff;">${escapeHTML(noneLabel)}</span>
                <span style="font-size:0.63rem; padding:1px 6px; border-radius:6px; background:rgba(148,163,184,0.18); color:#cbd5e1;">Padrão</span>
            </div>
            <span style="font-size:0.68rem; color:#94a3b8; font-weight:400; text-align:left;">${escapeHTML(noneDesc)}</span>
        </button>
        ${renderGroup('Clãs (Linhagens)', CLAN_DEFS, '#38bdf8')}
        ${renderGroup('Hijutsus & Opções Especiais', HIJUTSU_DEFS, '#fbbf24')}
    `;

    container.querySelectorAll('[data-lineage-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.lineageId;
            const isAlreadySelected = state.selectedLineages.includes(id);

            if (id === 'NONE') {
                state.selectedLineages = [];
            } else if (!state.allowLineageCombo) {
                if (isAlreadySelected) {
                    const next = state.selectedLineages.filter(x => x !== id);
                    const cleaned = next.filter(x => {
                        const reqs = getLineageById(x).rules?.requires || [];
                        return reqs.every(r => next.includes(r));
                    });
                    if (cleaned.length < next.length) {
                        const removedNames = next
                            .filter(x => !cleaned.includes(x))
                            .map(x => getLineageById(x).name)
                            .join(', ');
                        showToast(`${removedNames} foi removido pois depende de ${getLineageById(id).name}.`, 'info');
                    }
                    state.selectedLineages = cleaned;
                } else {
                    const clickedDef = getLineageById(id);
                    const next = [...state.selectedLineages, id];
                    const check = validateLineageSelection(next, false);
                    if (check.valid) {
                        state.selectedLineages = check.normalized;
                    } else if (clickedDef.rules?.requires?.length) {
                        showToast(check.reason, 'error');
                        return;
                    } else {
                        const keptOthers = state.selectedLineages.filter(x =>
                            Boolean(getLineageById(x).rules?.complementary)
                        );
                        const swapped = [...keptOthers, id];
                        const swapCheck = validateLineageSelection(swapped, false);
                        if (!swapCheck.valid) {
                            showToast(swapCheck.reason, 'error');
                            return;
                        }
                        state.selectedLineages = swapCheck.normalized;
                    }
                }
            } else {
                const next = isAlreadySelected
                    ? state.selectedLineages.filter(x => x !== id)
                    : [...state.selectedLineages, id];
                const check = validateLineageSelection(next, true);
                const ok = Boolean(check && (check.valid ?? check.ok));
                if (!ok) {
                    showToast(check?.reason || check?.message || 'Combinação de Clã/Hijutsu não permitida.', 'error');
                    return;
                }
                state.selectedLineages = check.normalized;
            }

            pruneInvalidSelections();
            renderLineageSelector();
            renderPowersBuilder();
            renderAptitudesBuilder();
            renderSkillsBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateResourcePreviews();
            updateTechniquePreviewUI();
            updateDiceTrayUI();
        });
    });

    renderSheetReviewPanel();
}

export function renderSkillsBuilder() {
    const container = document.getElementById('skills-builder-list');
    const filterBar = document.getElementById('skills-filter-bar');
    if (!container) return;

    if (!state.skills) state.skills = createDefaultSkills();
    const level = state.selectedLevel || 4;
    const totalPts = getSkillPointsForLevel(level);
    const skillCap = getSkillCapForLevel(level);
    const usedPts = getUsedSkillPoints(state.skills);
    const remaining = Math.max(0, totalPts - usedPts);
    const aptIds = (state.selectedAptitudes || []).map(getAptitudeItemId);

    const badge = document.getElementById('skills-points-badge');
    if (badge) {
        badge.textContent = `${remaining} / ${totalPts}`;
        badge.style.color = remaining === 0 ? '#34d399' : '#22d3ee';
    }

    const hintEl = document.getElementById('skills-cap-hint');
    if (hintEl) {
        hintEl.innerHTML = `Inicial = ½ Atributo (↑) • Máx. <strong>+${skillCap}</strong> por perícia no NC ${level}`;
    }

    const statusEl = document.getElementById('skills-status-text');
    if (statusEl) {
        statusEl.textContent = remaining === 0
            ? 'Todos os pontos de perícia distribuídos.'
            : `${remaining} ponto(s) livre(s) • Perícias sem treino permanecem visíveis na ficha.`;
        statusEl.style.color = remaining === 0 ? '#34d399' : '#94a3b8';
    }

    if (filterBar) {
        const filters = [
            { id: 'all', label: `Todas (${SKILL_DEFS.length})` },
            { id: 'training', label: 'Treino obrig.' },
            { id: 'armor', label: 'Pen. Armadura' },
            { id: 'invested', label: 'Treinadas' }
        ];
        filterBar.innerHTML = filters.map(f => `
            <button type="button" data-skill-filter="${f.id}" style="font-size:0.68rem; font-weight:700; padding:3px 8px; border-radius:6px; cursor:pointer; border:1px solid ${skillFilter === f.id ? '#22d3ee' : 'rgba(255,255,255,0.12)'}; background:${skillFilter === f.id ? 'rgba(34,211,238,0.18)' : 'rgba(15,12,28,0.6)'}; color:${skillFilter === f.id ? '#a5f3fc' : '#94a3b8'};">
                ${f.label}
            </button>
        `).join('');

        filterBar.querySelectorAll('[data-skill-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                skillFilter = btn.dataset.skillFilter;
                renderSkillsBuilder();
            });
        });
    }

    const visibleSkills = SKILL_DEFS.filter(s => {
        if (skillFilter === 'training') return Boolean(s.requiresTraining);
        if (skillFilter === 'armor') return Boolean(s.armorPenalty);
        if (skillFilter === 'invested') return getSkillInvested(s.key, state.skills) > 0;
        return true;
    });

    container.innerHTML = visibleSkills.length > 0 ? visibleSkills.map(skill => {
        const baseVal = getSkillBaseLevel(skill.key, state.characterAttributes);
        const invested = getSkillInvested(skill.key, state.skills);
        const finalVal = getSkillFinalLevel(skill.key, state.skills, state.characterAttributes);
        const investCheck = canInvestInSkill(skill.key, aptIds);
        const canInvest = typeof investCheck === 'boolean'
            ? investCheck
            : Boolean(investCheck && (investCheck.ok ?? investCheck.valid ?? investCheck.allowed));
        const lockReason = typeof investCheck === 'object' ? (investCheck?.reason || '') : '';

        const canDec = invested > 0;
        const canInc = canInvest && invested < skillCap && remaining > 0;
        const untrainedBlocked = Boolean(skill.requiresTraining && invested === 0);

        const tags = [];
        if (skill.requiresTraining) {
            tags.push(untrainedBlocked
                ? { text: 'Treino obrig. (bloq.)', bg: 'rgba(248,113,113,0.16)', color: '#fca5a5' }
                : { text: 'Treinada ✓', bg: 'rgba(16,185,129,0.16)', color: '#34d399' }
            );
        }
        if (skill.armorPenalty) {
            tags.push({ text: 'Pen. Armadura', bg: 'rgba(245,158,11,0.15)', color: '#fde68a' });
        }
        if (!canInvest) {
            tags.push({ text: lockReason || 'Exige Químico (INT 8)', bg: 'rgba(168,85,247,0.18)', color: '#e9d5ff' });
        }

        return `
            <div class="attr-row" style="opacity:${!canInvest ? '0.68' : '1'};">
                <div style="min-width:0; flex:1; padding-right:6px;">
                    <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span style="font-weight:700; font-size:0.8rem; color:#fff;">${escapeHTML(skill.label)}</span>
                        <span style="font-size:0.62rem; color:#94a3b8; background:rgba(255,255,255,0.06); padding:1px 5px; border-radius:4px;">${escapeHTML(skill.attrLabel || skill.attrKey.toUpperCase())}</span>
                        ${tags.map(t => `<span style="font-size:0.61rem; font-weight:700; padding:1px 5px; border-radius:4px; background:${t.bg}; color:${t.color};">${escapeHTML(t.text)}</span>`).join('')}
                    </div>
                    <div style="font-size:0.67rem; color:#94a3b8; margin-top:2px;">
                        Base <strong class="font-mono" style="color:#cbd5e1;">${baseVal}</strong> + Investido <strong class="font-mono" style="color:#22d3ee;">${invested}</strong>/${skillCap}
                    </div>
                </div>
                <div class="attr-controls" style="flex-shrink:0;">
                    <button type="button" class="step-btn" data-skill="${skill.key}" data-delta="-1" ${!canDec ? 'disabled' : ''}>-</button>
                    <span class="font-mono" style="font-weight:800; font-size:0.85rem; width:18px; text-align:center; color:${invested > 0 ? '#22d3ee' : '#94a3b8'};">${invested}</span>
                    <button type="button" class="step-btn" data-skill="${skill.key}" data-delta="1" ${!canInc ? 'disabled' : ''}>+</button>
                    <span class="font-mono" title="Nível Final (${baseVal} base + ${invested} investido)" style="margin-left:5px; padding:2px 6px; border-radius:6px; background:${untrainedBlocked ? 'rgba(248,113,113,0.12)' : 'rgba(34,211,238,0.14)'}; border:1px solid ${untrainedBlocked ? 'rgba(248,113,113,0.32)' : 'rgba(34,211,238,0.34)'}; color:${untrainedBlocked ? '#fca5a5' : '#67e8f9'}; font-weight:800; font-size:0.75rem; min-width:34px; text-align:center;">
                        ${finalVal}
                    </span>
                </div>
            </div>
        `;
    }).join('') : '<div style="font-size:0.74rem; color:#94a3b8; text-align:center; padding:14px 8px;">Nenhuma perícia encontrada neste filtro.</div>';

    container.querySelectorAll('[data-skill]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.skill;
            const delta = parseInt(btn.dataset.delta, 10);
            const cur = state.skills[key] || 0;
            const curUsed = getUsedSkillPoints(state.skills);
            const investCheck = canInvestInSkill(key, aptIds);
            const canInvest = typeof investCheck === 'boolean'
                ? investCheck
                : Boolean(investCheck && (investCheck.ok ?? investCheck.valid ?? investCheck.allowed));

            if (delta > 0) {
                if (!canInvest) {
                    showToast((typeof investCheck === 'object' && investCheck?.reason) || 'Você precisa da aptidão Químico (INT 8) para investir em Venefício.', 'error');
                    return;
                }
                if (cur < skillCap && curUsed < totalPts) {
                    state.skills[key] = cur + 1;
                }
            } else if (delta < 0 && cur > 0) {
                state.skills[key] = cur - 1;
            }

            renderSkillsBuilder();
            renderSheetReviewPanel();
            updateDiceTrayUI();
        });
    });

    renderSheetReviewPanel();
}

export function renderAptitudesBuilder() {
    const freeContainer = document.getElementById('aptitudes-free-list');
    const paidContainer = document.getElementById('aptitudes-paid-list');
    const catalogContainer = document.getElementById('aptitudes-catalog-list');
    const filterBar = document.getElementById('aptitudes-filter-bar');
    if (!freeContainer || !paidContainer || !catalogContainer) return;

    if (!Array.isArray(state.selectedAptitudes)) state.selectedAptitudes = [];
    const summary = getSafeAptitudesSummary();

    const freeBadge = document.getElementById('aptitudes-free-badge');
    if (freeBadge) {
        freeBadge.textContent = `${summary.freeCount} / ${FREE_APTITUDES_COUNT}`;
        freeBadge.style.color = summary.freeCount >= FREE_APTITUDES_COUNT ? '#34d399' : '#fbbf24';
    }

    const ppCostBadge = document.getElementById('aptitudes-pp-cost-badge');
    if (ppCostBadge) {
        ppCostBadge.textContent = `${summary.paidPP} PP`;
        ppCostBadge.style.color = summary.paidPP > 0 ? '#c084fc' : '#94a3b8';
    }

    const statusEl = document.getElementById('aptitudes-status-text');
    if (statusEl) {
        const freeSlotsLeft = Math.max(0, FREE_APTITUDES_COUNT - summary.freeCount);
        if (freeSlotsLeft > 0) {
            statusEl.textContent = `Falta(m) ${freeSlotsLeft} aptidão(ões) gratuita(s) • Saldo PP livre: ${summary.remainingPP}`;
            statusEl.style.color = '#fbbf24';
        } else {
            statusEl.textContent = `3/3 gratuitas completas • Adicionais: ${summary.paidCount} (${summary.paidPP} PP) • PP livre: ${summary.remainingPP}`;
            statusEl.style.color = '#34d399';
        }
    }

    const renderSelectedRow = (item, globalIndex, isPaid) => {
        const apt = getAptitudeById(getAptitudeItemId(item));
        const name = apt?.name || String(getAptitudeItemId(item));
        return `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; background:rgba(15,12,28,0.7); border:1px solid rgba(255,255,255,0.08); border-radius:6px; padding:4px 6px; font-size:0.72rem;">
                <span style="color:#fff; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(name)}</span>
                <button type="button" data-remove-apt-idx="${globalIndex}" title="Remover aptidão" style="background:none; border:none; color:${isPaid ? '#f472b6' : '#f87171'}; cursor:pointer; font-weight:800; font-size:0.75rem; padding:0 3px;">
                    ×
                </button>
            </div>
        `;
    };

    freeContainer.innerHTML = summary.freeList.length > 0
        ? summary.freeList.map((item, idx) => renderSelectedRow(item, idx, false)).join('')
        : '<div style="font-size:0.69rem; color:#64748b; font-style:italic;">Nenhuma gratuita selecionada</div>';

    paidContainer.innerHTML = summary.paidList.length > 0
        ? summary.paidList.map((item, idx) => renderSelectedRow(item, FREE_APTITUDES_COUNT + idx, true)).join('')
        : `<div style="font-size:0.69rem; color:#64748b; font-style:italic;">Nenhuma comprada (${APTITUDE_PP_COST} PP cada)</div>`;

    if (filterBar) {
        const filters = [
            { id: 'all', label: 'Todas' },
            { id: 'eligible', label: 'Disponíveis agora' },
            { id: 'lineage', label: 'Clã / Hijutsu' },
            { id: 'general', label: 'Gerais' }
        ];
        filterBar.innerHTML = filters.map(f => `
            <button type="button" data-apt-filter="${f.id}" style="font-size:0.68rem; font-weight:700; padding:3px 8px; border-radius:6px; cursor:pointer; border:1px solid ${aptitudeFilter === f.id ? '#a855f7' : 'rgba(255,255,255,0.12)'}; background:${aptitudeFilter === f.id ? 'rgba(168,85,247,0.24)' : 'rgba(15,12,28,0.6)'}; color:${aptitudeFilter === f.id ? '#e9d5ff' : '#94a3b8'};">
                ${f.label}
            </button>
        `).join('');

        filterBar.querySelectorAll('[data-apt-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                aptitudeFilter = btn.dataset.aptFilter;
                renderAptitudesBuilder();
            });
        });
    }

    const countsById = {};
    state.selectedAptitudes.forEach(item => {
        const id = getAptitudeItemId(item);
        countsById[id] = (countsById[id] || 0) + 1;
    });

    const isFreeMode = summary.freeCount < FREE_APTITUDES_COUNT;
    const canAffordNext = isFreeMode || summary.remainingPP >= APTITUDE_PP_COST;
    const ctx = buildPrereqContext(state.selectedAptitudes);

    const filteredDefs = APTITUDE_DEFS.filter(apt => {
        if (aptitudeFilter === 'lineage') return Boolean(apt.lineageReq);
        if (aptitudeFilter === 'general') return !apt.lineageReq;
        if (aptitudeFilter === 'eligible') {
            const check = checkAptitudePrerequisites(apt, ctx);
            return Boolean(check && (check.ok ?? check.valid ?? check.met ?? check.passed));
        }
        return true;
    });

    catalogContainer.innerHTML = filteredDefs.length > 0 ? filteredDefs.map(apt => {
        const ownedCount = countsById[apt.id] || 0;
        const reqCheck = checkAptitudePrerequisites(apt, ctx);
        const reqOk = Boolean(reqCheck && (reqCheck.ok ?? reqCheck.valid ?? reqCheck.met ?? reqCheck.passed));
        const reqReason = reqCheck?.reason || reqCheck?.message || '';
        const alreadyBlocked = ownedCount > 0 && !apt.repeatable;
        const canAdd = reqOk && !alreadyBlocked && canAffordNext;

        const tags = [];
        if (apt.lineageReq) {
            const reqArr = Array.isArray(apt.lineageReq) ? apt.lineageReq : [apt.lineageReq];
            const names = reqArr.map(id => getLineageById(id)?.name || id).join('/');
            tags.push(names);
        } else if (apt.category) {
            tags.push(apt.category);
        }
        if (apt.hpBonus) tags.push(`+${apt.hpBonus} HP`);
        if (apt.cpBonus) tags.push(`+${apt.cpBonus} CP`);
        if (apt.repeatable) tags.push('Repetível');
        if ((apt.restricted || apt.lineageReq || apt.reqText) && isGeninNC4Reachable(apt)) {
            tags.push('Elegível Genin NC4');
        }

        const desc = apt.desc || apt.detail || apt.subtitle || '';
        const btnLabel = alreadyBlocked
            ? 'Adquirida'
            : (isFreeMode ? 'Grátis' : `+ ${APTITUDE_PP_COST} PP`);

        return `
            <div class="attr-row" style="align-items:flex-start; opacity:${!reqOk && !ownedCount ? '0.68' : '1'};">
                <div style="min-width:0; flex:1; padding-right:8px;">
                    <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                        <span style="font-weight:700; font-size:0.8rem; color:#fff;">${escapeHTML(apt.name)}${ownedCount > 1 ? ` ×${ownedCount}` : ''}</span>
                        ${tags.map(t => `<span style="font-size:0.62rem; color:#e9d5ff; background:rgba(147,51,234,0.2); padding:1px 5px; border-radius:4px;">${escapeHTML(t)}</span>`).join('')}
                    </div>
                    ${desc ? `<div style="font-size:0.68rem; color:#94a3b8; margin-top:2px;">${escapeHTML(desc)}</div>` : ''}
                    ${apt.reqText ? `<div style="font-size:0.66rem; color:${reqOk ? '#34d399' : '#fbbf24'}; margin-top:2px;">Req: ${escapeHTML(apt.reqText)}${!reqOk && reqReason ? ` — ${escapeHTML(reqReason)}` : ''}</div>` : (!reqOk && reqReason ? `<div style="font-size:0.66rem; color:#f87171; margin-top:2px;">${escapeHTML(reqReason)}</div>` : '')}
                </div>
                <div class="attr-controls" style="flex-shrink:0;">
                    <button type="button" data-add-apt="${escapeHTML(apt.id)}" ${!canAdd ? 'disabled' : ''} style="padding:4px 9px; border-radius:7px; border:1px solid ${canAdd ? 'rgba(168,85,247,0.55)' : 'rgba(255,255,255,0.1)'}; background:${canAdd ? 'rgba(168,85,247,0.22)' : 'rgba(15,12,28,0.5)'}; color:${canAdd ? '#f3e8ff' : '#64748b'}; font-size:0.7rem; font-weight:700; cursor:${canAdd ? 'pointer' : 'not-allowed'}; white-space:nowrap;">
                        ${btnLabel}
                    </button>
                </div>
            </div>
        `;
    }).join('') : '<div style="font-size:0.74rem; color:#94a3b8; text-align:center; padding:14px 8px;">Nenhuma aptidão corresponde ao filtro atual.</div>';

    [freeContainer, paidContainer].forEach(listEl => {
        listEl.querySelectorAll('[data-remove-apt-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.removeAptIdx, 10);
                if (Number.isNaN(idx)) return;
                state.selectedAptitudes.splice(idx, 1);
                pruneInvalidSelections();
                renderAptitudesBuilder();
                renderSkillsBuilder();
                renderPowersBuilder();
                renderAbilitiesSelector();
                renderActiveTechniquesChecklist();
                updateResourcePreviews();
                updateTechniquePreviewUI();
                updateDiceTrayUI();
            });
        });
    });

    catalogContainer.querySelectorAll('[data-add-apt]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.addApt;
            const apt = getAptitudeById(id);
            if (!apt) return;

            const curSummary = getSafeAptitudesSummary();
            const needPP = curSummary.freeCount >= FREE_APTITUDES_COUNT;
            if (needPP && curSummary.remainingPP < APTITUDE_PP_COST) {
                showToast(`PP insuficiente! Você precisa de ${APTITUDE_PP_COST} Pontos de Poder disponíveis.`, 'error');
                return;
            }

            const check = checkAptitudePrerequisites(apt, buildPrereqContext(state.selectedAptitudes));
            const ok = Boolean(check && (check.ok ?? check.valid ?? check.met ?? check.passed));
            if (!ok) {
                showToast(check?.reason || check?.message || 'Pré-requisitos não atendidos.', 'error');
                return;
            }

            state.selectedAptitudes.push(apt.id);
            renderAptitudesBuilder();
            renderSkillsBuilder();
            renderPowersBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateResourcePreviews();
            updateTechniquePreviewUI();
            updateDiceTrayUI();
        });
    });

    updateSharedPPBanner();
    renderSheetReviewPanel();
}

export function renderAbilitiesSelector() {
    const container = document.getElementById('abilities-selector');
    if (!container) return;

    const unlocked = getUnlockedTechniques({
        powers: state.characterPowers,
        powerEffectChoices: state.powerEffectChoices || {},
        aptitudes: state.selectedAptitudes || [],
        lineages: state.selectedLineages || [],
        allowCombo: Boolean(state.allowLineageCombo)
    });

    const badge = document.getElementById('abilities-count-badge');
    if (badge) {
        badge.textContent = `${unlocked.length} disp. • ${(state.selectedAbilities || []).length} atalho(s)`;
    }

    if (!unlocked.length) {
        container.innerHTML = '<div style="font-size:0.74rem; color:#94a3b8; padding:8px;">Nenhuma técnica disponível ainda.</div>';
        return;
    }

    container.innerHTML = unlocked.map(ab => {
        const shortcutKey = getTechniqueShortcutKey(ab);
        const active = (state.selectedAbilities || []).includes(shortcutKey);
        const autoTag = getAutomationTag(ab.automation);
        const originTag = ab.basic ? 'Básico' : (ab.sourceLabel || ab.type);

        return `
            <button type="button" data-ability="${escapeHTML(shortcutKey)}" class="village-btn ${active ? 'active' : ''}" style="justify-content:space-between; align-items:flex-start; flex-direction:column; gap:2px;">
                <div style="display:flex; justify-content:space-between; width:100%; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span style="font-weight:700; color:#fff; text-align:left;">${escapeHTML(ab.name)}</span>
                    <div style="display:flex; gap:4px; align-items:center; flex-shrink:0; flex-wrap:wrap;">
                        ${ab.baseEffectName && ab.baseEffectName !== ab.name ? `<span style="font-size:0.6rem; padding:1px 6px; border-radius:6px; background:rgba(148,163,184,0.16); color:#cbd5e1;">${escapeHTML(ab.baseEffectName)}</span>` : ''}
                        <span style="font-size:0.62rem; padding:1px 6px; border-radius:6px; background:rgba(56,189,248,0.16); color:#7dd3fc;">${escapeHTML(originTag)}</span>
                        <span style="font-size:0.62rem; padding:1px 6px; border-radius:6px; background:${autoTag.bg}; color:${autoTag.color};">${escapeHTML(autoTag.text)}</span>
                    </div>
                </div>
                <span style="font-size:0.69rem; color:#94a3b8; font-weight:400; text-align:left;">${escapeHTML(ab.detail || '')}</span>
                ${ab.flavorText ? `<span style="font-size:0.65rem; color:#cbd5e1; font-style:italic; font-weight:400; text-align:left;">"${escapeHTML(ab.flavorText)}"</span>` : ''}
            </button>
        `;
    }).join('');

    container.querySelectorAll('[data-ability]').forEach(btn => {
        btn.addEventListener('click', () => {
            const label = btn.dataset.ability;
            if ((state.selectedAbilities || []).includes(label)) {
                state.selectedAbilities = state.selectedAbilities.filter(item => item !== label);
            } else {
                state.selectedAbilities = [...(state.selectedAbilities || []), label];
            }
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateTechniquePreviewUI();
            renderSheetReviewPanel();
        });
    });

    renderSheetReviewPanel();
}

export function renderCombatSkillsBuilder() {
    const container = document.getElementById('combat-skills-builder-list');
    if (!container) return;

    if (!state.combatSkills) state.combatSkills = createDefaultCombatSkills();
    const stats = getCombatSkillTransferStats(state.combatSkills);

    const badge = document.getElementById('combat-skills-badge');
    if (badge) {
        badge.textContent = `${stats.total} / ${stats.expectedTotal}`;
        badge.style.color = stats.isValid ? '#34d399' : '#fbbf24';
    }

    const statusEl = document.getElementById('combat-skills-status');
    if (statusEl) {
        if (stats.freePoints > 0) {
            statusEl.textContent = `Falta alocar ${stats.freePoints} ponto(s) para fechar 12/12`;
            statusEl.style.color = '#fbbf24';
        } else {
            statusEl.textContent = `Distribuição válida (${stats.added}/${COMBAT_SKILL_MAX_TRANSFER} transferidos)`;
            statusEl.style.color = '#34d399';
        }
    }

    container.innerHTML = COMBAT_SKILL_DEFS.map(skill => {
        const baseVal = state.combatSkills[skill.key] ?? COMBAT_SKILL_BASE_DEFAULT;
        const attrVal = state.characterAttributes[skill.attrKey] || 0;
        const finalVal = getCombatSkillFinal(skill.key, state.combatSkills, state.characterAttributes);
        const canDec = baseVal > 1 && (baseVal > COMBAT_SKILL_BASE_DEFAULT || stats.removed < COMBAT_SKILL_MAX_TRANSFER);
        const canInc = baseVal < 5 && stats.freePoints > 0 && (baseVal < COMBAT_SKILL_BASE_DEFAULT || stats.added < COMBAT_SKILL_MAX_TRANSFER);

        return `
            <div class="attr-row">
                <div style="min-width:0; flex:1;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <i class="fa-solid ${skill.icon}" style="color:${skill.color}; font-size:0.76rem; width:14px;"></i>
                        <span style="font-weight:700; font-size:0.82rem; color:#fff;">${skill.label}</span>
                    </div>
                    <div style="font-size:0.68rem; color:#94a3b8;">${skill.attrLabel}: <strong class="font-mono" style="color:#cbd5e1;">${attrVal}</strong> + Base <strong class="font-mono" style="color:#c084fc;">${baseVal}</strong></div>
                </div>
                <div class="attr-controls">
                    <button type="button" class="step-btn" data-cs="${skill.key}" data-delta="-1" ${!canDec ? 'disabled' : ''}>-</button>
                    <span class="font-mono" style="font-weight:800; font-size:0.88rem; width:18px; text-align:center; color:#c084fc;">${baseVal}</span>
                    <button type="button" class="step-btn" data-cs="${skill.key}" data-delta="1" ${!canInc ? 'disabled' : ''}>+</button>
                    <span class="font-mono" title="Valor Final (${skill.attrLabel} + Base)" style="margin-left:6px; padding:2px 7px; border-radius:6px; background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.35); color:#34d399; font-weight:800; font-size:0.78rem; min-width:54px; text-align:center;">
                        ${finalVal} Final
                    </span>
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('[data-cs]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.cs;
            const delta = parseInt(btn.dataset.delta, 10);
            const cur = state.combatSkills[key] ?? COMBAT_SKILL_BASE_DEFAULT;
            const curStats = getCombatSkillTransferStats(state.combatSkills);

            if (delta > 0 && cur < 5 && curStats.freePoints > 0 && (cur < COMBAT_SKILL_BASE_DEFAULT || curStats.added < COMBAT_SKILL_MAX_TRANSFER)) {
                state.combatSkills[key] = cur + 1;
            } else if (delta < 0 && cur > 1 && (cur > COMBAT_SKILL_BASE_DEFAULT || curStats.removed < COMBAT_SKILL_MAX_TRANSFER)) {
                state.combatSkills[key] = cur - 1;
            }
            pruneInvalidSelections();
            renderCombatSkillsBuilder();
            renderAptitudesBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateResourcePreviews();
            updateTechniquePreviewUI();
        });
    });

    renderDerivedValuesPanel();
    renderSheetReviewPanel();
}

export function renderSocialBuilder() {
    const container = document.getElementById('social-builder-list');
    if (!container) return;

    if (!state.socialAttributes) state.socialAttributes = createDefaultSocialAttributes();
    const level = state.selectedLevel || 4;
    const totalSocial = getSocialPointsForLevel(level);
    const socialCap = getSocialCapForLevel(level);
    const used = getUsedSocialPoints();
    const remaining = Math.max(0, totalSocial - used);

    const ncBadge = document.getElementById('social-nc-badge');
    if (ncBadge) ncBadge.textContent = `NC ${level}`;

    const badge = document.getElementById('social-points-badge');
    if (badge) {
        badge.textContent = `${used} / ${totalSocial}`;
        badge.style.color = remaining === 0 ? '#34d399' : '#f472b6';
    }

    const hintEl = document.getElementById('social-limit-hint');
    if (hintEl) {
        hintEl.innerHTML = `Limite individual: <strong>${socialCap}</strong> • Opcional gastar tudo`;
    }

    const statusEl = document.getElementById('social-status-text');
    if (statusEl) {
        statusEl.textContent = remaining === 0
            ? 'Todos os pontos sociais distribuídos.'
            : `${remaining} ponto(s) social(is) livre(s) (pode deixar sem gastar)`;
        statusEl.style.color = remaining === 0 ? '#34d399' : '#94a3b8';
    }

    container.innerHTML = SOCIAL_ATTR_DEFS.map(s => {
        const val = state.socialAttributes[s.key] || 0;
        const canDec = val > 0;
        const canInc = val < socialCap && remaining > 0;

        return `
            <div class="attr-row">
                <div style="min-width:0; flex:1;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <i class="fa-solid ${s.icon}" style="color:${s.color}; font-size:0.76rem; width:14px;"></i>
                        <span style="font-weight:700; font-size:0.82rem; color:#fff;">${s.label}</span>
                    </div>
                    <div style="font-size:0.68rem; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${s.desc}</div>
                </div>
                <div class="attr-controls">
                    <button type="button" class="step-btn" data-social="${s.key}" data-delta="-1" ${!canDec ? 'disabled' : ''}>-</button>
                    <span class="font-mono" style="font-weight:800; font-size:0.88rem; width:20px; text-align:center; color:${val > 0 ? '#f472b6' : '#94a3b8'};">${val}</span>
                    <button type="button" class="step-btn" data-social="${s.key}" data-delta="1" ${!canInc ? 'disabled' : ''}>+</button>
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('[data-social]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.social;
            const delta = parseInt(btn.dataset.delta, 10);
            const cur = state.socialAttributes[key] || 0;
            const curUsed = getUsedSocialPoints();

            if (delta > 0 && cur < socialCap && curUsed < totalSocial) {
                state.socialAttributes[key] = cur + 1;
            } else if (delta < 0 && cur > 0) {
                state.socialAttributes[key] = cur - 1;
            }
            renderSocialBuilder();
        });
    });

    renderSheetReviewPanel();
}

export function renderAttributesBuilder() {
    const container = document.getElementById('attributes-builder-list');
    if (!container) return;

    const level = state.selectedLevel || 4;
    const { rank, totalPoints } = getRankAndPointsForLevel(level);
    const maxAttr = getMaxAttributeCapForLevel(level);
    const minAttr = getMinAttributeForLevel(level);
    const maxPowerPts = getPowerPointsForLevel(level);
    const missingMin = getAttributesBelowMinimum(state.characterAttributes, level);

    const remaining = totalPoints - getUsedAttributePoints();
    const badge = document.getElementById('points-remaining-badge');
    badge.textContent = `${remaining} / ${totalPoints}`;
    badge.style.color = remaining === 0 ? '#34d399' : '#c084fc';

    const descEl = document.getElementById('lobby-nc-desc');
    if (descEl) {
        descEl.textContent = `NC ${level} (${rank}): distribua ${totalPoints} pontos de atributos e ${maxPowerPts} pontos de poder (Poderes + Aptidões extras).`;
    }
    const hintEl = document.getElementById('attr-limits-hint');
    if (hintEl) {
        hintEl.innerHTML = missingMin.length > 0
            ? `Mínimo obrigatório: <strong style="color:#fbbf24;">${minAttr}</strong> em todos primeiro • Máx: <strong>${maxAttr}</strong>`
            : `Mínimo: <strong>${minAttr}</strong> • Máximo: <strong>${maxAttr} pontos</strong> por atributo`;
    }
    const rankPreviewEl = document.getElementById('preview-level-rank');
    if (rankPreviewEl) {
        rankPreviewEl.textContent = `Nv. ${level} • ${rank}`;
    }

    updateResourcePreviews();

    container.innerHTML = ATTRIBUTE_DEFS.map(attr => {
        const val = state.characterAttributes[attr.key] || 0;
        const needsMin = val < minAttr;
        const canDec = val > 0;
        const canInc = val < maxAttr && remaining > 0 && (missingMin.length === 0 || needsMin);
        const pct = Math.min(100, Math.round((val / maxAttr) * 100));

        return `
            <div class="attr-row">
                <div style="min-width:0; flex:1;">
                    <div style="display:flex; align-items:center; gap:6px;">
                        <i class="fa-solid ${attr.icon}" style="color:${attr.color}; font-size:0.78rem; width:15px;"></i>
                        <span style="font-weight:700; font-size:0.84rem; color:#fff;">${attr.label}</span>
                        ${needsMin ? `<span style="font-size:0.62rem; font-weight:700; color:#fbbf24; background:rgba(245,158,11,0.16); padding:1px 5px; border-radius:4px;">Mín ${minAttr}</span>` : ''}
                    </div>
                    <div style="font-size:0.7rem; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${attr.desc}</div>
                </div>
                <div class="attr-controls">
                    <div style="width:46px; height:6px; border-radius:99px; background:#1e1b33; overflow:hidden; margin-right:6px;">
                        <div style="width:${pct}%; height:100%; background:${needsMin ? '#f59e0b' : '#a855f7'};"></div>
                    </div>
                    <button type="button" class="step-btn" data-attr="${attr.key}" data-delta="-1" ${!canDec ? 'disabled' : ''}>-</button>
                    <span class="font-mono" style="font-weight:800; font-size:0.9rem; width:20px; text-align:center; color:${needsMin ? '#fbbf24' : (val > 0 ? '#c084fc' : '#94a3b8')};">${val}</span>
                    <button type="button" class="step-btn" data-attr="${attr.key}" data-delta="1" ${!canInc ? 'disabled' : ''}>+</button>
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('.step-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.attr;
            const delta = parseInt(btn.dataset.delta, 10);
            const cur = state.characterAttributes[key] || 0;
            const used = getUsedAttributePoints();
            const stillMissingMin = getAttributesBelowMinimum(state.characterAttributes, level).length > 0;

            if (delta > 0 && cur < maxAttr && used < totalPoints && (!stillMissingMin || cur < minAttr)) {
                state.characterAttributes[key] = cur + 1;
            } else if (delta < 0 && cur > 0) {
                state.characterAttributes[key] = cur - 1;
            }
            pruneInvalidSelections();
            renderAttributesBuilder();
            renderCombatSkillsBuilder();
            renderSkillsBuilder();
            renderAptitudesBuilder();
            renderPowersBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateTechniquePreviewUI();
        });
    });
}

function renderPowerProgressionPanel(pw, lvl) {
    const prog = getPowerProgressionRule(pw.id);
    if (!prog || lvl <= 0) return '';

    const parts = [];

    if (prog.hasAutoTechniques) {
        const autoTechs = getAutoTechniquesForPower(pw.id, lvl);
        if (autoTechs.length > 0) {
            parts.push(`
                <div style="margin-top:6px; padding:6px 8px; border-radius:7px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.22);">
                    <div style="font-size:0.65rem; font-weight:800; color:#7dd3fc; text-transform:uppercase; margin-bottom:3px;">Técnicas liberadas automaticamente (Nv. ${lvl})</div>
                    <div style="display:flex; flex-wrap:wrap; gap:4px;">
                        ${autoTechs.map(t => `<span style="font-size:0.64rem; padding:1px 6px; border-radius:5px; background:rgba(56,189,248,0.16); color:#e0f2fe;">${escapeHTML(t.name)} (Nv.${t.requiredLevel || 1})</span>`).join('')}
                    </div>
                </div>
            `);
        }
    }

    if (prog.hasEffectChoices) {
        const maxChoices = getMaxEffectChoicesForPower(pw.id, lvl);
        const chosenList = Array.isArray(state.powerEffectChoices?.[pw.id]) ? state.powerEffectChoices[pw.id] : [];
        const catalog = getEffectsForPower(pw.id);

        const chosenHtml = chosenList.length > 0
            ? chosenList.map(choice => {
                const def = getPowerEffectById(choice.effectId);
                if (!def) return '';
                const editKey = `${pw.id}:${choice.id}`;
                const isEditing = editingEffectKey === editKey;
                const autoTag = getAutomationTag(def.automation);

                return `
                    <div style="background:rgba(15,12,28,0.72); border:1px solid rgba(168,85,247,0.28); border-radius:7px; padding:6px 8px; margin-top:4px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                            <div style="min-width:0; flex:1;">
                                <span style="font-size:0.72rem; font-weight:700; color:#fff;">${escapeHTML(choice.customName || def.name)}</span>
                                ${choice.customName && choice.customName !== def.name ? `<span style="font-size:0.62rem; color:#cbd5e1;"> (${escapeHTML(def.name)})</span>` : ''}
                                <span style="font-size:0.6rem; padding:1px 5px; border-radius:4px; background:rgba(148,163,184,0.16); color:#cbd5e1; margin-left:4px;">Nv.${choice.acquiredAtLevel}</span>
                                <span style="font-size:0.6rem; padding:1px 5px; border-radius:4px; background:${autoTag.bg}; color:${autoTag.color}; margin-left:2px;">${escapeHTML(autoTag.text)}</span>
                            </div>
                            <div style="display:flex; gap:4px; flex-shrink:0;">
                                ${def.allowCustomName !== false ? `<button type="button" data-edit-eff="${escapeHTML(editKey)}" style="font-size:0.62rem; padding:2px 6px; border-radius:5px; border:1px solid rgba(255,255,255,0.16); background:rgba(255,255,255,0.06); color:#e2e8f0; cursor:pointer;">${isEditing ? 'Fechar' : 'Nomear'}</button>` : ''}
                                <button type="button" data-rm-eff-pwr="${escapeHTML(pw.id)}" data-rm-eff-id="${escapeHTML(choice.id)}" style="background:none; border:none; color:#f87171; cursor:pointer; font-weight:800; font-size:0.8rem; padding:0 3px;">×</button>
                            </div>
                        </div>
                        ${def.ruleSummary ? `<div style="font-size:0.64rem; color:#94a3b8; margin-top:2px;"><strong>Regra:</strong> ${escapeHTML(def.ruleSummary)}</div>` : ''}
                        ${choice.flavorText && !isEditing ? `<div style="font-size:0.64rem; color:#cbd5e1; font-style:italic; margin-top:2px;">"${escapeHTML(choice.flavorText)}"</div>` : ''}
                        ${isEditing ? `
                            <div style="margin-top:6px; display:flex; flex-direction:column; gap:5px;">
                                <input type="text" data-eff-name-input="${escapeHTML(editKey)}" value="${escapeHTML(choice.customName || '')}" placeholder="Nome personalizado (ex.: ${escapeHTML(def.name)})" maxlength="48" style="width:100%; padding:4px 7px; border-radius:5px; border:1px solid var(--border-color); background:rgba(10,8,20,0.8); color:#fff; font-size:0.7rem;" />
                                <input type="text" data-eff-flavor-input="${escapeHTML(editKey)}" value="${escapeHTML(choice.flavorText || '')}" placeholder="Descrição narrativa/visual (não altera regras)" maxlength="240" style="width:100%; padding:4px 7px; border-radius:5px; border:1px solid var(--border-color); background:rgba(10,8,20,0.8); color:#fff; font-size:0.7rem;" />
                                <div style="display:flex; justify-content:flex-end;">
                                    <button type="button" data-save-eff-meta="${escapeHTML(editKey)}" data-eff-pwr="${escapeHTML(pw.id)}" data-eff-cid="${escapeHTML(choice.id)}" style="font-size:0.66rem; font-weight:700; padding:3px 9px; border-radius:5px; border:1px solid rgba(16,185,129,0.45); background:rgba(16,185,129,0.18); color:#6ee7b7; cursor:pointer;">Salvar texto</button>
                                </div>
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('')
            : '<div style="font-size:0.65rem; color:#64748b; font-style:italic; margin-top:3px;">Nenhum efeito selecionado ainda.</div>';

        const catalogHtml = catalog.length > 0
            ? catalog.map(def => {
                const check = checkEffectChoiceEligibility(def, {
                    powerId: pw.id,
                    powerLevel: lvl,
                    acquiredAtLevel: lvl,
                    powers: state.characterPowers,
                    aptitudes: state.selectedAptitudes || [],
                    existingChoices: chosenList
                });
                const autoTag = getAutomationTag(def.automation);
                return `
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; padding:4px 6px; border-radius:6px; background:rgba(15,12,28,0.45); border:1px solid rgba(255,255,255,0.06); margin-top:3px; opacity:${check.ok ? '1' : '0.68'};">
                        <div style="min-width:0; flex:1;">
                            <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
                                <span style="font-size:0.69rem; font-weight:700; color:#e2e8f0;">${escapeHTML(def.name)}</span>
                                <span style="font-size:0.59rem; padding:1px 5px; border-radius:4px; background:rgba(148,163,184,0.16); color:#cbd5e1;">${escapeHTML(def.mechanicalType || 'especial')}</span>
                                <span style="font-size:0.59rem; padding:1px 5px; border-radius:4px; background:${autoTag.bg}; color:${autoTag.color};">${escapeHTML(autoTag.text)}</span>
                                <span style="font-size:0.59rem; color:#94a3b8;">Mín. Nv.${def.minLevel || 1}</span>
                            </div>
                            ${def.ruleSummary ? `<div style="font-size:0.63rem; color:#94a3b8;">${escapeHTML(def.ruleSummary)}</div>` : ''}
                            ${!check.ok && check.reason ? `<div style="font-size:0.62rem; color:#fbbf24;">${escapeHTML(check.reason)}</div>` : ''}
                        </div>
                        <button type="button" data-add-eff-pwr="${escapeHTML(pw.id)}" data-add-eff-id="${escapeHTML(def.id)}" ${!check.ok ? 'disabled' : ''} style="font-size:0.64rem; font-weight:700; padding:3px 7px; border-radius:5px; border:1px solid ${check.ok ? 'rgba(168,85,247,0.5)' : 'rgba(255,255,255,0.1)'}; background:${check.ok ? 'rgba(168,85,247,0.2)' : 'rgba(15,12,28,0.4)'}; color:${check.ok ? '#f3e8ff' : '#64748b'}; cursor:${check.ok ? 'pointer' : 'not-allowed'}; flex-shrink:0;">+ Escolher</button>
                    </div>
                `;
            }).join('')
            : '<div style="font-size:0.64rem; color:#64748b; font-style:italic; margin-top:4px;">Nenhum efeito cadastrado no catálogo para este poder ainda.</div>';

        parts.push(`
            <div style="margin-top:6px; padding:7px 8px; border-radius:7px; background:rgba(168,85,247,0.06); border:1px solid rgba(168,85,247,0.2);">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <span style="font-size:0.65rem; font-weight:800; color:#e9d5ff; text-transform:uppercase;">Efeitos escolhidos</span>
                    <span class="font-mono" style="font-size:0.66rem; font-weight:800; color:${chosenList.length >= maxChoices ? '#34d399' : '#fbbf24'};">${chosenList.length} / ${maxChoices}</span>
                </div>
                ${chosenHtml}
                <div style="font-size:0.63rem; font-weight:700; color:#94a3b8; margin-top:6px; text-transform:uppercase;">Catálogo de efeitos</div>
                ${catalogHtml}
            </div>
        `);
    }

    return parts.join('');
}

export function renderPowersBuilder() {
    const container = document.getElementById('powers-builder-list');
    const badge = document.getElementById('power-points-badge');
    if (!container || !badge) return;

    if (!state.powerEffectChoices || typeof state.powerEffectChoices !== 'object') {
        state.powerEffectChoices = {};
    }

    const level = state.selectedLevel || 4;
    const powerLimit = getPowerLimitForLevel(level);
    const maxPowerPoints = getPowerPointsForLevel(level);
    const lineages = state.selectedLineages || [];
    const allowCombo = Boolean(state.allowLineageCombo);
    const summary = getSafeAptitudesSummary();
    const remaining = summary.remainingPP;

    badge.textContent = `${remaining} / ${maxPowerPoints}`;
    badge.style.color = remaining === 0 ? '#34d399' : '#c084fc';

    const titleEl = document.getElementById('powers-title-label');
    if (titleEl) titleEl.textContent = `Poderes Elementares & Artes (${maxPowerPoints} Pontos)`;
    const hintEl = document.getElementById('powers-limit-hint');
    if (hintEl) hintEl.innerHTML = `Máx. <strong>Nv. ${powerLimit}</strong> no Nv. ${level} (metade do NC)`;

    const sharedHintEl = document.getElementById('powers-aptitude-pp-hint');
    if (sharedHintEl) {
        sharedHintEl.innerHTML = `Gastos: <strong style="color:#c084fc;">${summary.usedOnPowers} PP</strong> em Poderes + <strong style="color:#fbbf24;">${summary.paidPP} PP</strong> em Aptidões extras = <strong>${summary.usedOnPowers + summary.paidPP} / ${maxPowerPoints} PP</strong>`;
    }

    const availablePowers = getAvailablePowers(lineages, allowCombo);

    container.innerHTML = availablePowers.map(pw => {
        const lvl = state.characterPowers[pw.id] || 0;
        const effectiveCap = getEffectivePowerCap(pw.id, powerLimit, lineages, allowCombo);
        const isSpecialCapped = effectiveCap < powerLimit;
        const canDec = lvl > 0;
        const canInc = lvl < effectiveCap && remaining > 0;

        const tags = [];
        if (pw.lineageReq) {
            const reqArr = Array.isArray(pw.lineageReq) ? pw.lineageReq : [pw.lineageReq];
            tags.push(reqArr.map(id => getLineageById(id)?.name || id).join('/'));
        }
        if (pw.atkBonus) tags.push(`+${pw.atkBonus} Prec./Nv.`);
        if (pw.dmgBonus) tags.push(`+${pw.dmgBonus} Dano/Nv.`);
        if (pw.hpBonus) tags.push(`+${pw.hpBonus} HP/Nv.`);
        tags.push(`${pw.cpCost} CP`);

        const progressionHtml = renderPowerProgressionPanel(pw, lvl);

        return `
            <div class="attr-row" style="flex-direction:column; align-items:stretch;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <div style="min-width:0; flex:1;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-weight:700; font-size:0.82rem; color:#fff;">${escapeHTML(pw.name)}</span>
                            <span style="font-size:0.65rem; color:#c084fc; background:rgba(147,51,234,0.18); padding:1px 6px; border-radius:5px;">${escapeHTML(tags.join(' • '))}</span>
                            ${isSpecialCapped ? `<span style="font-size:0.62rem; font-weight:700; color:#fde68a; background:rgba(245,158,11,0.18); padding:1px 6px; border-radius:5px;">Máx. Nv. ${effectiveCap} (combinado)</span>` : ''}
                        </div>
                        <div style="font-size:0.68rem; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHTML(pw.subtitle || '')}</div>
                    </div>
                    <div class="attr-controls">
                        <button type="button" class="step-btn" data-power="${pw.id}" data-delta="-1" ${!canDec ? 'disabled' : ''}>-</button>
                        <span class="font-mono" style="font-weight:800; font-size:0.88rem; width:16px; text-align:center; color:${lvl > 0 ? '#c084fc' : '#94a3b8'};">${lvl}</span>
                        <button type="button" class="step-btn" data-power="${pw.id}" data-delta="1" ${!canInc ? 'disabled' : ''}>+</button>
                    </div>
                </div>
                ${progressionHtml}
            </div>
        `;
    }).join('');

    container.querySelectorAll('[data-power]').forEach(btn => {
        btn.addEventListener('click', () => {
            const pid = btn.dataset.power;
            const delta = parseInt(btn.dataset.delta, 10);
            const cur = state.characterPowers[pid] || 0;
            const curSummary = getSafeAptitudesSummary();
            const effectiveCap = getEffectivePowerCap(pid, powerLimit, lineages, allowCombo);

            if (delta > 0 && cur < effectiveCap && curSummary.remainingPP > 0) {
                state.characterPowers[pid] = cur + 1;
            } else if (delta < 0 && cur > 0) {
                state.characterPowers[pid] = cur - 1;
                if (state.characterPowers[pid] === 0) delete state.characterPowers[pid];
            }

            pruneInvalidSelections();
            renderPowersBuilder();
            renderAptitudesBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateResourcePreviews();
            updateTechniquePreviewUI();
            updateDiceTrayUI();
        });
    });

    container.querySelectorAll('[data-add-eff-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            const powerId = btn.dataset.addEffPwr;
            const effectId = btn.dataset.addEffId;
            const def = getPowerEffectById(effectId);
            const powerLevel = state.characterPowers[powerId] || 0;
            const existingChoices = Array.isArray(state.powerEffectChoices[powerId]) ? state.powerEffectChoices[powerId] : [];
            const check = checkEffectChoiceEligibility(def, {
                powerId,
                powerLevel,
                acquiredAtLevel: powerLevel,
                powers: state.characterPowers,
                aptitudes: state.selectedAptitudes || [],
                existingChoices
            });
            if (!check.ok) {
                showToast(check.reason || 'Efeito não disponível.', 'error');
                return;
            }
            const choice = sanitizePowerEffectChoice({
                id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                effectId,
                acquiredAtLevel: powerLevel,
                customName: '',
                flavorText: ''
            }, powerId, powerLevel);
            if (!state.powerEffectChoices[powerId]) state.powerEffectChoices[powerId] = [];
            state.powerEffectChoices[powerId].push(choice);
            renderPowersBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateTechniquePreviewUI();
            renderSheetReviewPanel();
        });
    });

    container.querySelectorAll('[data-rm-eff-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            const powerId = btn.dataset.rmEffPwr;
            const choiceId = btn.dataset.rmEffId;
            if (!Array.isArray(state.powerEffectChoices[powerId])) return;
            state.powerEffectChoices[powerId] = state.powerEffectChoices[powerId].filter(c => c.id !== choiceId);
            if (state.powerEffectChoices[powerId].length === 0) delete state.powerEffectChoices[powerId];
            if (editingEffectKey === `${powerId}:${choiceId}`) editingEffectKey = null;
            pruneInvalidSelections();
            renderPowersBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateTechniquePreviewUI();
            renderSheetReviewPanel();
        });
    });

    container.querySelectorAll('[data-edit-eff]').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.editEff;
            editingEffectKey = editingEffectKey === key ? null : key;
            renderPowersBuilder();
        });
    });

    container.querySelectorAll('[data-save-eff-meta]').forEach(btn => {
        btn.addEventListener('click', () => {
            const editKey = btn.dataset.saveEffMeta;
            const powerId = btn.dataset.effPwr;
            const choiceId = btn.dataset.effCid;
            const list = state.powerEffectChoices[powerId];
            if (!Array.isArray(list)) return;
            const target = list.find(c => c.id === choiceId);
            if (!target) return;
            const nameInput = container.querySelector(`[data-eff-name-input="${CSS.escape(editKey)}"]`);
            const flavorInput = container.querySelector(`[data-eff-flavor-input="${CSS.escape(editKey)}"]`);
            target.customName = String(nameInput?.value || '').trim().slice(0, 48);
            target.flavorText = String(flavorInput?.value || '').trim().slice(0, 240);
            editingEffectKey = null;
            renderPowersBuilder();
            renderAbilitiesSelector();
            renderActiveTechniquesChecklist();
            updateTechniquePreviewUI();
        });
    });

    updateSharedPPBanner();
    renderSheetReviewPanel();
}

export function applyFicha(p) {
    state.characterAttributes = { ...state.characterAttributes, ...(p.attributes || {}) };
    state.combatSkills = { ...createDefaultCombatSkills(), ...(p.combatSkills || {}) };
    state.skills = { ...createDefaultSkills(), ...(p.skills || {}) };
    state.socialAttributes = { ...createDefaultSocialAttributes(), ...(p.socialAttributes || {}) };
    state.selectedLineages = Array.isArray(p.lineages) ? [...p.lineages] : [];
    state.allowLineageCombo = Boolean(p.allowLineageCombo);
    state.characterPowers = { ...(p.powers || {}) };
    state.powerEffectChoices = p.powerEffectChoices && typeof p.powerEffectChoices === 'object'
        ? JSON.parse(JSON.stringify(p.powerEffectChoices))
        : {};
    state.selectedAptitudes = Array.isArray(p.aptitudes) ? [...p.aptitudes] : [];
    state.selectedAbilities = [...(p.abilities || [])];
    state.selectedVillage = p.village || state.selectedVillage;
    state.selectedLevel = p.level || 4;
    state.activeRollTechniques = [];
    editingEffectKey = null;

    document.getElementById('shinobi-name').value = p.name || '';
    const descEl = document.getElementById('shinobi-description');
    if (descEl) descEl.value = p.description || '';
    const ncSelect = document.getElementById('nc-selector');
    if (ncSelect) ncSelect.value = String(state.selectedLevel);

    pruneInvalidSelections({ silent: true });
    renderVillageSelector();
    renderLineageSelector();
    renderAttributesBuilder();
    renderCombatSkillsBuilder();
    renderSkillsBuilder();
    renderSocialBuilder();
    renderPowersBuilder();
    renderAptitudesBuilder();
    renderAbilitiesSelector();
    renderActiveTechniquesChecklist();
    updateResourcePreviews();
    updateTechniquePreviewUI();
    updateDiceTrayUI();
}