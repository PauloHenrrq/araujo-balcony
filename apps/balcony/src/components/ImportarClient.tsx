'use client';

import {
  CheckCircle2,
  Copy,
  FileJson,
  Percent,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import {
  atualizarTaxaCreditoAction,
  confirmarImportacaoJsonAction,
} from '@/app/actions';
import {
  type PreviewItemImportacao,
  validarJsonImportacaoCaderno,
} from '@/core/import-json';
import {
  formatarCentavosParaBRL,
  formatarCentavosParaInput,
  parseReaisParaCentavos,
} from '@/core/money';

interface ImportarClientProps {
  apelidosExistentes: string[];
  taxaCreditoAtual: number;
}

const TEMPLATE_JSON = JSON.stringify(
  [
    {
      apelido_balcao: 'Fabiana Social',
      valor: '85,50',
      nome_real: 'Fabiana Silva',
      whatsapp: '11999998888',
      sem_whatsapp: false,
      observacao: 'Saldo do caderno folha 04',
    },
    {
      apelido_balcao: 'Seu João',
      valor: 40,
      sem_whatsapp: true,
      observacao: 'Caderno folha 09',
    },
  ],
  null,
  2,
);

interface ItemEditavelUI extends PreviewItemImportacao {
  valorTexto: string;
}

export function ImportarClient({
  apelidosExistentes,
  taxaCreditoAtual,
}: ImportarClientProps) {
  const [jsonTexto, setJsonTexto] = useState('');
  const [previewItens, setPreviewItens] = useState<ItemEditavelUI[]>([]);
  const [errosJson, setErrosJson] = useState<
    Array<{ indice: number | null; campo: string; mensagem: string }>
  >([]);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [sucessoImport, setSucessoImport] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const [taxaTexto, setTaxaTexto] = useState(
    String(taxaCreditoAtual).replace('.', ','),
  );
  const [statusTaxa, setStatusTaxa] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const existentesSet = useMemo(
    () => new Set(apelidosExistentes.map((a) => a.trim().toLowerCase())),
    [apelidosExistentes],
  );

  function handleValidarPreview() {
    setErroAcao(null);
    setSucessoImport(null);
    const res = validarJsonImportacaoCaderno(jsonTexto, apelidosExistentes);

    if (!res.valido) {
      setErrosJson(res.erros);
      setPreviewItens([]);
      return;
    }

    setErrosJson([]);
    setPreviewItens(
      res.itens.map((item) => ({
        ...item,
        valorTexto: formatarCentavosParaInput(item.saldoCentavos),
      })),
    );
  }

  function handleEditarItem(
    indice: number,
    campo: 'apelidoBalcao' | 'valorTexto' | 'whatsapp',
    valor: string,
  ) {
    setPreviewItens((prev) =>
      prev.map((item) => {
        if (item.indice !== indice) return item;
        if (campo === 'apelidoBalcao') {
          const statusCliente = existentesSet.has(valor.trim().toLowerCase())
            ? 'EXISTENTE'
            : 'NOVO';
          return { ...item, apelidoBalcao: valor, statusCliente };
        }
        return { ...item, [campo]: valor };
      }),
    );
  }

  function handleRemoverItem(indice: number) {
    setPreviewItens((prev) => prev.filter((item) => item.indice !== indice));
  }

  function handleConfirmarImportacao() {
    setErroAcao(null);
    setSucessoImport(null);

    const payloadFinal: Array<{
      apelidoBalcao: string;
      saldoCentavos: number;
      nomeReal: string | null;
      whatsapp: string | null;
      semWhatsapp: boolean;
      observacao: string | null;
    }> = [];

    const vistos = new Set<string>();
    for (let i = 0; i < previewItens.length; i++) {
      const item = previewItens[i];
      const apelido = item.apelidoBalcao.trim();
      if (apelido.length < 2) {
        setErroAcao(`Item #${i + 1}: apelido inválido.`);
        return;
      }
      const chave = apelido.toLowerCase();
      if (vistos.has(chave)) {
        setErroAcao(`Item #${i + 1}: apelido "${apelido}" está duplicado na tabela.`);
        return;
      }
      vistos.add(chave);

      try {
        const centavos = parseReaisParaCentavos(item.valorTexto);
        if (centavos <= 0) {
          setErroAcao(`Item #${i + 1} (${apelido}): valor deve ser maior que zero.`);
          return;
        }
        payloadFinal.push({
          apelidoBalcao: apelido,
          saldoCentavos: centavos,
          nomeReal: item.nomeReal,
          whatsapp: item.whatsapp,
          semWhatsapp: item.semWhatsapp,
          observacao: item.observacao,
        });
      } catch (err: any) {
        setErroAcao(`Item #${i + 1} (${apelido}): ${err?.message ?? 'valor inválido'}`);
        return;
      }
    }

    startTransition(async () => {
      try {
        const res = await confirmarImportacaoJsonAction(payloadFinal);
        if (!res.ok) {
          setErroAcao(res.error ?? 'Erro ao importar registros.');
          return;
        }

        setPreviewItens([]);
        setJsonTexto('');
        setSucessoImport(
          `Importação concluída: ${res.clientesCriados} cliente(s) novo(s) criado(s) e ${res.saldosLancados} saldo(s) inicial(is) gravado(s) no Ledger.`,
        );
      } catch {
        setErroAcao('Falha de conexão ao importar registros. Confira a lista de clientes antes de repetir.');
      }
    });
  }

  async function handleCopiarModelo() {
    try {
      await navigator.clipboard?.writeText(TEMPLATE_JSON);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setErroAcao('Não foi possível copiar automaticamente. Copie o modelo do campo abaixo.');
    }
  }

  function handleSalvarTaxa(e: React.FormEvent) {
    e.preventDefault();
    setStatusTaxa(null);
    startTransition(async () => {
      try {
        const res = await atualizarTaxaCreditoAction(taxaTexto);
        if (!res.ok) {
          setStatusTaxa({ ok: false, text: res.error ?? 'Erro ao atualizar taxa.' });
          return;
        }
        setStatusTaxa({
          ok: true,
          text: `Taxa de crédito atualizada para ${res.taxaAtualizada}%.`,
        });
      } catch {
        setStatusTaxa({ ok: false, text: 'Falha de conexão ao salvar a taxa.' });
      }
    });
  }

  const totalPreviewCentavos = useMemo(
    () =>
      previewItens.reduce((acc, item) => {
        try {
          return acc + parseReaisParaCentavos(item.valorTexto);
        } catch {
          return acc;
        }
      }, 0),
    [previewItens],
  );

  return (
    <div className="space-y-4">
      {/* Importador JSON do Caderno */}
      <section className="space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-3.5 shadow-sm sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Importar Caderno (JSON)
            </h2>
          </div>

          <button
            type="button"
            onClick={handleCopiarModelo}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
            {copiado ? 'Modelo copiado!' : 'Copiar modelo'}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Cole abaixo o JSON gerado pela sua IA a partir das fotos do caderno. Nada será gravado
          no banco antes de você revisar a pré-visualização.
        </p>

        <textarea
          aria-label="JSON de saldos iniciais do caderno"
          rows={6}
          value={jsonTexto}
          onChange={(e) => setJsonTexto(e.target.value)}
          placeholder={TEMPLATE_JSON}
          className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:outline-none"
        />

        <button
          type="button"
          onClick={handleValidarPreview}
          disabled={!jsonTexto.trim() || isPending}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-sm font-semibold text-[var(--accent)] transition hover:opacity-90 disabled:opacity-40"
        >
          <Upload className="h-4 w-4" />
          Validar e Pré-visualizar
        </button>

        {errosJson.length > 0 && (
          <div
            role="alert"
            className="space-y-1 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3 text-xs font-medium text-[var(--accent-deep)]"
          >
            <p className="font-bold">Erros encontrados no JSON:</p>
            {errosJson.map((e, i) => (
              <p key={i}>
                {e.indice !== null ? `Item #${e.indice + 1} (${e.campo})` : e.campo}: {e.mensagem}
              </p>
            ))}
          </div>
        )}

        {sucessoImport && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-3 text-xs font-medium text-[var(--success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{sucessoImport}</p>
          </div>
        )}

        {/* Pré-visualização editável responsiva */}
        {previewItens.length > 0 && (
          <div className="space-y-3 border-t border-[var(--line-soft)] pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink)]">
                Pré-visualização ({previewItens.length} registros)
              </span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                Total: {formatarCentavosParaBRL(totalPreviewCentavos)}
              </span>
            </div>

            <div className="space-y-2">
              {previewItens.map((item) => (
                <div
                  key={item.indice}
                  className="space-y-2 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        item.statusCliente === 'NOVO'
                          ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                          : 'bg-[var(--success-soft)] text-[var(--success)]'
                      }`}
                    >
                      {item.statusCliente}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleRemoverItem(item.indice)}
                      aria-label="Remover item da importação"
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--card)] hover:text-[var(--accent)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Apelido do cliente"
                      type="text"
                      value={item.apelidoBalcao}
                      onChange={(e) =>
                        handleEditarItem(item.indice, 'apelidoBalcao', e.target.value)
                      }
                      className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-xs font-medium text-[var(--ink)]"
                    />
                    <input
                      aria-label="Saldo inicial"
                      type="text"
                      inputMode="decimal"
                      value={item.valorTexto}
                      onChange={(e) =>
                        handleEditarItem(item.indice, 'valorTexto', e.target.value)
                      }
                      className="w-28 shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-right font-mono text-xs font-semibold tabular-nums text-[var(--ink)]"
                    />
                  </div>

                  {(item.whatsapp || item.semWhatsapp || item.observacao) && (
                    <p className="truncate text-[11px] text-[var(--muted)]">
                      {item.semWhatsapp
                        ? 'Sem WhatsApp'
                        : item.whatsapp
                          ? `WhatsApp: ${item.whatsapp}`
                          : ''}
                      {item.observacao ? ` · ${item.observacao}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {erroAcao && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-deep)]"
              >
                {erroAcao}
              </p>
            )}

            <button
              type="button"
              disabled={isPending}
              onClick={handleConfirmarImportacao}
              className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--success)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {isPending ? 'Importando...' : 'Confirmar Importação no Ledger'}
            </button>
          </div>
        )}
      </section>

      {/* Configuração da Taxa de Crédito */}
      <form
        onSubmit={handleSalvarTaxa}
        className="space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <Percent className="h-4 w-4 text-[var(--warn)]" />
          <h2 className="font-display text-sm font-bold text-[var(--ink)]">
            Taxa de Repasse no Crédito
          </h2>
        </div>

        <p className="text-xs text-[var(--muted)]">
          Aplicada automaticamente nas vendas diretas e nas parcelas de baixa pagas no cartão de
          Crédito.
        </p>

        <div className="flex items-center gap-2">
          <input
            aria-label="Percentual da taxa de crédito"
            type="text"
            inputMode="decimal"
            value={taxaTexto}
            onChange={(e) => setTaxaTexto(e.target.value)}
            className="min-h-[46px] w-28 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-right font-mono text-base font-semibold tabular-nums text-[var(--ink)]"
          />
          <span className="text-sm font-medium text-[var(--muted)]">%</span>
          <button
            type="submit"
            disabled={isPending}
            className="ml-auto min-h-[46px] rounded-xl bg-[var(--elev)] px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--card)] disabled:opacity-50"
          >
            Salvar Taxa
          </button>
        </div>

        {statusTaxa && (
          <p
            role={statusTaxa.ok ? 'status' : 'alert'}
            className={`text-xs font-medium ${
              statusTaxa.ok ? 'text-[var(--success)]' : 'text-[var(--accent-deep)]'
            }`}
          >
            {statusTaxa.text}
          </p>
        )}
      </form>
    </div>
  );
}
