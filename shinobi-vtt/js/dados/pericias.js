export const SKILL_DEFS = [
    {
        key: 'acrobacia',
        label: 'Acrobacia',
        attrKey: 'agilidade',
        attrLabel: 'Agilidade',
        requiresTraining: false,
        armorPenalty: true
    },
    {
        key: 'arte',
        label: 'Arte',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'atletismo',
        label: 'Atletismo',
        attrKey: 'forca',
        attrLabel: 'Força',
        requiresTraining: false,
        armorPenalty: true
    },
    {
        key: 'ciencias_naturais',
        label: 'Ciências Naturais',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'concentracao',
        label: 'Concentração',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'cultura',
        label: 'Cultura',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'disfarces',
        label: 'Disfarces',
        attrKey: 'percepcao',
        attrLabel: 'Percepção',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'escapar',
        label: 'Escapar',
        attrKey: 'destreza',
        attrLabel: 'Destreza',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'furtividade',
        label: 'Furtividade',
        attrKey: 'agilidade',
        attrLabel: 'Agilidade',
        requiresTraining: false,
        armorPenalty: true
    },
    {
        key: 'lidar_com_animais',
        label: 'Lidar com Animais',
        attrKey: 'percepcao',
        attrLabel: 'Percepção',
        requiresTraining: true,
        armorPenalty: false
    },
    {
        key: 'mecanismos',
        label: 'Mecanismos',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: true,
        armorPenalty: false
    },
    {
        key: 'medicina',
        label: 'Medicina',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: true,
        armorPenalty: false
    },
    {
        key: 'ocultismo',
        label: 'Ocultismo',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: true,
        armorPenalty: false
    },
    {
        key: 'prestidigitacao',
        label: 'Prestidigitação',
        attrKey: 'destreza',
        attrLabel: 'Destreza',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'procurar',
        label: 'Procurar',
        attrKey: 'percepcao',
        attrLabel: 'Percepção',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'prontidao',
        label: 'Prontidão',
        attrKey: 'percepcao',
        attrLabel: 'Percepção',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'rastrear',
        label: 'Rastrear',
        attrKey: 'percepcao',
        attrLabel: 'Percepção',
        requiresTraining: false,
        armorPenalty: false
    },
    {
        key: 'veneficio',
        label: 'Venefício',
        attrKey: 'inteligencia',
        attrLabel: 'Inteligência',
        requiresTraining: true,
        armorPenalty: false,
        requiresAptitude: 'quimico',
        requiresAptitudeLabel: 'Químico (INT 8)'
    }
];

export function getSkillByKey(key) {
    return SKILL_DEFS.find(s => s.key === key) || null;
}

export function createDefaultSkills() {
    return Object.fromEntries(SKILL_DEFS.map(s => [s.key, 0]));
}

export function getSkillPointsForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    return 8 + ((clamped - 4) * 4);
}

export function getSkillCapForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    return Math.floor(clamped / 2);
}

export function getSkillBaseLevel(skillKey, attributes = {}) {
    const def = getSkillByKey(skillKey);
    if (!def) return 0;
    const attrVal = Math.max(0, attributes?.[def.attrKey] || 0);
    return Math.ceil(attrVal / 2);
}

export function getSkillInvested(skillKey, skills = {}) {
    return Math.max(0, skills?.[skillKey] || 0);
}

export function getSkillFinalLevel(skillKey, skills = {}, attributes = {}, armorPenaltyTotal = 0) {
    const def = getSkillByKey(skillKey);
    if (!def) return 0;
    const base = getSkillBaseLevel(skillKey, attributes);
    const invested = getSkillInvested(skillKey, skills);
    const penalty = def.armorPenalty ? Math.max(0, armorPenaltyTotal || 0) : 0;
    return Math.max(0, base + invested - penalty);
}

export function getUsedSkillPoints(skills = {}) {
    return SKILL_DEFS.reduce((acc, s) => acc + Math.max(0, skills?.[s.key] || 0), 0);
}

export function canInvestInSkill(skillKey, aptitudes = []) {
    const def = getSkillByKey(skillKey);
    if (!def) return { ok: false, reason: 'Perícia inválida.' };
    if (def.requiresAptitude) {
        const hasApt = (aptitudes || []).some(
            item => (typeof item === 'string' ? item : item?.id) === def.requiresAptitude
        );
        if (!hasApt) {
            return {
                ok: false,
                reason: `Exige a aptidão ${def.requiresAptitudeLabel || def.requiresAptitude}.`
            };
        }
    }
    return { ok: true, reason: '' };
}

export function canTestSkill(skillKey, skills = {}) {
    const def = getSkillByKey(skillKey);
    if (!def) return { ok: false, reason: 'Perícia inválida.' };
    if (def.requiresTraining && getSkillInvested(skillKey, skills) < 1) {
        return {
            ok: false,
            reason: `"${def.label}" exige treinamento (invista pelo menos 1 ponto).`
        };
    }
    return { ok: true, reason: '' };
}