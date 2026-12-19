import { SKILL_DEFS, getSkillFinalLevel, canTestSkill } from './pericias.js';

export const ATTRIBUTE_DEFS = [
    { key: 'forca', label: 'Força', desc: 'Força física e potência dos golpes', icon: 'fa-hand-fist', color: '#f87171' },
    { key: 'destreza', label: 'Destreza', desc: 'Arremessos, armas e precisão manual', icon: 'fa-crosshairs', color: '#fbbf24' },
    { key: 'agilidade', label: 'Agilidade', desc: 'Velocidade, esquiva e movimentação', icon: 'fa-wind', color: '#34d399' },
    { key: 'percepcao', label: 'Percepção', desc: 'Sentidos e capacidade de perceber situações', icon: 'fa-eye', color: '#22d3ee' },
    { key: 'inteligencia', label: 'Inteligência', desc: 'Raciocínio e conhecimento', icon: 'fa-brain', color: '#818cf8' },
    { key: 'vigor', label: 'Vigor', desc: 'Resistência física e Vitalidade', icon: 'fa-shield-halved', color: '#fb7185' },
    { key: 'espirito', label: 'Espírito', desc: 'Controle e reserva de Chakra', icon: 'fa-fire-flame-curved', color: '#c084fc' }
];

export const MAX_TOTAL_POINTS = 12;
export const MAX_ATTR_VALUE = 4;
export const MAX_POWER_POINTS = 4;

export function getPowerLimitForLevel(level) {
    return Math.max(1, Math.floor((level || 4) / 2));
}

export function calcMaxHp(vigor, level, bonus = 0) {
    return 10 + (3 * (vigor || 0)) + (5 * (level || 4)) + (bonus || 0);
}

export function calcMaxChakra(espirito, bonus = 0) {
    return 10 + (3 * (espirito || 0)) + (bonus || 0);
}

export const LEVEL_RANK_TABLE = {
    4:  { rank: 'Estudante / Genin', totalPoints: 12 },
    5:  { rank: 'Genin', totalPoints: 18 },
    6:  { rank: 'Genin', totalPoints: 24 },
    7:  { rank: 'Genin', totalPoints: 30 },
    8:  { rank: 'Chuunin', totalPoints: 36 },
    9:  { rank: 'Chuunin', totalPoints: 42 },
    10: { rank: 'Jounin Especial', totalPoints: 48 },
    11: { rank: 'Jounin Especial', totalPoints: 54 },
    12: { rank: 'Jounin', totalPoints: 60 },
    13: { rank: 'Jounin', totalPoints: 66 },
    14: { rank: 'Jounin', totalPoints: 72 },
    15: { rank: 'Jounin', totalPoints: 78 },
    16: { rank: 'Jounin Elite', totalPoints: 84 },
    17: { rank: 'Jounin Elite', totalPoints: 90 },
    18: { rank: 'Jounin Elite', totalPoints: 96 },
    19: { rank: 'Jounin Elite', totalPoints: 102 },
    20: { rank: 'Sannin / Kage', totalPoints: 108 }
};

export function getRankAndPointsForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    return LEVEL_RANK_TABLE[clamped] || { rank: 'Estudante / Genin', totalPoints: 12 + ((clamped - 4) * 6) };
}

export function getMaxAttributeCapForLevel(level) {
    const totalPts = getRankAndPointsForLevel(level).totalPoints;
    return Math.max(4, Math.ceil(totalPts / 7) + 1);
}

export function getMinAttributeForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    return Math.floor((clamped - 3) / 2);
}

export function getPowerPointsForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    return 4 + ((clamped - 4) * 2);
}

export function getAttributesBelowMinimum(attributes = {}, level = 4) {
    const minVal = getMinAttributeForLevel(level);
    return ATTRIBUTE_DEFS.filter(a => (attributes[a.key] || 0) < minVal);
}

export const COMBAT_SKILL_BASE_DEFAULT = 3;
export const COMBAT_SKILL_MAX_TRANSFER = 2;

