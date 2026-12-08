import { AppShell } from '@/components/AppShell';
import { ImportarClient } from '@/components/ImportarClient';
import { exigirOperadorAtual, getTaxaCreditoAtual } from '@/lib/supabase/auth';
import { listarClientesComSaldo } from '@/lib/supabase/queries';

export const dynamic = 'force-dynamic';

export default async function ImportarPage() {
  const operador = await exigirOperadorAtual();
  const [clientes, taxaCreditoAtual] = await Promise.all([
    listarClientesComSaldo(),
    getTaxaCreditoAtual(),
  ]);

  return (
    <AppShell operadorNome={operador.nome}>
      <ImportarClient
        apelidosExistentes={clientes.map((c) => c.apelidoBalcao)}
        taxaCreditoAtual={taxaCreditoAtual}
      />
    </AppShell>
  );
}
