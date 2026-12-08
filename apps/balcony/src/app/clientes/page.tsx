import { AppShell } from '@/components/AppShell';
import { ClientesClient } from '@/components/ClientesClient';
import { exigirOperadorAtual } from '@/lib/supabase/auth';
import { listarClientesComSaldo } from '@/lib/supabase/queries';

export const dynamic = 'force-dynamic';

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ novo?: string }>;
}) {
  const operador = await exigirOperadorAtual();
  const [clientes, params] = await Promise.all([
    listarClientesComSaldo(),
    searchParams,
  ]);

  return (
    <AppShell operadorNome={operador.nome}>
      <ClientesClient
        clientes={clientes}
        abrirFormularioInicial={params?.novo === '1'}
      />
    </AppShell>
  );
}
