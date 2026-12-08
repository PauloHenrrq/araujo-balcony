import { AppShell } from '@/components/AppShell';
import { BalcaoClient } from '@/components/BalcaoClient';
import { exigirOperadorAtual, getTaxaCreditoAtual } from '@/lib/supabase/auth';
import { listarClientesComSaldo } from '@/lib/supabase/queries';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const operador = await exigirOperadorAtual();
  const [clientes, taxaCreditoPct] = await Promise.all([
    listarClientesComSaldo(),
    getTaxaCreditoAtual(),
  ]);

  return (
    <AppShell operadorNome={operador.nome}>
      <BalcaoClient clientes={clientes} taxaCreditoPct={taxaCreditoPct} />
    </AppShell>
  );
}
