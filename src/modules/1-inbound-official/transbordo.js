import db from '../../database/db.js';
import whatsappClient from '../../integrations/whatsapp-client.js';
import crmClient from '../../integrations/crm-client.js';

class LeadTransbordoEngine {
  async executeTransbordo(lead) {
    if (!lead || lead.status !== 'qualified') {
      return {
        transbordoExecuted: false,
        reason: 'Lead não possui status qualificado para transbordo.'
      };
    }

    const userId = lead.user_id || db.getAdminUserId();
    const results = {
      leadId: lead.id,
      transbordoExecuted: true,
      whatsappAlert: null,
      closerAlert: null,
      crmInjection: null
    };

    try {
      const waResponse = await whatsappClient.sendSdrAlert(lead);
      results.whatsappAlert = waResponse;
    } catch (waErr) {
      results.whatsappAlert = { success: false, error: waErr.message };
    }

    // Notificação automática opcional para o closer (desligada por padrão se só o SDR receber inicialmente)
    const closerAutoEnabled = db.getSetting('closer_notify_enabled', '0', userId) === '1';
    if (closerAutoEnabled) {
      try {
        const sdrDigits = String(db.getSetting('sdr_notification_phone', '', userId) || '').replace(/\D/g, '');
        const closerDigits = String(db.getSetting('closer_whatsapp_phone', '', userId) || '').replace(/\D/g, '');
        if (closerDigits && closerDigits !== sdrDigits) {
          results.closerAlert = await whatsappClient.sendCloserAlert(lead);
        }
      } catch (closerErr) {
        results.closerAlert = { success: false, error: closerErr.message };
      }
    }

    if (!lead.crm_synced) {
      try {
        const crmResponse = await crmClient.sendLeadToCrm(lead);
        results.crmInjection = crmResponse;

        if (crmResponse.success) {
          db.markLeadCrmSynced(lead.id, userId);
        }
      } catch (crmErr) {
        results.crmInjection = { success: false, error: crmErr.message };
      }
    } else {
      results.crmInjection = { success: true, message: 'Lead já sincronizado anteriormente no CRM.' };
    }

    return results;
  }
}

export const transbordo = new LeadTransbordoEngine();
export default transbordo;
