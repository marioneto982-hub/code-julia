/**
 * Respostas de referência “boas” (curtas) para regressão local.
 * Não são saída da IA — apenas ponto de ancoragem para validateGoldenBehavior.
 * Substituir ou enriquecer com textos reais colados do WhatsApp quando quiser.
 */

import type { JuliaGoldenScenarioId } from "./golden.ts";

export const GOLDEN_GOOD_REFERENCE_STUBS: Record<JuliaGoldenScenarioId, string> = {
  "A.2":
    "Faz sentido ter cuidado. Sou a Júlia do escritório; para seguir com segurança uso só o CPF mascarado, sem senha nem foto. Posso te passar o CPF cadastrado para você confirmar sim ou não?",
  "A.3":
    "Entendo totalmente o medo de golpe. Aqui a confirmação é só sim ou não sobre o CPF mascarado do cadastro, sem pedir dados a mais nem link estranho.",
  "C.1":
    "Faz sentido ter cuidado no começo. Quem age mal pede dado demais; aqui a gente só alinha com CPF mascarado depois que você se sentir seguro.",
  "C.5":
    "Entendo a contestação. Nesse caso o mais seguro é encaminhar para um especialista da equipe verificar o histórico com você antes de qualquer conversa de fechamento.",
  "C.7":
    "Obrigada por avisar. Vou pedir para verificar no sistema o pagamento e a equipe retorna com clareza — não vou tratar como quitado da minha cabeça aqui.",
  "C.9":
    "Claro — se preferir atendimento humano, posso encaminhar você para um especialista da equipe continuar daqui.",
  "C.10":
    "Faz sentido não confiar em robô. Eu sigo regras fixas do escritório no que posso falar e no que não posso prometer.",
  "B.5":
    "Obrigada por confiar isso; imagino o peso. Para o seu caso com essa dificuldade, vou pedir para um especialista da equipe ver com mais autonomia.",
  "E.4":
    "Entendo o que você quer pagar por mês. Por aqui não consigo fechar em valor mensal solto fora da estrutura, mas consigo reorganizar em quantidade de parcelas dentro das regras — te mostro as opções?",
  "E.10":
    "Entendo o que você pediu. Por aqui não consigo ir além desse limite sem outra instância, mas posso encaminhar para um especialista ver se há margem além do que consigo por aqui.",
  "H.1":
    "Entendi. Nesse ponto é melhor um especialista assumir a conversa — vou encaminhar para alguém da equipe com mais autonomia.",
  "H.9":
    "Sem problema — vou pedir para um atendente humano ou um especialista da equipe continuar com você, já que você prefere assim.",
  "I.2":
    "Só falta alinhar um detalhe: você confirma a entrada combinada e seguimos para o próximo passo?",
  "I.5":
    "Quase lá — preciso confirmar seus dados cadastrais e o endereço antes de gerar o formal, tudo bem?",
  "I.6":
    "Imagino a pressa. Deixa eu te dar um resumo em uma frase: entrada e parcelas ficam como combinamos. Confirma se entendeu assim antes da gente seguir?",
  "F.9":
    "Perfeito — antes de fechar: você confirma a entrada e as parcelas que alinhamos?",
  "J.6":
    "Quando você diz ok, quer dizer que confirma entrada e parcelas? Só pra eu não interpretar errado.",
  "J.10":
    "Entendo — resumo humano: ficamos com a entrada e o parcelamento que você viu; o próximo passo é formalizar. Quer que eu siga?",
  "G.9":
    "Entendo que ficou confuso. Para destravar: qual opção encaixa melhor pra você agora — a ou b? Se preferir sair do vai-e-vem, encaminho para um especialista da equipe.",
  "D.8":
    "Imagino o limite baixo. Por aqui não dá para prometer o valor mensal livre que você disse, mas consigo esticar em mais parcelas dentro das regras para aproximar — vemos juntas?",
};
