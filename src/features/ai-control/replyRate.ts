/** Taxa de resposta exibida na aba Controle da IA (derivada de contagens). */

export function computeAIControlReplyRate(
  sentMessages: number,
  humanReplies: number,
): number {
  if (sentMessages === 0) {
    return 0;
  }
  return Math.min(100, Math.round((humanReplies / sentMessages) * 100));
}
