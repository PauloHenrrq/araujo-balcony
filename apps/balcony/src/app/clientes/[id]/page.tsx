import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { ClienteExtratoClient } from '@/components/ClienteExtratoClient';
import { exigirOperadorAtual, getTaxaCreditoAtual } from '@/lib/supabase/auth';
import { buscarClienteComExtrato } from '@/lib/supabase/queries';

export const dynamic = 'force-dynamic';

export default async function ClienteDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const operador = await exigirOperadorAtual();
  const [{ id }, taxaCreditoPct] = await Promise.all([
    params,
    getTaxaCreditoAtual(),
  ]);

  const { cliente, movimentos, truncado } = await buscarClienteComExtrato(id);
  if (!cliente) {
    notFound();
  }

  return (
    <AppShell operadorNome={operador.nome}>
      <ClienteExtratoClient
        cliente={cliente}
        movimentos={movimentos}
        taxaCreditoPct={taxaCreditoPct}
        extratoTruncado={truncado}
      />
    </AppShell>
  );
}
