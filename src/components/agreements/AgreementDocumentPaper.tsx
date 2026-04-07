import type { CSSProperties, RefObject } from "react";
import { sanitizeHtml } from "@/lib/sanitize";

const DOC_SURFACE_CLASS =
  "border rounded-lg bg-white shadow-sm mx-auto text-gray-900";

const DOC_SURFACE_STYLE: CSSProperties = {
  maxWidth: "800px",
  padding: "48px 56px",
};

const DOC_BODY_CLASS = "prose prose-sm max-w-none text-gray-900";

const DOC_BODY_STYLE: CSSProperties = {
  fontFamily: "'Times New Roman', Georgia, serif",
  fontSize: "13px",
  lineHeight: "1.7",
};

type AgreementDocumentPaperProps = {
  html: string;
  editMode: boolean;
  /** Obrigatório somente quando editMode é true */
  editRef?: RefObject<HTMLDivElement | null>;
  onEditInput?: () => void;
};

/**
 * “Folha” do termo — mesmo visual da fila de aprovação e de documentos jurídicos em papel.
 */
export function AgreementDocumentPaper({
  html,
  editMode,
  editRef,
  onEditInput,
}: AgreementDocumentPaperProps) {
  return (
    <div className={DOC_SURFACE_CLASS} style={DOC_SURFACE_STYLE}>
      {editMode ? (
        <div
          ref={editRef ?? undefined}
          contentEditable
          suppressContentEditableWarning
          className={`${DOC_BODY_CLASS} min-h-[400px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
          style={DOC_BODY_STYLE}
          onInput={onEditInput ?? undefined}
        />
      ) : (
        <div
          className={DOC_BODY_CLASS}
          style={DOC_BODY_STYLE}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: conteúdo persistido no acordo, sanitizado
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
        />
      )}
    </div>
  );
}

export { DOC_SURFACE_CLASS, DOC_SURFACE_STYLE, DOC_BODY_CLASS, DOC_BODY_STYLE };
