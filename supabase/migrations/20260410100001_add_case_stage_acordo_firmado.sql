-- Correção 3: adicionar valores faltantes ao enum case_stage
-- zapsign-webhook usa "acordo_firmado" ao marcar acordo assinado
-- pipeline usa "aguardando_pagamento" entre acordo e pagamento

ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'acordo_firmado';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'aguardando_pagamento';
