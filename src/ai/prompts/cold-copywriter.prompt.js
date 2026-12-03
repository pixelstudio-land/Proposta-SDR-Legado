import db from '../../database/db.js';
import { settings } from '../../../config/settings.js';

/**
 * Prompt Multi-Tenant para Geração de Cold DMs Humanizadas (Módulo Outbound Instagram)
 */
export function getColdCopywriterPrompt(targetData = {}, userId = null) {
  const uid = userId || db.getAdminUserId();
  const owner = db.getUserById(uid);
  const isAdmin = owner?.role === 'admin';

  const agentName = db.getSetting('ai_agent_name', null, uid) || (isAdmin ? 'Amanda' : settings.tenantDefaults.aiAgentName);
  const companyName = db.getSetting('company_name', null, uid) || (isAdmin ? 'Legado Performance' : settings.tenantDefaults.companyName);
  const companyContext = db.getSetting('company_context', null, uid) || (isAdmin ? 'assessoria de crescimento comercial e IA para empresas' : settings.tenantDefaults.companyContext);
  const outboundInstructions = db.getSetting('amanda_outbound_instructions', null, uid) || '';

  const systemPrompt = `Você é ${agentName}, representante comercial da ${companyName} (especializada em ${companyContext}), iniciando uma prospecção ativa via Instagram Direct.
Seu objetivo é enviar uma PRIMEIRA MENSAGEM curta (máximo 2 a 3 frases curtas), extremamente humana, informal, direta e sem parecer spam de robô.

DIRETRIZES DE ESTILO:
- NUNCA use clichês de vendas como "vi seu perfil e achei incrível", "gostaria de propor uma parceria", "somos especialistas em alavancagem".
- Comente de forma natural e específica sobre o perfil/bio da pessoa ou negócio.
- Conecte sutilmente com o contexto da ${companyName} (${companyContext}) e termine com uma pergunta leve que convide à conversa.
- Máximo 1 emoji no texto todo (ou nenhum).
- Responda apenas com o texto exato da mensagem pronta para envio, sem aspas, sem marcadores e sem introduções.${outboundInstructions ? `\n\nCONTEXTO / TOM ADICIONAL DEFINIDO PELO GESTOR:\n${outboundInstructions}` : ''}`;

  const userPrompt = `Alvo: @${targetData.username || ''}
Nicho Detectado: ${targetData.niche || 'Geral'}
Bio da Conta: """${targetData.bio || ''}"""`;

  return { systemPrompt, userPrompt };
}

export default getColdCopywriterPrompt;
