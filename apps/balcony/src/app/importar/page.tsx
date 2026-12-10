import { AppShell } from '@/components/AppShell';
import { ImportarClient } from '@/components/ImportarClient';
import { exigirOperadorAtual, getTaxaCreditoAtual } from '@/lib/supabase/auth';
import { listarApelidosClientesAtivos } from '@/lib/supabase/queries';

export const dynamic = 'force-dynamic';

export default async function ImportarPage() {
  const operador = await exigirOperadorAtual();
  const [apelidosExistentes, taxaCreditoAtual] = await Promise.all([
    listarApelidosClientesAtivos(),
    getTaxaCreditoAtual(),
  ]);

  return (
    <AppShell operadorNome={operador.nome}>
      <ImportarClient
        apelidosExistentes={apelidosExistentes}
        taxaCreditoAtual={taxaCreditoAtual}
      />
    </AppShell>
  );
}
