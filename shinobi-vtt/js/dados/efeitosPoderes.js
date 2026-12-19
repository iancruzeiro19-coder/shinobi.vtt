/**
 * Catálogo modular de Efeitos e Técnicas por Poder (Shinobi no Sho 4.1b).
 *
 * Mantido inicialmente vazio para receber exclusivamente dados conferidos
 * no Livro Básico 4.1b — sem valores aproximados ou inventados.
 *
 * Convenções:
 * - POWER_PROGRESSION_DEFS[powerId]: define individualmente como cada Poder evolui
 *   (sem depender de o Poder ser de Clã, Hijutsu ou comum, e sem presumir
 *   "1 escolha por nível" como padrão implícito).
 * - `mechanicalType`: natureza real da técnica ('dano' | 'cura' | 'defesa' | 'suporte' | 'especial'),
 *   totalmente independente de haver ou não automação.
 * - `automation`: `null` por padrão (resolução manual). Só preencher quando houver
 *   cálculo numérico exato para a bandeja de dados.
 */

export const VALID_MECHANICAL_TYPES = ['dano', 'cura', 'defesa', 'suporte', 'especial'];

export const POWER_PROGRESSION_DEFS = {
    // Exemplo de formato (NÃO ativo — apenas referência de estrutura):
    // katon: {
    //     hasEffectChoices: true,
    //     hasAutoTechniques: false,
    //     // Defina explicitamente como o Poder libera escolhas:
    //     choiceLevels: null,                 // ex.: [1, 2, 3, 4] ou null
    //     getMaxChoicesForLevel: (level) => 0, // obrigatório para habilitar escolhas
    //     validateChoice: null                // callback opcional para regras particulares
    // }
};

export const POWER_EFFECT_DEFS = [
    // Exemplo de formato (NÃO ativo — apenas referência de estrutura):
    // {
    //     id: 'katon_sopro_destrutivo',
    //     powerId: 'katon',
    //     name: 'Sopro Destrutivo',
    //     minLevel: 1,
    //     repeatable: false,
    //     allowCustomName: true,
    //     mechanicalType: 'dano',   // natureza real (NÃO depende de automation)
    //     requiresEffects: [],      // ids de outros efeitos do mesmo poder
    //     powerReq: {},             // ex.: { katon: 2 }
    //     aptitudeReq: [],          // ex.: ['elemento_natural']
    //     costText: '',             // texto oficial do livro
    //     rangeText: '',
    //     durationText: '',
    //     damageText: '',
    //     ruleSummary: '',          // descrição mecânica oficial (somente leitura)
    //     automation: null          // ou { cpCost, rollBonus, dmgBonus, hpBonus, applyHp }
    // }
];

export const POWER_AUTO_TECHNIQUE_DEFS = [
    // Exemplo de formato (NÃO ativo — apenas referência de estrutura):
    // {
    //     id: 'rasengan_basico',
    //     powerId: 'rasengan',
    //     requiredLevel: 1,
    //     name: 'Rasengan',
    //     type: 'Técnica',
    //     mechanicalType: 'dano',
    //     costText: '',
    //     rangeText: '',
    //     durationText: '',
    //     damageText: '',
    //     ruleSummary: '',
    //     automation: null
    // }
];

export function normalizeMechanicalType(rawType) {
    return VALID_MECHANICAL_TYPES.includes(rawType) ? rawType : 'especial';
}

export function getPowerProgressionRule(powerId) {
    return POWER_PROGRESSION_DEFS[powerId] || null;
}

export function getMaxEffectChoicesForPower(powerId, powerLevel = 0) {
    const lvl = Math.max(0, Number(powerLevel) || 0);
    if (lvl <= 0) return 0;
    const rule = getPowerProgressionRule(powerId);
    if (!rule || !rule.hasEffectChoices) return 0;

    if (typeof rule.getMaxChoicesForLevel === 'function') {
        return Math.max(0, rule.getMaxChoicesForLevel(lvl));
    }
    if (Array.isArray(rule.choiceLevels)) {
        return rule.choiceLevels.filter(n => Number(n) <= lvl).length;
    }
    // Sem regra explícita de quantidade, não presume "1 escolha por nível"
    return 0;
}

export function getEffectsForPower(powerId) {
    return POWER_EFFECT_DEFS.filter(e => e.powerId === powerId);
}

export function getPowerEffectById(effectId) {
    return POWER_EFFECT_DEFS.find(e => e.id === effectId) || null;
}

export function getAutoTechniquesForPower(powerId, powerLevel = 0) {
    const lvl = Math.max(0, Number(powerLevel) || 0);
    if (lvl <= 0) return [];
    return POWER_AUTO_TECHNIQUE_DEFS.filter(
        t => t.powerId === powerId && lvl >= (t.requiredLevel || 1)
    );
}

