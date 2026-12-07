import { z } from 'zod';
import { parseReaisParaCentavos } from './money';

const itemCadernoSchema = z.object({
  apelido_balcao: z
    .string({ error: 'apelido_balcao é obrigatório.' })
    .trim()
    .min(2, 'apelido_balcao deve ter pelo menos 2 caracteres.')
    .max(80, 'apelido_balcao deve ter no máximo 80 caracteres.'),
  valor: z
    .union([z.number(), z.string()], { error: 'valor é obrigatório (número ou texto).' })
    .transform((val, ctx) => {
      try {
        const centavos = parseReaisParaCentavos(val);
        if (centavos <= 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'valor deve ser maior que zero.',
          });
          return z.NEVER;
        }
        return centavos;
      } catch (err: any) {
        ctx.addIssue({
          code: 'custom',
          message: err?.message || 'valor monetário inválido.',
        });
        return z.NEVER;
      }
    }),
  nome_real: z.string().trim().max(120, 'nome_real deve ter no máximo 120 caracteres.').optional().nullable(),
  whatsapp: z.string().trim().max(25, 'whatsapp deve ter no máximo 25 caracteres.').optional().nullable(),
  sem_whatsapp: z.boolean().optional().default(false),
  observacao: z.string().trim().max(280, 'observacao deve ter no máximo 280 caracteres.').optional().nullable(),
});

export const loteCadernoSchema = z
  .array(itemCadernoSchema, { error: 'O JSON deve ser uma lista (array) de registros.' })
  .min(1, 'O JSON deve conter pelo menos 1 registro.')
  .max(500, 'O lote deve conter no máximo 500 registros por importação.');

export interface PreviewItemImportacao {
  indice: number;
  apelidoBalcao: string;
  saldoCentavos: number;
  nomeReal: string | null;
  whatsapp: string | null;
  semWhatsapp: boolean;
  observacao: string | null;
  statusCliente: 'NOVO' | 'EXISTENTE';
}

export interface ResultadoValidacaoJson {
  valido: boolean;
  itens: PreviewItemImportacao[];
  erros: Array<{ indice: number | null; campo: string; mensagem: string }>;
}

/**
 * Valida o JSON colado (gerado por IA externa a partir das fotos do caderno),
 * detecta apelidos duplicados dentro do próprio lote e gera os itens para pré-visualização (US-07).
 */
export function validarJsonImportacaoCaderno(
  jsonBruto: string,
  apelidosExistentes: string[] = [],
): ResultadoValidacaoJson {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonBruto);
  } catch {
    return {
      valido: false,
      itens: [],
      erros: [{ indice: null, campo: 'json', mensagem: 'JSON malformado. Verifique chaves, vírgulas e aspas.' }],
    };
  }

  const resultado = loteCadernoSchema.safeParse(parsed);
  if (!resultado.success) {
    const erros = resultado.error.issues.map((issue) => {
      const primeiro = issue.path[0];
      const indice = typeof primeiro === 'number' ? primeiro : null;
      const campo =
        indice !== null
          ? issue.path.slice(1).join('.') || 'item'
          : issue.path.join('.') || 'raiz';
      return {
        indice,
        campo,
        mensagem: issue.message,
      };
    });
    return { valido: false, itens: [], erros };
  }

  // Detecta apelidos duplicados dentro do próprio JSON (evita violação de índice único no banco)
  const vistosNoLote = new Map<string, number>();
  const errosDuplicidade: Array<{ indice: number; campo: string; mensagem: string }> = [];

  resultado.data.forEach((item, idx) => {
    const chave = item.apelido_balcao.trim().toLowerCase();
    const primeiroIndice = vistosNoLote.get(chave);
    if (primeiroIndice !== undefined) {
      errosDuplicidade.push({
        indice: idx,
        campo: 'apelido_balcao',
        mensagem: `Apelido "${item.apelido_balcao}" duplicado no JSON (já aparece no item ${primeiroIndice}).`,
      });
    } else {
      vistosNoLote.set(chave, idx);
    }
  });

  if (errosDuplicidade.length > 0) {
    return { valido: false, itens: [], erros: errosDuplicidade };
  }

  const existentesNormalizados = new Set(
    apelidosExistentes.map((a) => a.trim().toLowerCase()),
  );

  const itens: PreviewItemImportacao[] = resultado.data.map((item, idx) => ({
    indice: idx,
    apelidoBalcao: item.apelido_balcao,
    saldoCentavos: item.valor,
    nomeReal: item.nome_real || null,
    whatsapp: item.whatsapp || null,
    semWhatsapp: Boolean(item.sem_whatsapp),
    observacao: item.observacao || null,
    statusCliente: existentesNormalizados.has(item.apelido_balcao.toLowerCase())
      ? 'EXISTENTE'
      : 'NOVO',
  }));

  return { valido: true, itens, erros: [] };
}