export const COMBAT_SKILL_DEFS = [
    { key: 'cc', label: 'Combate Corporal (CC)', short: 'CC', attrKey: 'forca', attrLabel: 'Força', icon: 'fa-hand-fist', color: '#f87171' },
    { key: 'cd', label: 'Combate à Distância (CD)', short: 'CD', attrKey: 'destreza', attrLabel: 'Destreza', icon: 'fa-crosshairs', color: '#fbbf24' },
    { key: 'esq', label: 'Esquiva (ESQ)', short: 'ESQ', attrKey: 'agilidade', attrLabel: 'Agilidade', icon: 'fa-wind', color: '#34d399' },
    { key: 'lm', label: 'Ler Movimento (LM)', short: 'LM', attrKey: 'percepcao', attrLabel: 'Percepção', icon: 'fa-eye', color: '#22d3ee' }
];

export function createDefaultCombatSkills() {
    return { cc: 3, cd: 3, esq: 3, lm: 3 };
}

export function getCombatSkillFinal(skillKey, combatSkills = {}, attributes = {}) {
    const def = COMBAT_SKILL_DEFS.find(s => s.key === skillKey);
    if (!def) return 0;
    const base = combatSkills?.[skillKey] ?? COMBAT_SKILL_BASE_DEFAULT;
    const attr = attributes?.[def.attrKey] ?? 0;
    return base + attr;
}

export function getCombatSkillTransferStats(combatSkills = {}) {
    const values = COMBAT_SKILL_DEFS.map(s => combatSkills?.[s.key] ?? COMBAT_SKILL_BASE_DEFAULT);
    const total = values.reduce((acc, v) => acc + v, 0);
    const removed = values.reduce((acc, v) => acc + Math.max(0, COMBAT_SKILL_BASE_DEFAULT - v), 0);
    const added = values.reduce((acc, v) => acc + Math.max(0, v - COMBAT_SKILL_BASE_DEFAULT), 0);
    const expectedTotal = COMBAT_SKILL_DEFS.length * COMBAT_SKILL_BASE_DEFAULT;
    const freePoints = expectedTotal - total;
    const isValid = total === expectedTotal && removed <= COMBAT_SKILL_MAX_TRANSFER && added <= COMBAT_SKILL_MAX_TRANSFER;
    return { total, expectedTotal, freePoints, removed, added, isValid };
}

export const SOCIAL_ATTR_DEFS = [
    { key: 'carisma', label: 'Carisma', desc: 'Atrair, agradar e influenciar pessoas', icon: 'fa-heart-circle-bolt', color: '#f472b6' },
    { key: 'manipulacao', label: 'Manipulação', desc: 'Blefe, lábia e enganação', icon: 'fa-masks-theater', color: '#a78bfa' }
];

export function createDefaultSocialAttributes() {
    return { carisma: 0, manipulacao: 0 };
}

export function getSocialPointsForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    if (clamped === 4) return 2;
    return 2 * getMinAttributeForLevel(clamped);
}

export function getSocialCapForLevel(level) {
    const clamped = Math.max(4, Math.min(20, level || 4));
    return Math.floor(clamped / 2);
}

export function getTestTypeBonusAndLabel(testType, attributes = {}, combatSkills = {}, socialAttributes = {}, skills = {}) {
    if (!testType || testType === 'none') return { bonus: 0, label: 'Livre' };
    const attrDef = ATTRIBUTE_DEFS.find(a => a.key === testType);
    if (attrDef) {
        return { bonus: attributes?.[testType] || 0, label: attrDef.label };
    }
    const csDef = COMBAT_SKILL_DEFS.find(s => s.key === testType);
    if (csDef) {
        const base = combatSkills?.[csDef.key] ?? COMBAT_SKILL_BASE_DEFAULT;
        const attrVal = attributes?.[csDef.attrKey] || 0;
        return { bonus: base + attrVal, label: csDef.label };
    }
    const socialDef = SOCIAL_ATTR_DEFS.find(s => s.key === testType);
    if (socialDef) {
        return { bonus: socialAttributes?.[testType] || 0, label: socialDef.label };
    }
    const skillDef = SKILL_DEFS.find(s => s.key === testType);
    if (skillDef) {
        const check = canTestSkill(skillDef.key, skills);
        return {
            bonus: getSkillFinalLevel(skillDef.key, skills, attributes),
            label: skillDef.label,
            isSkill: true,
            requiresTraining: skillDef.requiresTraining,
            canTest: check.ok,
            reason: check.reason
        };
    }
    return { bonus: 0, label: 'Livre' };
}