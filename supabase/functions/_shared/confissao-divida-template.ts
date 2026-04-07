/**
 * Modelo canônico do termo (espelho do ATANAZIA.docx).
 * Somente credor (carteira/loja), devedor, valores e datas são dinâmicos.
 */

export type Clausula2Deps = {
  valorEntrada: number;
  valorSaldo: number;
  numParcelas: number;
  valorPrimeiraParcela: number;
  valorDemaisParcelas: number;
  dataEntradaStr: string;
  dataPrimeiraStr: string;
  dataUltimaStr: string;
  formatBRL: (n: number) => string;
  numberToWords: (n: number) => string;
  numberToCardinal: (n: number) => string;
  formatDateBR: (s: string) => string;
};

/** Corpo da cláusula 2ª (valores e parcelas), em HTML. */
export function buildClausula2Paragraph(d: Clausula2Deps): string {
  const {
    valorEntrada,
    valorSaldo,
    numParcelas,
    valorPrimeiraParcela,
    valorDemaisParcelas,
    dataEntradaStr,
    dataPrimeiraStr,
    dataUltimaStr,
    formatBRL,
    numberToWords,
    numberToCardinal,
    formatDateBR,
  } = d;

  const fechamento =
    ", a serem pagos através de boletos bancários a serem emitidos pelo credor em questão.";

  let n = numParcelas;
  if (!Number.isFinite(n) || n < 1) n = 1;

  if (n === 1) {
    const nucleo =
      valorEntrada > 0
        ? `sendo uma entrada de <strong>${formatBRL(valorEntrada)}</strong> (<strong>${numberToWords(valorEntrada)}</strong>) paga no dia <strong>${formatDateBR(dataEntradaStr)}</strong> e o saldo restante de <strong>${formatBRL(valorSaldo)}</strong> (<strong>${numberToWords(valorSaldo)}</strong>) a ser pago em parcela única no valor de <strong>(${formatBRL(valorPrimeiraParcela)})</strong> <strong>${numberToWords(valorPrimeiraParcela)}</strong>, com vencimento no dia <strong>${formatDateBR(dataPrimeiraStr)}</strong>`
        : `a ser quitada em parcela única no valor de <strong>(${formatBRL(valorPrimeiraParcela)})</strong> <strong>${numberToWords(valorPrimeiraParcela)}</strong>, com vencimento no dia <strong>${formatDateBR(dataPrimeiraStr)}</strong>`;
    return `<strong>CLÁUSULA 2ª – </strong>Ciente do seu inadimplemento, o <strong>DEVEDOR</strong> compromete-se a quitar a totalidade da referida dívida, ${nucleo}${fechamento}`;
  }

  const card = numberToCardinal(n);
  const parcelasBloc = `a ser pago em <strong>${n} (${card})</strong> parcelas mensais sendo a primeira de <strong>(${formatBRL(valorPrimeiraParcela)})</strong> <strong>${numberToWords(valorPrimeiraParcela)}</strong>, com vencimento da primeira parcela no dia <strong>${formatDateBR(dataPrimeiraStr)}</strong> e as demais parcelas de <strong>(${formatBRL(valorDemaisParcelas)})</strong> <strong>${numberToWords(valorDemaisParcelas)}</strong>, com vencimentos da última parcela dia <strong>${formatDateBR(dataUltimaStr)}</strong>`;

  if (valorEntrada > 0) {
    return `<strong>CLÁUSULA 2ª – </strong>Ciente do seu inadimplemento, o <strong>DEVEDOR</strong> compromete-se a quitar a totalidade da referida dívida, sendo uma entrada de <strong>${formatBRL(valorEntrada)}</strong> (<strong>${numberToWords(valorEntrada)}</strong>) paga no dia <strong>${formatDateBR(dataEntradaStr)}</strong> e o saldo restante de <strong>${formatBRL(valorSaldo)}</strong> (<strong>${numberToWords(valorSaldo)}</strong>) ${parcelasBloc}${fechamento}`;
  }

  return `<strong>CLÁUSULA 2ª – </strong>Ciente do seu inadimplemento, o <strong>DEVEDOR</strong> compromete-se a quitar a totalidade da referida dívida, ${parcelasBloc}${fechamento}`;
}

/**
 * HTML completo. Substituição por `{{CHAVE}}` feita em `generate-agreement`.
 */
