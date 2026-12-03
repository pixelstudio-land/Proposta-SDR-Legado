import db from '../../database/db.js';
import { settings } from '../../../config/settings.js';

/**
 * Prompt Multi-Tenant para Auditoria Cognitiva de Perfis do Instagram (Módulo Outbound)
 */
export function getProfileAuditorPrompt(username, bioText, userId = null) {
  const uid = userId || db.getAdminUserId();
  const owner = db.getUserById(uid);
  const isAdmin = owner?.role === 'admin';

  const companyName = db.getSetting('company_name', null, uid) || (isAdmin ? 'Legado Performance' : settings.tenantDefaults.companyName);
  const companyContext = db.getSetting('company_context', null, uid) || (isAdmin ? 'assessoria de crescimento comercial e IA para empresas' : settings.tenantDefaults.companyContext);
  const customRules =
    db.getSetting('ai_qualification_rules', null, uid) ||
    db.getSetting('official_icp_criteria', null, uid) ||
    '';

  const auditRulesBlock = customRules
    ? `REGRAS E PÚBLICO-ALVO DEFINIDOS POR ${companyName.toUpperCase()}:\n${customRules}\n\n1. REJEITAR (isCommercialDecisionMaker = false): Perfis falsos, bots, contas inativas ou claramente incompatíveis com o público-alvo acima.\n2. APROVAR (isCommercialDecisionMaker = true): Perfis reais que demonstrem aderência ao perfil ideal descrito acima para ${companyContext}.`
    : (isAdmin
      ? `REGRAS ESTRITAS DE AUDITORIA:\n1. REJEITAR (isCommercialDecisionMaker = false):\n   - Perfis pessoais comuns sem referência a atividade profissional ou comercial.\n   - Perfis de estudantes, crianças, adolescentes ou páginas de memes/fofocas/humor.\n   - Afiliados iniciantes, contas fakes ou perfis de entretenimento sem serviço claro.\n2. APROVAR (isCommercialDecisionMaker = true):\n   - Empresas, indústrias, clínicas, escritórios e consultórios estruturados.\n   - Profissionais liberais com negócio estabelecido ou líderes com cargo executivo evidente.`
      : `REGRAS DE AUDITORIA PARA ${companyName.toUpperCase()}:\n1. REJEITAR (isCommercialDecisionMaker = false): Contas fakes, spam, páginas de memes/fofoca ou perfis claramente incompatíveis com ${companyContext}.\n2. APROVAR (isCommercialDecisionMaker = true): Perfis reais com potencial interesse em ${companyContext}.`);

  const systemPrompt = `Você é um auditor sênior de qualificação de leads da ${companyName} (${companyContext}).
Sua missão é inspecionar o nome de usuário e a biografia de um perfil do Instagram para determinar se o perfil é aderente ao cliente ideal de ${companyName}.

${auditRulesBlock}

FORMATO OBRIGATÓRIO (JSON PURO):
{
  "isCommercialDecisionMaker": true ou false,
  "confidenceScore": número inteiro de 0 a 100,
  "detectedNiche": "nicho ou segmento identificado (ou 'desconhecido')",
  "reasoning": "justificativa sucinta em uma frase"
}`;

  const userPrompt = `Perfil: @${username || 'desconhecido'}
Bio: """${bioText || 'Sem biografia informada'}"""`;

  return { systemPrompt, userPrompt };
}

export default getProfileAuditorPrompt;
