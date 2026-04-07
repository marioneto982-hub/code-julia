import { useState } from "react";

export interface CNPJData {
  razao_social: string;
  nome_fantasia: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  email: string;
  telefone: string;
}

async function fetchBrasilAPI(cnpj: string): Promise<CNPJData> {
  const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
  if (!res.ok) throw new Error("BrasilAPI falhou");
  const d = await res.json();
  return {
    razao_social: d.razao_social || "",
    nome_fantasia: d.nome_fantasia || d.razao_social || "",
    logradouro: d.logradouro || "",
    numero: d.numero || "",
    complemento: d.complemento || "",
    bairro: d.bairro || "",
    municipio: d.municipio || "",
    uf: d.uf || "",
    cep: (d.cep || "").replace(/\D/g, ""),
    email: d.email || "",
    telefone: d.ddd_telefone_1 ? `(${d.ddd_telefone_1}) ${d.telefone_1}` : "",
  };
}

async function fetchCNPJWS(cnpj: string): Promise<CNPJData> {
  const res = await fetch(`https://publica.cnpj.ws/cnpj/${cnpj}`);
  if (!res.ok) throw new Error("cnpj.ws falhou");
  const d = await res.json();
  const e = d.estabelecimento || {};
  return {
    razao_social: d.razao_social || "",
    nome_fantasia: e.nome_fantasia || d.razao_social || "",
    logradouro: e.logradouro || "",
    numero: e.numero || "",
    complemento: e.complemento || "",
    bairro: e.bairro || "",
    municipio: e.cidade?.nome || "",
    uf: e.estado?.sigla || "",
    cep: (e.cep || "").replace(/\D/g, ""),
    email: e.email || "",
    telefone: e.telefone1 || "",
  };
}

export function useCNPJLookup() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookup = async (cnpj: string): Promise<CNPJData | null> => {
    const cleaned = cnpj.replace(/\D/g, "");
    if (cleaned.length !== 14) {
      setError("CNPJ deve ter 14 dígitos");
      return null;
    }

    setLoading(true);
    setError(null);

    try {
      try {
        const data = await fetchBrasilAPI(cleaned);
        return data;
      } catch {
        const data = await fetchCNPJWS(cleaned);
        return data;
      }
    } catch {
      setError("CNPJ não encontrado. Verifique o número e tente novamente.");
      return null;
    } finally {
      setLoading(false);
    }
  };

  return { lookup, loading, error };
}