export const CONFISSAO_DIVIDA_HTML_TEMPLATE = `<div style="font-family:'Times New Roman',Times,serif;font-size:13px;line-height:1.7;color:#111;">
<p style="text-align:center;margin:0 0 1.2em 0;"><strong>TERMO DE RECONHECIMENTO DE DÍVIDA COM NOVAÇÃO</strong></p>

<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CREDOR: {{NOME_CREDOR}}</strong>, pessoa jurídica de direito privado, regularmente inscrita no <strong>CNPJ/MF sob o nº {{CNPJ_CREDOR}}</strong> com sede na {{ENDERECO_CREDOR}}</p>

<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>DEVEDOR:</strong> <strong>{{NOME_DEVEDOR}}</strong>, {{NACIONALIDADE}}, {{ESTADO_CIVIL}}, portador da <strong>CI/RG nº {{RG_DEVEDOR}}</strong> inscrito no <strong>CPF/MF sob o nº {{CPF_DEVEDOR}}</strong> {{LINHA_DOMICILIO_COMPLETA}}</p>

<p style="text-align:justify;margin:0 0 0.9em 0;">Têm entre si, justo e acordado, o presente termo para o reconhecimento de dívida e renegociação de pagamento, que se regerá pelas seguintes cláusulas:</p>

<p style="text-align:left;margin:1em 0 0.4em 0;"><strong>DA DÍVIDA</strong></p>
<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CLÁUSULA 1ª – </strong>Por meio do presente instrumento, o <strong>DEVEDOR</strong> reconhece e confessa por livre vontade e sem coação de quem quer que seja, possuir uma dívida líquida, certa e exigível em favor do credor, consubstanciada no montante total de <strong>{{VALOR_TOTAL}}</strong> (<strong>{{VALOR_TOTAL_EXTENSO}}</strong>).</p>

<p style="text-align:left;margin:1em 0 0.4em 0;"><strong>DO PAGAMENTO</strong></p>
<p style="text-align:justify;margin:0 0 0.9em 0;">{{CLAUSULA_2_PARAGRAFO}}</p>

<p style="text-align:left;margin:1em 0 0.4em 0;"><strong>DA MORA</strong></p>
<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CLÁUSULA 3ª – </strong>O não pagamento de qualquer parcela na data estipulada, importará no vencimento integral e antecipado do débito, sujeitando a <strong>DEVEDOR</strong>, além da execução do presente instrumento, ao pagamento do valor integral do débito, sobre o qual incidirá a aplicação de multa de 10%, juros de mora de 1% ao mês e correção monetária e mais custas processuais e honorários advocatícios na base de 20% sobre o valor total do débito, bem como a inclusão nos respectivos órgãos de proteção ao crédito e protesto.</p>

<p style="text-align:left;margin:1em 0 0.4em 0;"><strong>DE OUTRAS DISPOSIÇÕES</strong></p>
<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CLÁUSULA 4ª – </strong>As partes realizam, neste ato, de livre e espontânea vontade, o seguinte negócio processual, na forma prevista no <strong><em>art. 190 do Código de Processo Civil, e juntamente com o enunciado 59 do FONAJE</em></strong>: caso o CONSTITUINTE deixe de cumprir qualquer obrigação de pagar referente à presente contratação, levando o CONSTITUÍDO a ingressar com ação executiva para o recebimento dos valores que lhe são devidos, o CONSTITUINTE autoriza, desde já, a realização de arresto cautelar e de penhora de até 30% do salário/vencimento que estiver recebendo, seja por ocupação mantida na iniciativa privada ou mesmo pelo exercício de algum cargo ou função públicos. Por força do presente acordo, o CONSTITUINTE abre mão da impenhorabilidade do salário prevista na legislação, até o mencionado limite de 30%.</p>

<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CLÁUSULA 5ª – </strong>Este termo tem caráter irrevogável e irretratável, e suas cláusulas prevalecem sobre qualquer entendimento ou compromisso pactuado anteriormente entre as partes em relação a esta dívida, inclusive o negócio originário.</p>

<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CLÁUSULA 6ª – </strong>Este instrumento obriga, igualmente, a todos os herdeiros e sucessores das partes, que deverão cumpri-lo em sua integralidade, qualquer que seja a forma de sucessão.</p>

<p style="text-align:left;margin:1em 0 0.4em 0;"><strong>DO FORO</strong></p>
<p style="text-align:justify;margin:0 0 0.9em 0;"><strong>CLÁUSULA 7ª – </strong>As partes elegem o Foro da Comarca de <strong>{{COMARCA_FORO}}</strong> para dirimir quaisquer dúvidas oriundas do presente instrumento.</p>

<p style="text-align:justify;margin:0 0 0.9em 0;">E por estarem, assim, de justo acordo, as partes assinam este instrumento via ZapSign com validade jurídica.</p>

<p style="margin:1.5em 0 0.6em 0;"><strong>P/P</strong> _________________________________________________________________________________ <strong>CREDOR: {{NOME_CREDOR}}.</strong></p>

<p style="margin:1em 0 0.6em 0;"><strong>DEVEDOR:</strong> <strong>{{NOME_DEVEDOR}}.</strong></p>

<p style="text-align:justify;margin:0 0 1em 0;"><strong>{{CIDADE_ASSINATURA}},</strong> {{DIA_ASSINATURA}} de {{MES_ASSINATURA}} de {{ANO_ASSINATURA}}.</p>

<p style="margin:0 0 0.3em 0;"><strong><em>Testemunhas:</em></strong></p>
<p style="margin:0.5em 0;"><strong>Nome:</strong> ________________________________________________________________________________</p>
<p style="margin:0.5em 0;"><strong>CPF/MF:</strong> ________________________________________________________________________________</p>
<p style="margin:0.5em 0;"><strong>Nome:</strong> ________________________________________________________________________________</p>
<p style="margin:0.5em 0;"><strong>CPF/MF:</strong> ________________________________________________________________________________</p>
</div>`;
