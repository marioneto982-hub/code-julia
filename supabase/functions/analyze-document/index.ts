import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;

Deno.serve(guardedHandler("analyze-document", async (req) => {
  const { image_url, image_base64, pdf_base64, debtor_id, tenant_id, case_id } = await req.json();

  if (!ANTHROPIC_API_KEY) {
    return okResponse({ ok: false, note: "internal_error_handled", error: "ANTHROPIC_API_KEY not configured" });
  }

  if (!image_url && !image_base64 && !pdf_base64) {
    return errorResponse("image_url, image_base64, or pdf_base64 required", 400);
  }

  let documentContent: any;
  if (pdf_base64) {
    documentContent = { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf_base64 } };
  } else if (image_base64) {
    documentContent = { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image_base64 } };
  } else {
    documentContent = { type: "image", source: { type: "url", url: image_url } };
  }

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      messages: [{
        role: "user",
        content: [
          documentContent,
          {
            type: "text",
            text: `Este documento é um RG, CNH ou CPF brasileiro. Extraia os dados visíveis com máxima precisão e responda APENAS com JSON válido, sem markdown e sem texto adicional.

Use exatamente esta estrutura:
{
  "nome_completo": "...",
  "cpf": "...",
  "numero_documento": "...",
  "tipo_documento": "RG" ou "CNH" ou "CPF",
  "data_nascimento": "DD/MM/AAAA",
  "endereco": "..." ou null,
  "confianca": "alta" ou "media" ou "baixa",
  "observacoes": "..."
}

Se algum campo não estiver visível, use null. Não invente dados.`,
          },
        ],
      }],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    console.error("Anthropic API error:", resp.status, errText);
    return okResponse({ ok: false, note: "internal_error_handled", error: "Document analysis failed" });
  }

  const result = await resp.json();
  const textContent = result.content?.[0]?.text || "";

  let extractedData: any;
  try {
    const jsonMatch = textContent.match(/\{[\s\S]*\}/);
    extractedData = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
  } catch {
    extractedData = null;
  }

  if (!extractedData) {
    return errorResponse("Could not extract data from document", 422);
  }

  if (debtor_id && tenant_id) {
    const sb = adminClient();
    const updatePayload: any = {};
    if (extractedData.cpf) updatePayload.document_number = extractedData.cpf.replace(/\D/g, "");
    if (extractedData.nome_completo) updatePayload.name = extractedData.nome_completo;
    if (extractedData.data_nascimento) updatePayload.birth_date = extractedData.data_nascimento;
    if (extractedData.endereco) updatePayload.address = extractedData.endereco;

    if (Object.keys(updatePayload).length > 0) {
      await sb.from("debtors").update(updatePayload).eq("id", debtor_id).eq("tenant_id", tenant_id);
    }

    await sb.from("audit_logs").insert({
      tenant_id, entity_type: "debtor", entity_id: debtor_id,
      action: "debtor.document_analyzed",
      action_description: `Documento ${extractedData.tipo_documento || "ID"} analisado via IA. Confiança: ${extractedData.confianca || "N/A"}`,
      actor_type: "system", source: "ai-document-vision", criticality: "medium",
      case_id: case_id || null, new_value: extractedData,
    });
  }

  return okResponse({ success: true, data: extractedData });
}));
