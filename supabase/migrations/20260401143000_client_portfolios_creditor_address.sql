-- Endereço completo do credor (loja) na carteira, para uso em documentos e integrações.
-- Colunas novas são nullable para compatibilidade com carteiras já existentes.

ALTER TABLE public.client_portfolios
  ADD COLUMN IF NOT EXISTS address_street text,
  ADD COLUMN IF NOT EXISTS address_number text,
  ADD COLUMN IF NOT EXISTS address_district text,
  ADD COLUMN IF NOT EXISTS address_postal_code text;

COMMENT ON COLUMN public.client_portfolios.address_street IS 'Logradouro do credor (carteira)';
COMMENT ON COLUMN public.client_portfolios.address_number IS 'Número do endereço do credor';
COMMENT ON COLUMN public.client_portfolios.address_district IS 'Bairro do credor';
COMMENT ON COLUMN public.client_portfolios.address_postal_code IS 'CEP do credor (somente dígitos ou texto; app normaliza)';