export function checkEffectChoiceEligibility(effectDef, {
    powerId,
    powerLevel = 0,
    acquiredAtLevel = powerLevel,
    powers = {},
    aptitudes = [],
    existingChoices = []
} = {}) {
    if (!effectDef) return { ok: false, reason: 'Efeito inválido.' };
    if (powerId && effectDef.powerId !== powerId) {
        return { ok: false, reason: 'Este efeito não pertence ao poder selecionado.' };
    }

    const rule = getPowerProgressionRule(effectDef.powerId);
    const lvl = Math.max(0, Number(powerLevel) || 0);
    const acqLvl = Math.max(1, Number(acquiredAtLevel) || lvl || 1);
    const minLvl = Math.max(1, Number(effectDef.minLevel) || 1);

    if (lvl < minLvl) {
        return { ok: false, reason: `Exige ${effectDef.powerId} Nv. ${minLvl}+.` };
    }
    if (acqLvl > lvl) {
        return { ok: false, reason: `Escolha registrada no Nv. ${acqLvl} (acima do nível atual ${lvl}).` };
    }
    if (acqLvl < minLvl) {
        return { ok: false, reason: `Este efeito só pode ser escolhido a partir do Nv. ${minLvl}.` };
    }
    if (Array.isArray(rule?.choiceLevels) && !rule.choiceLevels.includes(acqLvl)) {
        return { ok: false, reason: `O nível ${acqLvl} não concede escolha de efeito para ${effectDef.powerId}.` };
    }

    const maxChoices = getMaxEffectChoicesForPower(effectDef.powerId, lvl);
    if (maxChoices <= 0) {
        return { ok: false, reason: 'Este poder não possui regra de escolhas de efeito configurada neste nível.' };
    }
    if (existingChoices.length >= maxChoices) {
        return { ok: false, reason: `Limite de ${maxChoices} efeito(s) atingido no Nv. ${lvl}.` };
    }

    const alreadyHas = existingChoices.some(c => c.effectId === effectDef.id);
    if (alreadyHas && !effectDef.repeatable) {
        return { ok: false, reason: 'Efeito já escolhido (não repetível).' };
    }

    const reqEffects = Array.isArray(effectDef.requiresEffects) ? effectDef.requiresEffects : [];
    for (const reqId of reqEffects) {
        if (!existingChoices.some(c => c.effectId === reqId)) {
            const reqDef = getPowerEffectById(reqId);
            return { ok: false, reason: `Exige o efeito: ${reqDef?.name || reqId}.` };
        }
    }

    for (const [reqPwrId, reqMin] of Object.entries(effectDef.powerReq || {})) {
        if ((powers?.[reqPwrId] || 0) < reqMin) {
            return { ok: false, reason: `Exige ${reqPwrId} Nv. ${reqMin}+.` };
        }
    }

    const aptIds = (aptitudes || []).map(item => (typeof item === 'string' ? item : item?.id));
    for (const reqAptId of (effectDef.aptitudeReq || [])) {
        if (!aptIds.includes(reqAptId)) {
            return { ok: false, reason: `Exige a aptidão: ${reqAptId}.` };
        }
    }

    // Regra específica do Poder (quando cadastrada individualmente)
    if (typeof rule?.validateChoice === 'function') {
        const customCheck = rule.validateChoice({
            effectDef,
            acquiredAtLevel: acqLvl,
            powerLevel: lvl,
            existingChoices,
            powers,
            aptitudes: aptIds
        });
        if (customCheck && customCheck.ok === false) {
            return { ok: false, reason: customCheck.reason || 'Escolha incompatível com a regra deste poder.' };
        }
    }

    return { ok: true, reason: '' };
}

export function sanitizePowerEffectChoice(raw, powerId, fallbackLevel = 1) {
    if (!raw || typeof raw !== 'object') return null;
    const effectId = String(raw.effectId || '').trim();
    if (!effectId) return null;

    const id = String(raw.id || `choice_${powerId}_${effectId}_${Date.now()}`).slice(0, 64);
    const acquiredAtLevel = Math.max(1, Math.min(20, Math.round(Number(raw.acquiredAtLevel) || fallbackLevel || 1)));
    const customName = String(raw.customName || '').trim().slice(0, 48);
    const flavorText = String(raw.flavorText || '').trim().slice(0, 240);

    return {
        id,
        effectId,
        acquiredAtLevel,
        customName,
        flavorText
    };
}

export function prunePowerEffectChoices(powerEffectChoices = {}, powers = {}, aptitudes = []) {
    const kept = {};
    const removed = [];

    if (!powerEffectChoices || typeof powerEffectChoices !== 'object') {
        return { choices: kept, removed };
    }

    for (const [powerId, rawList] of Object.entries(powerEffectChoices)) {
        const powerLevel = powers?.[powerId] || 0;
        const list = Array.isArray(rawList) ? rawList : [];
        if (list.length === 0) continue;

        if (powerLevel <= 0) {
            list.forEach(item => removed.push({ powerId, effectId: item?.effectId || '', reason: 'poder removido' }));
            continue;
        }

        const sorted = list
            .map(item => sanitizePowerEffectChoice(item, powerId, powerLevel))
            .filter(Boolean)
            .sort((a, b) => a.acquiredAtLevel - b.acquiredAtLevel);

        const validList = [];
        for (const choice of sorted) {
            const def = getPowerEffectById(choice.effectId);
            if (!def) {
                removed.push({ powerId, effectId: choice.effectId, reason: 'efeito não cadastrado' });
                continue;
            }
            const check = checkEffectChoiceEligibility(def, {
                powerId,
                powerLevel,
                acquiredAtLevel: choice.acquiredAtLevel,
                powers,
                aptitudes,
                existingChoices: validList
            });
            if (check.ok) {
                validList.push(choice);
            } else {
                removed.push({ powerId, effectId: choice.effectId, name: choice.customName || def.name, reason: check.reason });
            }
        }

        if (validList.length > 0) {
            kept[powerId] = validList;
        }
    }

    return { choices: kept, removed };
}

export function buildEffectChoiceKey(powerId, choiceId) {
    return `eff:${powerId}:${choiceId}`;
}

export function isEffectChoiceKey(key) {
    return typeof key === 'string' && key.startsWith('eff:');
}